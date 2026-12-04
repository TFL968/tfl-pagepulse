import { NextResponse } from "next/server";
import { markConversationRead } from "@/lib/store";

export async function POST(req: Request) {
  const body = (await req.json()) as { conversationId?: string };
  if (!body.conversationId) {
    return NextResponse.json(
      { error: "conversationId is required" },
      { status: 400 }
    );
  }

  const conversation = await markConversationRead(body.conversationId);
  if (!conversation) {
    return NextResponse.json(
      { error: "Conversation not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ conversation });
}
