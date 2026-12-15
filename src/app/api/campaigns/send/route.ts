import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { sendPageMessage, type MessengerButton } from "@/lib/facebook/graph";
import {
  appendCampaignLog,
  completeCampaignRun,
  getConversations,
  getStoredPage,
  recordMessage,
  saveCampaignRun,
} from "@/lib/store";
import type { CampaignLogEntry, CampaignRun } from "@/types/facebook";

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Campaign aborted"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("Campaign aborted"));
      },
      { once: true }
    );
  });
}

function renderTemplate(template: string, recipientName: string): string {
  const firstName = recipientName.split(" ")[0] || recipientName;
  return template
    .replace(/\{\{\s*name\s*\}\}|\{\s*name\s*\}/gi, recipientName)
    .replace(/\{\{\s*first_name\s*\}\}|\{\s*first_name\s*\}/gi, firstName);
}

interface CampaignTargetInput {
  pageId: string;
  recipientId: string;
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json()) as {
    pageId?: string;
    recipientIds?: string[];
    targets?: CampaignTargetInput[];
    messageTemplate?: string;
    buttons?: Array<{ title?: string; url?: string }>;
    delaySeconds?: number;
  };

  const buttons: MessengerButton[] = (body.buttons ?? [])
    .filter((b) => b.title?.trim() && b.url?.trim())
    .slice(0, 3)
    .map((b) => ({
      type: "web_url" as const,
      title: b.title!.trim().slice(0, 20),
      url: b.url!.trim(),
    }));

  if (!body.messageTemplate?.trim()) {
    return NextResponse.json(
      { error: "messageTemplate is required" },
      { status: 400 }
    );
  }

  let resolvedTargets: CampaignTargetInput[] = [];
  if (Array.isArray(body.targets) && body.targets.length > 0) {
    resolvedTargets = body.targets;
  } else if (
    body.pageId &&
    body.pageId !== "all" &&
    Array.isArray(body.recipientIds) &&
    body.recipientIds.length > 0
  ) {
    resolvedTargets = body.recipientIds.map((recipientId) => ({
      pageId: body.pageId!,
      recipientId,
    }));
  }

  // Deduplicate by pageId + recipientId
  const seen = new Set<string>();
  const uniqueTargets = resolvedTargets.filter((t) => {
    const key = `${t.pageId}_${t.recipientId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (uniqueTargets.length === 0) {
    return NextResponse.json(
      { error: "At least one recipient is required" },
      { status: 400 }
    );
  }

  const delaySeconds = Math.min(
    60,
    Math.max(0, Number(body.delaySeconds ?? 1))
  );
  const allConversations = await getConversations("all");
  const convMap = new Map(
    allConversations.map((c) => [`${c.pageId}_${c.participantId}`, c])
  );

  const isAllPages =
    body.pageId === "all" ||
    new Set(uniqueTargets.map((t) => t.pageId)).size > 1;
  const firstPage = await getStoredPage(uniqueTargets[0].pageId);
  const runPageId = isAllPages ? "all" : uniqueTargets[0].pageId;
  const runPageName = isAllPages
    ? "All Connected Pages"
    : firstPage?.name || `Page ${uniqueTargets[0].pageId}`;

  const campaignId = `cmp_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const run: CampaignRun = {
    id: campaignId,
    pageId: runPageId,
    pageName: runPageName,
    messageTemplate: body.messageTemplate.trim(),
    delaySeconds,
    totalRecipients: uniqueTargets.length,
    sentCount: 0,
    failedCount: 0,
    startedAt: new Date().toISOString(),
    logs: [],
  };

  await saveCampaignRun(run);

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      emit({
        type: "started",
        campaignId,
        pageId: runPageId,
        pageName: runPageName,
        total: uniqueTargets.length,
        delaySeconds,
      });

      let sentCount = 0;
      let failedCount = 0;

      for (let i = 0; i < uniqueTargets.length; i++) {
        if (req.signal.aborted) break;

        const target = uniqueTargets[i];
        const conv = convMap.get(`${target.pageId}_${target.recipientId}`);
        const recipientName =
          conv?.participantName || `User ${target.recipientId.slice(-6)}`;
        const page = await getStoredPage(target.pageId);
        const pageName = page?.name || conv?.pageName || `Page ${target.pageId}`;

        if (i > 0 && delaySeconds > 0) {
          emit({
            type: "waiting",
            index: i,
            recipientId: target.recipientId,
            recipientName,
            delaySeconds,
          });
          try {
            await sleep(delaySeconds * 1000, req.signal);
          } catch {
            break;
          }
        }

        const renderedMessage = renderTemplate(
          body.messageTemplate!.trim(),
          recipientName
        );

        let entry: CampaignLogEntry;
        try {
          if (!page) {
            throw new Error("Page token not found");
          }

          let messageId: string;
          if (page.accessToken.startsWith("demo_")) {
            await sleep(200, req.signal);
            messageId = `mid.demo_${Date.now()}_${i}`;
          } else {
            try {
              const res = await sendPageMessage({
                pageAccessToken: page.accessToken,
                recipientId: target.recipientId,
                text: renderedMessage,
                buttons,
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
                  recipientId: target.recipientId,
                  text: renderedMessage,
                  buttons,
                  messagingType: "MESSAGE_TAG",
                  tag: "ACCOUNT_UPDATE",
                });
                messageId = retryRes.message_id;
              } else {
                throw firstErr;
              }
            }
          }

          sentCount += 1;
          entry = {
            id: `log_${Date.now()}_${i}`,
            campaignId,
            pageId: page.id,
            pageName,
            recipientId: target.recipientId,
            recipientName,
            message: renderedMessage,
            status: "sent",
            messageId,
            timestamp: new Date().toISOString(),
          };

          await recordMessage({
            pageId: page.id,
            pageName,
            participantId: target.recipientId,
            participantName: recipientName,
            incrementUnread: false,
            message: {
              id: messageId,
              pageId: page.id,
              senderId: page.id,
              senderName: pageName,
              recipientId: target.recipientId,
              text: renderedMessage,
              direction: "outbound",
              timestamp: entry.timestamp,
              source: "campaign",
            },
          });
        } catch (err) {
          failedCount += 1;
          entry = {
            id: `log_${Date.now()}_${i}`,
            campaignId,
            pageId: target.pageId,
            pageName,
            recipientId: target.recipientId,
            recipientName,
            message: renderedMessage,
            status: "failed",
            error:
              err instanceof Error ? err.message : "Graph API send failed",
            timestamp: new Date().toISOString(),
          };
        }

        await appendCampaignLog(campaignId, entry);
        emit({ type: "log", entry, sentCount, failedCount });
      }

      await completeCampaignRun(campaignId);
      emit({
        type: "completed",
        campaignId,
        sentCount,
        failedCount,
      });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
