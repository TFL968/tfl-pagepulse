import { promises as fs } from "node:fs";
import path from "node:path";
import type {
  CampaignLogEntry,
  CampaignRun,
  Conversation,
  InboxMessage,
  PublicPage,
  StoreData,
  StoredPage,
} from "@/types/facebook";

const STORE_KEY = "fb_unified_inbox:store:v1";

const DEFAULT_STORE: StoreData = {
  pages: {},
  conversations: {},
  campaigns: [],
};

// In-memory cache for fast local/warm-lambda reads
let memoryStore: StoreData | null = null;
// Simple write queue to serialize file/KV updates within a single runtime
let writeQueue: Promise<unknown> = Promise.resolve();

function getRedisConfig(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "";
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "";
  if (url && token) {
    return { url: url.replace(/\/$/, ""), token };
  }
  return null;
}

function normalizeStore(raw: unknown): StoreData {
  let parsed: unknown = raw;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = null;
    }
  }
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      parsed = null;
    }
  }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as Partial<StoreData>;
  return {
    pages: obj.pages && typeof obj.pages === "object" ? obj.pages : {},
    conversations:
      obj.conversations && typeof obj.conversations === "object"
        ? obj.conversations
        : {},
    campaigns: Array.isArray(obj.campaigns) ? obj.campaigns : [],
  };
}

async function readFromRedis(url: string, token: string): Promise<StoreData> {
  const res = await fetch(`${url}/get/${encodeURIComponent(STORE_KEY)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Redis GET failed: ${res.status}`);
  }
  const data = (await res.json()) as { result?: unknown };
  if (!data.result) return structuredClone(DEFAULT_STORE);
  return normalizeStore(data.result);
}

