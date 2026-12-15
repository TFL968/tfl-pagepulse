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
  const limit = Math.min(1000, Math.max(50, Number(searchParams.get("limit") || 400)));

  const [rawConversations, pages] = await Promise.all([
    getConversations(pageId),
    getPublicPages(),
  ]);

  // Keep inbox response well below Vercel's 4.5MB limit
  const conversations = rawConversations.slice(0, limit).map((c) => ({
    ...c,
    messages: [],
  }));

  const totalUnread = pages.reduce((sum, p) => sum + p.unreadCount, 0);

  return NextResponse.json({
    conversations,
    totalConversations: rawConversations.length,
    pages,
    totalUnread,
  });
}
