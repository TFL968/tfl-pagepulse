import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  syncPagesOnly,
  syncSinglePageConversationsChunk,
  syncUserPagesAndConversations,
} from "@/lib/facebook/sync";
import { getPublicPages } from "@/lib/store";

export async function POST(req: Request) {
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

  const body = (await req.json().catch(() => ({}))) as {
    step?: "pages" | "page-conversations" | "all";
    pageId?: string;
    nextUrl?: string | null;
  };

  try {
    if (body.step === "pages") {
      const result = await syncPagesOnly(session.accessToken);
      const pages = await getPublicPages();
      return NextResponse.json({
        pagesSynced: result.pages.length,
        webhooksSubscribed: result.webhooksSubscribed,
        errors: result.errors,
        pages,
      });
    }

    if (body.step === "page-conversations" && body.pageId) {
      const result = await syncSinglePageConversationsChunk(
        body.pageId,
        body.nextUrl
      );
      return NextResponse.json(result);
    }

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
