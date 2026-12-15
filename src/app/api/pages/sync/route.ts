import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { syncUserPagesAndConversations } from "@/lib/facebook/sync";
import { getPublicPages } from "@/lib/store";

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Not authenticated. Please connect Facebook first." },
      { status: 401 }
    );
  }

  if (session.isDemo) {
    const pages = await getPublicPages();
    return NextResponse.json({
      pagesSynced: pages.length,
      webhooksSubscribed: pages.filter((p) => p.webhookSubscribed).length,
      conversationsSynced: pages.reduce((s, p) => s + p.conversationCount, 0),
      errors: [],
      pages,
      demo: true,
    });
  }

  try {
    const result = await syncUserPagesAndConversations(session.accessToken);
    const pages = await getPublicPages();
    return NextResponse.json({
      ...result,
      pages,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync pages from Facebook",
      },
      { status: 500 }
    );
  }
}
