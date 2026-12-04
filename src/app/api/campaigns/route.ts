import { connection, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getCampaignRuns } from "@/lib/store";

export async function GET() {
  await connection();
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const campaigns = await getCampaignRuns();
  return NextResponse.json({ campaigns });
}
