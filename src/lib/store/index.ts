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
const PAGES_KEY = "fb_unified_inbox:pages:v1";
const CAMPAIGNS_KEY = "fb_unified_inbox:campaigns:v1";

const DEFAULT_STORE: StoreData = {
  pages: {},
  conversations: {},
  campaigns: [],
};

let memoryStore: StoreData | null = null;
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

function unwrapJson<T>(raw: unknown): T | null {
  let parsed: unknown = raw;
  for (let i = 0; i < 2; i++) {
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return null;
      }
    }
  }
  return (parsed && typeof parsed === "object" ? parsed : null) as T | null;
}

async function redisGet<T>(
  url: string,
  token: string,
  key: string
): Promise<T | null> {
  const res = await fetch(`${url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Redis GET failed: ${res.status}`);
  }
  const data = (await res.json()) as { result?: unknown };
  if (!data.result) return null;
  return unwrapJson<T>(data.result);
}

async function redisSet(
  url: string,
  token: string,
  key: string,
  value: unknown
): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(["SET", key, JSON.stringify(value)]),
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

async function readPagesMap(): Promise<Record<string, StoredPage>> {
  const redis = getRedisConfig();
  if (redis) {
    const dedicated = await redisGet<Record<string, StoredPage>>(
      redis.url,
      redis.token,
      PAGES_KEY
    );
    if (dedicated && Object.keys(dedicated).length > 0) {
      return dedicated;
    }
    // Fallback migration from legacy combined key if present
    const legacy = await redisGet<Partial<StoreData>>(
      redis.url,
      redis.token,
      STORE_KEY
    );
    if (legacy?.pages && Object.keys(legacy.pages).length > 0) {
      await redisSet(redis.url, redis.token, PAGES_KEY, legacy.pages);
      return legacy.pages;
    }
    return {};
  }
  const store = memoryStore ?? (await readFromFile());
  memoryStore = store;
  return store.pages;
}

async function writePagesMap(pages: Record<string, StoredPage>): Promise<void> {
  const redis = getRedisConfig();
  if (redis) {
    await redisSet(redis.url, redis.token, PAGES_KEY, pages);
    return;
  }
  const store = memoryStore ?? (await readFromFile());
  store.pages = pages;
  memoryStore = store;
  await writeToFile(store);
}

async function readConversationsMap(): Promise<Record<string, Conversation>> {
  const redis = getRedisConfig();
  if (redis) {
    const data = await redisGet<Partial<StoreData>>(
      redis.url,
      redis.token,
      STORE_KEY
    );
    return data?.conversations && typeof data.conversations === "object"
      ? data.conversations
      : {};
  }
  const store = memoryStore ?? (await readFromFile());
  memoryStore = store;
  return store.conversations;
}

async function writeConversationsMap(
  conversations: Record<string, Conversation>
): Promise<void> {
  const redis = getRedisConfig();
  if (redis) {
    await redisSet(redis.url, redis.token, STORE_KEY, { conversations });
    return;
  }
  const store = memoryStore ?? (await readFromFile());
  store.conversations = conversations;
  memoryStore = store;
  await writeToFile(store);
}

async function readCampaignsList(): Promise<CampaignRun[]> {
  const redis = getRedisConfig();
  if (redis) {
    const list = await redisGet<CampaignRun[]>(
      redis.url,
      redis.token,
      CAMPAIGNS_KEY
    );
    return Array.isArray(list) ? list : [];
  }
  const store = memoryStore ?? (await readFromFile());
  memoryStore = store;
  return store.campaigns;
}

async function writeCampaignsList(campaigns: CampaignRun[]): Promise<void> {
  const redis = getRedisConfig();
  if (redis) {
    await redisSet(redis.url, redis.token, CAMPAIGNS_KEY, campaigns);
    return;
  }
  const store = memoryStore ?? (await readFromFile());
  store.campaigns = campaigns;
  memoryStore = store;
  await writeToFile(store);
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(fn);
  writeQueue = run.catch(() => undefined);
  return run;
}

