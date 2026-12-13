import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  sendPageMessage,
  type MediaAttachmentInput,
  type MessengerButton,
} from "@/lib/facebook/graph";
import {
  appendCampaignLog,
  completeCampaignRun,
  getConversations,
  getStoredPage,
  recordMessage,
  saveCampaignRun,
} from "@/lib/store";
import type { CampaignLogEntry, CampaignRun } from "@/types/facebook";

function renderTemplate(template: string, recipientName: string): string {
  const firstName = recipientName.split(" ")[0] || recipientName;
  return template
    .replace(/\{\{\s*name\s*\}\}|\{\s*name\s*\}/gi, recipientName)
    .replace(/\{\{\s*first_name\s*\}\}|\{\s*first_name\s*\}/gi, firstName);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as {
    action?: "start" | "send" | "complete";
    campaignId?: string;
    pageId?: string;
    recipientId?: string;
    totalRecipients?: number;
    delaySeconds?: number;
    messageTemplate?: string;
    buttons?: Array<{ title?: string; url?: string }>;
    media?: { type?: "image" | "video"; url?: string };
  };

  if (body.action === "start") {
    if (!body.messageTemplate?.trim() || !body.totalRecipients) {
      return NextResponse.json(
        { error: "messageTemplate and totalRecipients are required" },
        { status: 400 }
      );
    }

    const isAllPages = !body.pageId || body.pageId === "all";
    const page = isAllPages ? null : await getStoredPage(body.pageId!);
    const runPageId = isAllPages ? "all" : body.pageId!;
    const runPageName = isAllPages
      ? "All Connected Pages"
      : page?.name || `Page ${body.pageId}`;

    const campaignId = `cmp_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    const run: CampaignRun = {
      id: campaignId,
      pageId: runPageId,
      pageName: runPageName,
      messageTemplate: body.messageTemplate.trim(),
      delaySeconds: Math.min(60, Math.max(0, Number(body.delaySeconds ?? 1))),
      totalRecipients: body.totalRecipients,
      sentCount: 0,
      failedCount: 0,
      startedAt: new Date().toISOString(),
      logs: [],
    };

    await saveCampaignRun(run);
    return NextResponse.json({ campaignId });
  }

  if (body.action === "complete") {
    if (body.campaignId) {
      await completeCampaignRun(body.campaignId);
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "send") {
    if (
      !body.campaignId ||
      !body.pageId ||
      !body.recipientId ||
      !body.messageTemplate?.trim()
    ) {
      return NextResponse.json(
        { error: "campaignId, pageId, recipientId, and messageTemplate are required" },
        { status: 400 }
      );
    }

    const page = await getStoredPage(body.pageId);
    const allConversations = await getConversations(body.pageId);
    const conv = allConversations.find(
      (c) => c.participantId === body.recipientId
    );
    const recipientName =
      conv?.participantName || `User ${body.recipientId.slice(-6)}`;
    const pageName = page?.name || conv?.pageName || `Page ${body.pageId}`;
    const renderedMessage = renderTemplate(
      body.messageTemplate.trim(),
      recipientName
    );

    const buttons: MessengerButton[] = (body.buttons ?? [])
      .filter((b) => b.title?.trim() && b.url?.trim())
      .slice(0, 3)
      .map((b) => ({
        type: "web_url" as const,
        title: Array.from(b.title!.trim()).slice(0, 20).join(""),
        url: b.url!.trim(),
      }));

    const media: MediaAttachmentInput | undefined =
      body.media?.url?.trim() &&
      (body.media.type === "image" || body.media.type === "video")
        ? { type: body.media.type, url: body.media.url.trim() }
        : undefined;

    let entry: CampaignLogEntry;
    try {
      if (!page) {
        throw new Error("Page token not found");
      }

      let messageId: string;
      if (page.accessToken.startsWith("demo_")) {
        messageId = `mid.demo_${Date.now()}`;
      } else {
        try {
          const res = await sendPageMessage({
            pageAccessToken: page.accessToken,
            recipientId: body.recipientId,
            text: renderedMessage,
            buttons,
            media,
            messagingType: "RESPONSE",
          });
          messageId = res.message_id;
        } catch (firstErr) {
          const msg =
            firstErr instanceof Error ? firstErr.message.toLowerCase() : "";
          if (
            msg.includes("window") ||
            msg.includes("24") ||
            msg.includes("(#10)")
          ) {
            const retryRes = await sendPageMessage({
              pageAccessToken: page.accessToken,
              recipientId: body.recipientId,
              text: renderedMessage,
              buttons,
              media,
              messagingType: "MESSAGE_TAG",
              tag: "ACCOUNT_UPDATE",
            });
            messageId = retryRes.message_id;
          } else {
            throw firstErr;
          }
        }
      }

      entry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        campaignId: body.campaignId,
        pageId: page.id,
        pageName,
        recipientId: body.recipientId,
        recipientName,
        message: renderedMessage,
        status: "sent",
        messageId,
        timestamp: new Date().toISOString(),
      };

      await recordMessage({
        pageId: page.id,
        pageName,
        participantId: body.recipientId,
        participantName: recipientName,
        incrementUnread: false,
        message: {
          id: messageId,
          pageId: page.id,
          senderId: page.id,
          senderName: pageName,
          recipientId: body.recipientId,
          text: renderedMessage,
          direction: "outbound",
          timestamp: entry.timestamp,
          source: "campaign",
        },
      });
    } catch (err) {
      entry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        campaignId: body.campaignId,
        pageId: body.pageId,
        pageName,
        recipientId: body.recipientId,
        recipientName,
        message: renderedMessage,
        status: "failed",
        error: err instanceof Error ? err.message : "Graph API send failed",
        timestamp: new Date().toISOString(),
      };
    }

    await appendCampaignLog(body.campaignId, entry);
    return NextResponse.json({ entry });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
