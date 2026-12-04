import { NextResponse } from "next/server";
import {
  fetchUserProfile,
  verifyWebhookSignature,
} from "@/lib/facebook/graph";
import { getStoredPage, recordMessage } from "@/lib/store";
import type { MessageAttachment } from "@/types/facebook";

interface WebhookMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    attachments?: Array<{
      type?: string;
      payload?: { url?: string };
    }>;
  };
  postback?: {
    mid?: string;
    title?: string;
    payload?: string;
  };
}

interface WebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    time?: number;
    messaging?: WebhookMessagingEvent[];
  }>;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WEBHOOK_VERIFY_TOKEN || "fb_unified_inbox_verify_token";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Webhook verification failed" },
    { status: 403 }
  );
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  const allowUnsigned = process.env.ALLOW_UNSIGNED_WEBHOOKS === "true";

  if (
    appSecret &&
    appSecret !== "your_facebook_app_secret" &&
    !allowUnsigned
  ) {
    const signature = req.headers.get("x-hub-signature-256");
    if (!verifyWebhookSignature(rawBody, signature, appSecret)) {
      return NextResponse.json(
        { error: "Invalid X-Hub-Signature-256" },
        { status: 403 }
      );
    }
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(rawBody) as WebhookBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (body.object !== "page") {
    return NextResponse.json({ error: "Unsupported object" }, { status: 404 });
  }

  for (const entry of body.entry ?? []) {
    const pageId = entry.id;
    if (!pageId) continue;

    const storedPage = await getStoredPage(pageId);
    const pageName = storedPage?.name || `Page ${pageId}`;

    for (const event of entry.messaging ?? []) {
      const senderId = event.sender?.id;
      const recipientId = event.recipient?.id;
      if (!senderId || !recipientId) continue;

      const ts = event.timestamp
        ? new Date(event.timestamp).toISOString()
        : new Date().toISOString();

      if (event.message) {
        const isEcho = Boolean(event.message.is_echo);
        const participantId = isEcho ? recipientId : senderId;
        const attachments: MessageAttachment[] | undefined =
          event.message.attachments?.map((a) => ({
            type: a.type || "file",
            url: a.payload?.url,
          }));

        let participantName: string | undefined;
        let participantAvatar: string | undefined;
        if (
          storedPage?.accessToken &&
          !storedPage.accessToken.startsWith("demo_")
        ) {
          const profile = await fetchUserProfile(
            participantId,
            storedPage.accessToken
          );
          participantName = profile.name;
          participantAvatar = profile.profilePic;
        }

        const fallbackText = attachments?.length
          ? `[${attachments[0].type} attachment]`
          : "";

        await recordMessage({
          pageId,
          pageName,
          participantId,
          participantName,
          participantAvatar,
          incrementUnread: !isEcho,
          message: {
            id:
              event.message.mid ||
              `wh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            pageId,
            senderId,
            senderName: isEcho ? pageName : participantName,
            recipientId,
            text: event.message.text || fallbackText,
            direction: isEcho ? "outbound" : "inbound",
            timestamp: ts,
            source: "webhook",
            attachments,
          },
        });
      } else if (event.postback) {
        const participantId = senderId;
        await recordMessage({
          pageId,
          pageName,
          participantId,
          incrementUnread: true,
          message: {
            id:
              event.postback.mid ||
              `pb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            pageId,
            senderId,
            recipientId,
            text:
              event.postback.title ||
              `[Postback: ${event.postback.payload || "action"}]`,
            direction: "inbound",
            timestamp: ts,
            source: "webhook",
          },
        });
      }
    }
  }

  return new Response("EVENT_RECEIVED", { status: 200 });
}