async function writeToRedis(
  url: string,
  token: string,
  store: StoreData
): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(["SET", STORE_KEY, JSON.stringify(store)]),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Redis SET failed: ${res.status}`);
  }
}

function getLocalStorePath(): string {
  if (process.env.VERCEL === "1") {
    return path.join("/tmp", "fb-inbox-store.json");
  }
  return path.join(process.cwd(), ".data", "store.json");
}

async function readFromFile(): Promise<StoreData> {
  const filePath = getLocalStorePath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      pages: parsed.pages ?? {},
      conversations: parsed.conversations ?? {},
      campaigns: parsed.campaigns ?? [],
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

async function writeToFile(store: StoreData): Promise<void> {
  const filePath = getLocalStorePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(store, null, 2), "utf8");
}

export async function readStore(): Promise<StoreData> {
  const redis = getRedisConfig();
  if (redis) {
    const store = await readFromRedis(redis.url, redis.token);
    memoryStore = store;
    return store;
  }
  if (memoryStore) {
    return memoryStore;
  }
  const store = await readFromFile();
  memoryStore = store;
  return store;
}

async function updateStore<T>(
  mutator: (store: StoreData) => T | Promise<T>
): Promise<T> {
  const run = writeQueue.then(async () => {
    const store = await readStore();
    const result = await mutator(store);
    memoryStore = store;
    const redis = getRedisConfig();
    if (redis) {
      await writeToRedis(redis.url, redis.token, store);
    } else {
      await writeToFile(store);
    }
    return result;
  });

  writeQueue = run.catch(() => undefined);
  return run;
}

export function getStorageMode(): "upstash-redis" | "local-json" | "tmp-json" {
  if (getRedisConfig()) return "upstash-redis";
  if (process.env.VERCEL === "1") return "tmp-json";
  return "local-json";
}

export async function upsertPages(pages: StoredPage[]): Promise<StoredPage[]> {
  return updateStore((store) => {
    for (const page of pages) {
      store.pages[page.id] = page;
    }
    return Object.values(store.pages);
  });
}

export async function getStoredPage(pageId: string): Promise<StoredPage | null> {
  const store = await readStore();
  return store.pages[pageId] ?? null;
}

export async function getStoredPages(): Promise<StoredPage[]> {
  const store = await readStore();
  return Object.values(store.pages);
}

export async function getPublicPages(): Promise<PublicPage[]> {
  const store = await readStore();
  const conversations = Object.values(store.conversations);

  return Object.values(store.pages).map((page) => {
    const pageConvs = conversations.filter((c) => c.pageId === page.id);
    const unreadCount = pageConvs.reduce((sum, c) => sum + c.unreadCount, 0);
    return {
      id: page.id,
      name: page.name,
      category: page.category,
      pictureUrl: page.pictureUrl,
      webhookSubscribed: page.webhookSubscribed,
      webhookError: page.webhookError,
      tasks: page.tasks,
      syncedAt: page.syncedAt,
      unreadCount,
      conversationCount: pageConvs.length,
    };
  });
}

export async function recordMessage(params: {
  pageId: string;
  pageName: string;
  participantId: string;
  participantName?: string;
  participantAvatar?: string;
  message: Omit<InboxMessage, "conversationId">;
  incrementUnread: boolean;
}): Promise<Conversation> {
  return updateStore((store) => {
    const conversationId = `${params.pageId}_${params.participantId}`;
    const existing = store.conversations[conversationId];

    const fullMessage: InboxMessage = {
      ...params.message,
      conversationId,
    };

    if (existing) {
      const alreadyExists = existing.messages.some(
        (m) => m.id === fullMessage.id
      );
      if (!alreadyExists) {
        existing.messages.push(fullMessage);
        existing.messages.sort(
          (a, b) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
      }
      if (params.participantName && existing.participantName.startsWith("User ")) {
        existing.participantName = params.participantName;
      } else if (
        params.participantName &&
        params.participantName !== existing.participantName &&
        !params.participantName.startsWith("User ")
      ) {
        existing.participantName = params.participantName;
      }
      if (params.participantAvatar) {
        existing.participantAvatar = params.participantAvatar;
      }

      const latest = existing.messages[existing.messages.length - 1];
      if (latest) {
        existing.lastMessage = latest.text || "[Attachment]";
        existing.lastMessageAt = latest.timestamp;
        existing.lastDirection = latest.direction;
      }
      if (params.incrementUnread && !alreadyExists) {
        existing.unreadCount += 1;
      }
      return existing;
    }

    const created: Conversation = {
      id: conversationId,
      pageId: params.pageId,
      pageName: params.pageName,
      participantId: params.participantId,
      participantName:
        params.participantName || `User ${params.participantId.slice(-6)}`,
      participantAvatar: params.participantAvatar,
      lastMessage: fullMessage.text || "[Attachment]",
      lastMessageAt: fullMessage.timestamp,
      lastDirection: fullMessage.direction,
      unreadCount: params.incrementUnread ? 1 : 0,
      messages: [fullMessage],
    };

    store.conversations[conversationId] = created;
    return created;
  });
}

export async function upsertSyncedConversationsBatch(
  conversations: Conversation[]
): Promise<void> {
  if (conversations.length === 0) return;
  await updateStore((store) => {
    for (const conversation of conversations) {
      const existing = store.conversations[conversation.id];
      if (!existing) {
        store.conversations[conversation.id] = conversation;
        continue;
      }

      const mergedMap = new Map<string, InboxMessage>();
      for (const m of existing.messages) mergedMap.set(m.id, m);
      for (const m of conversation.messages) {
        if (!mergedMap.has(m.id)) mergedMap.set(m.id, m);
      }
      const mergedMessages = Array.from(mergedMap.values()).sort(
        (a, b) =>
          new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      const latest = mergedMessages[mergedMessages.length - 1];

      store.conversations[conversation.id] = {
        ...existing,
        participantName:
          conversation.participantName || existing.participantName,
        participantAvatar:
          conversation.participantAvatar || existing.participantAvatar,
        unreadCount: Math.max(existing.unreadCount, conversation.unreadCount),
        messages: mergedMessages,
        lastMessage: latest ? latest.text : existing.lastMessage,
        lastMessageAt: latest ? latest.timestamp : existing.lastMessageAt,
        lastDirection: latest ? latest.direction : existing.lastDirection,
      };
    }
  });
}

export async function upsertSyncedConversation(
  conversation: Conversation
): Promise<void> {
  await upsertSyncedConversationsBatch([conversation]);
}

export async function markConversationRead(
  conversationId: string
): Promise<Conversation | null> {
  return updateStore((store) => {
    const conv = store.conversations[conversationId];
    if (!conv) return null;
    conv.unreadCount = 0;
    return conv;
  });
}

export async function getConversations(
  pageId?: string
): Promise<Conversation[]> {
  const store = await readStore();
  const list = Object.values(store.conversations);
  const filtered =
    pageId && pageId !== "all"
      ? list.filter((c) => c.pageId === pageId)
      : list;

  return filtered.sort(
    (a, b) =>
      new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );
}

export async function saveCampaignRun(run: CampaignRun): Promise<void> {
  await updateStore((store) => {
    const idx = store.campaigns.findIndex((c) => c.id === run.id);
    if (idx >= 0) {
      store.campaigns[idx] = run;
    } else {
      store.campaigns.unshift(run);
    }
    // Keep last 50 campaigns
    if (store.campaigns.length > 50) {
      store.campaigns = store.campaigns.slice(0, 50);
    }
  });
}

export async function appendCampaignLog(
  campaignId: string,
  entry: CampaignLogEntry
): Promise<void> {
  await updateStore((store) => {
    const run = store.campaigns.find((c) => c.id === campaignId);
    if (!run) return;
    run.logs.unshift(entry);
    if (entry.status === "sent") run.sentCount += 1;
    else run.failedCount += 1;
  });
}

export async function completeCampaignRun(campaignId: string): Promise<void> {
  await updateStore((store) => {
    const run = store.campaigns.find((c) => c.id === campaignId);
    if (run) {
      run.completedAt = new Date().toISOString();
    }
  });
}

export async function getCampaignRuns(): Promise<CampaignRun[]> {
  const store = await readStore();
  return store.campaigns;
}

export async function clearStore(): Promise<void> {
  await updateStore((store) => {
    store.pages = {};
    store.conversations = {};
    store.campaigns = [];
  });
}
