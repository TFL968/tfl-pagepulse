import {
  fetchPageConversations,
  fetchUserPages,
  subscribePageToWebhook,
} from "@/lib/facebook/graph";
import {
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

export async function syncUserPagesAndConversations(
  userAccessToken: string
): Promise<SyncResult> {
  const rawPages = await fetchUserPages(userAccessToken);
  const now = new Date().toISOString();
  const storedPages: StoredPage[] = [];
  const errors: Array<{ pageId: string; pageName: string; error: string }> = [];
  let webhooksSubscribed = 0;

  for (const raw of rawPages) {
    const sub = await subscribePageToWebhook(raw.id, raw.access_token);
    if (sub.success) {
      webhooksSubscribed += 1;
    } else if (sub.error) {
      errors.push({
        pageId: raw.id,
        pageName: raw.name,
        error: `Webhook subscription: ${sub.error}`,
      });
    }

    storedPages.push({
      id: raw.id,
      name: raw.name,
      category: raw.category,
      pictureUrl: raw.picture?.data?.url,
      accessToken: raw.access_token,
      webhookSubscribed: sub.success,
      webhookError: sub.error,
      tasks: raw.tasks,
      syncedAt: now,
    });
  }

  await upsertPages(storedPages);

  // Sync all historical conversations for each page in parallel-safe batches
  let conversationsSynced = 0;
  const allNormalized: Conversation[] = [];
  for (const page of storedPages) {
    try {
      const convs = await fetchPageConversations(page.id, page.accessToken);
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
        const normalized: Conversation = {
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
        };

        allNormalized.push(normalized);
        conversationsSynced += 1;
      }
    } catch (err) {
      errors.push({
        pageId: page.id,
        pageName: page.name,
        error: `Conversations sync: ${
          err instanceof Error ? err.message : "Unknown error"
        }`,
      });
    }
  }

  await upsertSyncedConversationsBatch(allNormalized);

  return {
    pagesSynced: storedPages.length,
    webhooksSubscribed,
    conversationsSynced,
    errors,
  };
}
