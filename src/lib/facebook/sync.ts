import {
  fetchPageConversations,
  fetchPageConversationsChunk,
  fetchUserPages,
  subscribePageToWebhook,
  type GraphConversation,
} from "@/lib/facebook/graph";
import {
  getStoredPage,
  upsertPages,
  upsertSyncedConversationsBatch,
} from "@/lib/store";
import type { Conversation, InboxMessage, StoredPage } from "@/types/facebook";

export interface SyncResult {
  pagesSynced: number;
  webhooksSubscribed: number;
  conversationsSynced: number;
  errors: Array<{ pageId: string; pageName: string; error: string }>;
}

export async function syncPagesOnly(
  userAccessToken: string
): Promise<{
  pages: StoredPage[];
  webhooksSubscribed: number;
  errors: Array<{ pageId: string; pageName: string; error: string }>;
}> {
  const rawPages = await fetchUserPages(userAccessToken);
  const now = new Date().toISOString();
  const errors: Array<{ pageId: string; pageName: string; error: string }> = [];

  const subResults = await Promise.all(
    rawPages.map(async (raw) => {
      const sub = await subscribePageToWebhook(raw.id, raw.access_token);
      if (!sub.success && sub.error) {
        errors.push({
          pageId: raw.id,
          pageName: raw.name,
          error: `Webhook subscription: ${sub.error}`,
        });
      }
      return { raw, sub };
    })
  );

  let webhooksSubscribed = 0;
  const storedPages: StoredPage[] = subResults.map(({ raw, sub }) => {
    if (sub.success) webhooksSubscribed += 1;
    return {
      id: raw.id,
      name: raw.name,
      category: raw.category,
      pictureUrl: raw.picture?.data?.url,
      accessToken: raw.access_token,
      webhookSubscribed: sub.success,
      webhookError: sub.error,
      tasks: raw.tasks,
      syncedAt: now,
    };
  });

  await upsertPages(storedPages);
  return { pages: storedPages, webhooksSubscribed, errors };
}

function normalizeConversations(
  convs: GraphConversation[],
  page: StoredPage
): Conversation[] {
  const normalizedList: Conversation[] = [];
  for (const conv of convs) {
    const participant = conv.participants?.data?.find(
      (p) => p.id !== page.id
    );
    if (!participant) continue;

    const messages: InboxMessage[] = (conv.messages?.data ?? [])
      .slice()
      .reverse()
      .map((m) => {
        const isFromPage = m.from?.id === page.id;
        return {
          id: m.id,
          pageId: page.id,
          conversationId: `${page.id}_${participant.id}`,
          senderId: m.from?.id || participant.id,
          senderName: m.from?.name || participant.name,
          recipientId: isFromPage ? participant.id : page.id,
          text: m.message || "[Attachment]",
          direction: isFromPage ? "outbound" : "inbound",
          timestamp: m.created_time,
          source: "sync",
        };
      });

    const latest = messages[messages.length - 1];
    normalizedList.push({
      id: `${page.id}_${participant.id}`,
      pageId: page.id,
      pageName: page.name,
      participantId: participant.id,
      participantName:
        participant.name || `User ${participant.id.slice(-6)}`,
      lastMessage: latest?.text || "",
      lastMessageAt: latest?.timestamp || conv.updated_time,
      lastDirection: latest?.direction || "inbound",
      unreadCount: conv.unread_count ?? 0,
      messages,
    });
  }
  return normalizedList;
}

export async function syncSinglePageConversationsChunk(
  pageId: string,
  cursorUrl?: string | null
): Promise<{ conversationsSynced: number; nextUrl: string | null; error?: string }> {
  const page = await getStoredPage(pageId);
  if (!page) {
    return { conversationsSynced: 0, nextUrl: null, error: "Page not found" };
  }

  try {
    const { conversations, nextUrl } = await fetchPageConversationsChunk(
      page.id,
      page.accessToken,
      cursorUrl,
      2
    );
    const normalizedList = normalizeConversations(conversations, page);
    await upsertSyncedConversationsBatch(normalizedList);
    return { conversationsSynced: normalizedList.length, nextUrl };
  } catch (err) {
    return {
      conversationsSynced: 0,
      nextUrl: null,
      error: err instanceof Error ? err.message : "Unknown sync error",
    };
  }
}

export async function syncSinglePageConversations(
  pageId: string
): Promise<{ conversationsSynced: number; error?: string }> {
  const page = await getStoredPage(pageId);
  if (!page) {
    return { conversationsSynced: 0, error: "Page not found" };
  }

  try {
    const convs = await fetchPageConversations(page.id, page.accessToken);
    const normalizedList = normalizeConversations(convs, page);
    await upsertSyncedConversationsBatch(normalizedList);
    return { conversationsSynced: normalizedList.length };
  } catch (err) {
    return {
      conversationsSynced: 0,
      error: err instanceof Error ? err.message : "Unknown sync error",
    };
  }
}

export async function syncUserPagesAndConversations(
  userAccessToken: string
): Promise<SyncResult> {
  const { pages, webhooksSubscribed, errors } =
    await syncPagesOnly(userAccessToken);

  let conversationsSynced = 0;
  for (const page of pages) {
    const res = await syncSinglePageConversations(page.id);
    conversationsSynced += res.conversationsSynced;
    if (res.error) {
      errors.push({
        pageId: page.id,
        pageName: page.name,
        error: `Conversations sync: ${res.error}`,
      });
    }
  }

  return {
    pagesSynced: pages.length,
    webhooksSubscribed,
    conversationsSynced,
    errors,
  };
}
