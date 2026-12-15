import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getConversations, getPublicPages } from "@/lib/store";

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const pageId = searchParams.get("pageId") || "all";

  const [rawConversations, pages] = await Promise.all([
    getConversations(pageId),
    getPublicPages(),
  ]);

  // Strip full message history from list response to stay well below Vercel's 4.5MB payload limit
  const conversations = rawConversations.map((c) => ({
    ...c,
    messages: [],
  }));

  const totalUnread = pages.reduce((sum, p) => sum + p.unreadCount, 0);

  return NextResponse.json({
    conversations,
    pages,
    totalUnread,
  });
}