export function getStorageMode(): "upstash-redis" | "local-json" | "tmp-json" {
  if (getRedisConfig()) return "upstash-redis";
  if (process.env.VERCEL === "1") return "tmp-json";
  return "local-json";
}

export async function upsertPages(pages: StoredPage[]): Promise<StoredPage[]> {
  return enqueue(async () => {
    const map = await readPagesMap();
    for (const page of pages) {
      map[page.id] = page;
    }
    await writePagesMap(map);
    return Object.values(map);
  });
}

export async function getStoredPage(pageId: string): Promise<StoredPage | null> {
  const map = await readPagesMap();
  return map[pageId] ?? null;
}

export async function getStoredPages(): Promise<StoredPage[]> {
  const map = await readPagesMap();
  return Object.values(map);
}

export async function getPublicPages(): Promise<PublicPage[]> {
  const pagesMap = await readPagesMap();
  let conversations: Conversation[] = [];
  try {
    const convsMap = await readConversationsMap();
    conversations = Object.values(convsMap);
  } catch {
    conversations = [];
  }

  return Object.values(pagesMap).map((page) => {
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
  return enqueue(async () => {
    const convsMap = await readConversationsMap();
    const conversationId = `${params.pageId}_${params.participantId}`;
    const existing = convsMap[conversationId];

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
      await writeConversationsMap(convsMap);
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

    convsMap[conversationId] = created;
    await writeConversationsMap(convsMap);
    return created;
  });
}

export async function upsertSyncedConversationsBatch(
  conversations: Conversation[]
): Promise<void> {
  if (conversations.length === 0) return;
  await enqueue(async () => {
    const convsMap = await readConversationsMap();
    for (const conversation of conversations) {
      const existing = convsMap[conversation.id];
      if (!existing) {
        convsMap[conversation.id] = conversation;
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

      convsMap[conversation.id] = {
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
    await writeConversationsMap(convsMap);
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
  return enqueue(async () => {
    const convsMap = await readConversationsMap();
    const conv = convsMap[conversationId];
    if (!conv) return null;
    conv.unreadCount = 0;
    await writeConversationsMap(convsMap);
    return conv;
  });
}

export async function getConversations(
  pageId?: string
): Promise<Conversation[]> {
  const convsMap = await readConversationsMap();
  const list = Object.values(convsMap);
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
  await enqueue(async () => {
    const campaigns = await readCampaignsList();
    const idx = campaigns.findIndex((c) => c.id === run.id);
    if (idx >= 0) {
      campaigns[idx] = run;
    } else {
      campaigns.unshift(run);
    }
    if (campaigns.length > 25) {
      campaigns.length = 25;
    }
    await writeCampaignsList(campaigns);
  });
}

export async function appendCampaignLog(
  campaignId: string,
  entry: CampaignLogEntry
): Promise<void> {
  await enqueue(async () => {
    const campaigns = await readCampaignsList();
    const run = campaigns.find((c) => c.id === campaignId);
    if (!run) return;
    run.logs.unshift(entry);
    if (run.logs.length > 200) {
      run.logs.length = 200;
    }
    if (entry.status === "sent") run.sentCount += 1;
    else run.failedCount += 1;
    await writeCampaignsList(campaigns);
  });
}

export async function completeCampaignRun(campaignId: string): Promise<void> {
  await enqueue(async () => {
    const campaigns = await readCampaignsList();
    const run = campaigns.find((c) => c.id === campaignId);
    if (run) {
      run.completedAt = new Date().toISOString();
      await writeCampaignsList(campaigns);
    }
  });
}

export async function getCampaignRuns(): Promise<CampaignRun[]> {
  return readCampaignsList();
}

export async function clearStore(): Promise<void> {
  await enqueue(async () => {
    await writePagesMap({});
    await writeConversationsMap({});
    await writeCampaignsList([]);
  });
}
