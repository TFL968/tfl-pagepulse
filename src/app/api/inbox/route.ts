import { NextResponse } from "next/server";
import { getConversations, getPublicPages } from "@/lib/store";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pageId = searchParams.get("pageId") || "all";

  const [conversations, pages] = await Promise.all([
    getConversations(pageId),
    getPublicPages(),
  ]);

  const totalUnread = pages.reduce((sum, p) => sum + p.unreadCount, 0);

  return NextResponse.json({
    conversations,
    pages,
    totalUnread,
  });
}
