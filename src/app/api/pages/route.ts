import { connection, NextResponse } from "next/server";
import { getPublicPages } from "@/lib/store";

export async function GET() {
  await connection();
  const pages = await getPublicPages();
  const totalUnread = pages.reduce((sum, p) => sum + p.unreadCount, 0);
  return NextResponse.json({
    pages,
    totalUnread,
  });
}
