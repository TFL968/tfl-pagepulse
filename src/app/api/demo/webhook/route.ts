import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAppBaseUrl } from "@/lib/facebook/graph";

const SAMPLE_SENDERS = [
  { id: "748291001", name: "Maya Lin" },
  { id: "859302001", name: "Elena Rostova" },
  { id: "748291999", name: "Jordan Vance" },
];

const SAMPLE_TEXTS = [
  "Hey! Is anyone available to check my order status?",
  "Do you have weekend availability?",
  "Just saw your latest post — can you share pricing details?",
  "Thanks! That worked.",
];

export async function POST(req: Request) {
  const { pageId } = (await req.json()) as { pageId?: string };
  if (!pageId) {
    return NextResponse.json({ error: "pageId is required" }, { status: 400 });
  }

  const sender =
    SAMPLE_SENDERS[Math.floor(Math.random() * SAMPLE_SENDERS.length)];
  const text = SAMPLE_TEXTS[Math.floor(Math.random() * SAMPLE_TEXTS.length)];

  const payload = JSON.stringify({
    object: "page",
    entry: [
      {
        id: pageId,
        time: Date.now(),
        messaging: [
          {
            sender: { id: sender.id },
            recipient: { id: pageId },
            timestamp: Date.now(),
            message: {
              mid: `mid.sim_${Date.now()}_${Math.random()
                .toString(36)
                .slice(2, 7)}`,
              text,
            },
          },
        ],
      },
    ],
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const secret = process.env.FACEBOOK_APP_SECRET;
  if (secret && secret !== "your_facebook_app_secret") {
    const sig = crypto
      .createHmac("sha256", secret)
      .update(payload, "utf8")
      .digest("hex");
    headers["x-hub-signature-256"] = `sha256=${sig}`;
  }

  const baseUrl = getAppBaseUrl(req);
  const res = await fetch(`${baseUrl}/api/webhook`, {
    method: "POST",
    headers,
    body: payload,
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text();
    return NextResponse.json(
      { error: `Webhook returned ${res.status}: ${errText}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
