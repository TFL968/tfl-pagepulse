import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { sendPageMessage } from "@/lib/facebook/graph";
import { getStoredPage, recordMessage } from "@/lib/store";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json()) as {
    pageId?: string;
    recipientId?: string;
    text?: string;
  };

  if (!body.pageId || !body.recipientId || !body.text?.trim()) {
    return NextResponse.json(
      { error: "pageId, recipientId, and text are required" },
      { status: 400 }
    );
  }

  const page = await getStoredPage(body.pageId);
  if (!page) {
    return NextResponse.json(
      { error: "Page not found in store" },
      { status: 404 }
    );
  }

  const text = body.text.trim();

  try {
    let messageId: string;
    if (page.accessToken.startsWith("demo_")) {
      messageId = `demo_msg_${Date.now()}`;
    } else {
      const res = await sendPageMessage({
        pageAccessToken: page.accessToken,
        recipientId: body.recipientId,
        text,
        messagingType: "RESPONSE",
      });
      messageId = res.message_id;
    }

    const conversation = await recordMessage({
      pageId: page.id,
      pageName: page.name,
      participantId: body.recipientId,
      incrementUnread: false,
      message: {
        id: messageId,
        pageId: page.id,
        senderId: page.id,
        senderName: page.name,
        recipientId: body.recipientId,
        text,
        direction: "outbound",
        timestamp: new Date().toISOString(),
        source: "reply",
      },
    });

    return NextResponse.json({ ok: true, messageId, conversation });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to send reply via Graph API",
      },
      { status: 502 }
    );
  }
}
