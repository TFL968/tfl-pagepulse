import { connection, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getPublicPages } from "@/lib/store";

export async function GET() {
  await connection();
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pages = await getPublicPages();
  const totalUnread = pages.reduce((sum, p) => sum + p.unreadCount, 0);
  return NextResponse.json({
    pages,
    totalUnread,
  });
}
