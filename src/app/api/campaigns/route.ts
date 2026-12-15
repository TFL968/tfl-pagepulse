import { connection, NextResponse } from "next/server";
import { getCampaignRuns } from "@/lib/store";

export async function GET() {
  await connection();
  const campaigns = await getCampaignRuns();
  return NextResponse.json({ campaigns });
}
