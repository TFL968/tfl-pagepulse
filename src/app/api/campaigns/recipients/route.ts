import { connection, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getConversations } from "@/lib/store";

export async function GET(req: Request) {
  await connection();
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const pageId = searchParams.get("pageId") || "all";
  const all = await getConversations(pageId);

  // Ultra-compact recipient list so 15,000+ recipients stay under Vercel's 4.5MB limit
  const recipients = all.map((c) => ({
    id: c.id,
    pageId: c.pageId,
    pageName: c.pageName,
    participantId: c.participantId,
    participantName: c.participantName,
  }));

  return NextResponse.json({ recipients });
}
