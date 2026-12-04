import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth/session";
import {
  clearStore,
  recordMessage,
  upsertPages,
} from "@/lib/store";
import type { StoredPage } from "@/types/facebook";

export async function POST() {
  const now = Date.now();
  await setSessionCookie({
    userId: "demo_user_1",
    userName: "Demo Workspace Admin",
    accessToken: "demo_user_token",
    expiresAt: now + 1000 * 60 * 60 * 24,
    isDemo: true,
  });

  const demoPages: StoredPage[] = [
    {
      id: "100450192837401",
      name: "Apex Coffee Roasters",
      category: "Coffee Shop",
      accessToken: "demo_page_token_1",
      webhookSubscribed: true,
      tasks: ["MESSAGING", "MODERATE", "MANAGE"],
      syncedAt: new Date(now).toISOString(),
    },
    {
      id: "100450192837402",
      name: "Nova Fitness Studio",
      category: "Gym / Physical Fitness Center",
      accessToken: "demo_page_token_2",
      webhookSubscribed: true,
      tasks: ["MESSAGING", "MODERATE", "MANAGE"],
      syncedAt: new Date(now).toISOString(),
    },
    {
      id: "100450192837403",
      name: "Lumen Tech Support",
      category: "Software Company",
      accessToken: "demo_page_token_3",
      webhookSubscribed: true,
      tasks: ["MESSAGING", "MODERATE", "MANAGE"],
      syncedAt: new Date(now).toISOString(),
    },
  ];

  await upsertPages(demoPages);

  const seedMessages = [
    {
      page: demoPages[0],
      psid: "748291001",
      name: "Maya Lin",
      text: "Hi! Do you ship whole bean Ethiopia Yirgacheffe to Austin?",
      minutesAgo: 4,
      unread: true,
    },
    {
      page: demoPages[0],
      psid: "748291002",
      name: "Carlos Rivera",
      text: "Thanks for the quick roast date update! Order #4821 arrived.",
      minutesAgo: 28,
      unread: true,
    },
    {
      page: demoPages[1],
      psid: "859302001",
      name: "Elena Rostova",
      text: "What time does the Saturday HIIT class open for booking?",
      minutesAgo: 11,
      unread: true,
    },
    {
      page: demoPages[1],
      psid: "859302002",
      name: "Devon Brooks",
      text: "Can I pause my membership for 2 weeks next month?",
      minutesAgo: 55,
      unread: false,
    },
    {
      page: demoPages[2],
      psid: "960413001",
      name: "Priya Nair",
      text: "Our webhook endpoint is returning 200 OK now — appreciate the help!",
      minutesAgo: 90,
      unread: false,
    },
    {
      page: demoPages[2],
      psid: "960413002",
      name: "Samir Patel",
      text: "Following up on ticket #9182 from last week.",
      minutesAgo: 180,
      unread: true,
    },
  ];

  for (const item of seedMessages) {
    await recordMessage({
      pageId: item.page.id,
      pageName: item.page.name,
      participantId: item.psid,
      participantName: item.name,
      incrementUnread: item.unread,
      message: {
        id: `demo_seed_${item.psid}`,
        pageId: item.page.id,
        senderId: item.psid,
        senderName: item.name,
        recipientId: item.page.id,
        text: item.text,
        direction: "inbound",
        timestamp: new Date(now - item.minutesAgo * 60_000).toISOString(),
        source: "demo",
      },
    });
  }

  return NextResponse.json({ ok: true, pages: demoPages.length });
}

export async function DELETE() {
  await clearStore();
  return NextResponse.json({ ok: true });
}
