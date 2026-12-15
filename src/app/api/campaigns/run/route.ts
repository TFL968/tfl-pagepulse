import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  fetchUserPages,
  sendPageMessage,
  type MediaAttachmentInput,
  type MessengerButton,
} from "@/lib/facebook/graph";
import {
  appendCampaignLog,
  completeCampaignRun,
  getStoredPage,
  saveCampaignRun,
  upsertPages,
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
    pageName?: string;
    recipientId?: string;
    recipientName?: string;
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

    let page = await getStoredPage(body.pageId);
    if (!page && !session.isDemo && session.accessToken) {
      try {
        const rawPages = await fetchUserPages(session.accessToken);
        const now = new Date().toISOString();
        await upsertPages(
          rawPages.map((raw) => ({
            id: raw.id,
            name: raw.name,
            category: raw.category,
            pictureUrl: raw.picture?.data?.url,
            accessToken: raw.access_token,
            webhookSubscribed: true,
            tasks: raw.tasks,
            syncedAt: now,
          }))
        );
        page = await getStoredPage(body.pageId);
      } catch {
        // ignore fallback error; handled below if still null
      }
    }

    const recipientName =
      body.recipientName?.trim() || `User ${body.recipientId.slice(-6)}`;
    const pageName =
      page?.name || body.pageName?.trim() || `Page ${body.pageId}`;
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
