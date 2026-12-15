import crypto from "node:crypto";

export const GRAPH_VERSION = process.env.FACEBOOK_GRAPH_VERSION || "v21.0";
export const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export const REQUIRED_FACEBOOK_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_messaging",
  "pages_manage_metadata",
] as const;

export interface GraphErrorPayload {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    error_user_title?: string;
    error_user_msg?: string;
  };
}

export interface GraphPageAccount {
  id: string;
  name: string;
  access_token: string;
  category?: string;
  tasks?: string[];
  picture?: {
    data?: {
      url?: string;
    };
  };
}

export interface GraphConversation {
  id: string;
  updated_time: string;
  unread_count?: number;
  participants?: {
    data?: Array<{ id: string; name?: string; email?: string }>;
  };
  messages?: {
    data?: Array<{
      id: string;
      message?: string;
      created_time: string;
      from?: { id: string; name?: string };
    }>;
  };
}

export function getAppBaseUrl(req?: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  }
  if (req) {
    const url = new URL(req.url);
    return `${url.protocol}//${url.host}`;
  }
  return "http://localhost:3000";
}

export function isFacebookConfigured(): boolean {
  return Boolean(
    process.env.FACEBOOK_APP_ID &&
      process.env.FACEBOOK_APP_SECRET &&
      process.env.FACEBOOK_APP_ID !== "your_facebook_app_id"
  );
}

export function buildFacebookOAuthUrl(
  redirectUri: string,
  state: string
): string {
  const appId = process.env.FACEBOOK_APP_ID;
  if (!appId) {
    throw new Error("FACEBOOK_APP_ID is not configured");
  }

  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: redirectUri,
    state,
    scope: REQUIRED_FACEBOOK_SCOPES.join(","),
    response_type: "code",
  });

  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
}

async function graphFetch<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
  });

  const data = (await res.json()) as T & GraphErrorPayload;
  if (!res.ok || data.error) {
    const e = data.error;
    const baseMsg =
      e?.error_user_msg ||
      e?.message ||
      `Graph API request failed with HTTP ${res.status}`;
    const codePart = e?.code
      ? `[#${e.code}${e.error_subcode ? `/${e.error_subcode}` : ""}] `
      : "";
    throw new Error(`${codePart}${baseMsg}`);
  }
  return data;
}

export async function exchangeCodeForToken(
  code: string,
  redirectUri: string
): Promise<{ access_token: string; expires_in?: number }> {
  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  if (!appId || !appSecret) {
    throw new Error("FACEBOOK_APP_ID or FACEBOOK_APP_SECRET is not configured");
  }

  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });

  return graphFetch<{ access_token: string; expires_in?: number }>(
    `${GRAPH_BASE}/oauth/access_token?${params.toString()}`
  );
}

export async function exchangeForLongLivedToken(
  shortLivedToken: string
): Promise<{ access_token: string; expires_in?: number }> {
  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  if (!appId || !appSecret) {
    return { access_token: shortLivedToken };
  }

  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortLivedToken,
  });

  return graphFetch<{ access_token: string; expires_in?: number }>(
    `${GRAPH_BASE}/oauth/access_token?${params.toString()}`
  );
}

export async function fetchFacebookUser(accessToken: string): Promise<{
  id: string;
  name: string;
  pictureUrl?: string;
}> {
  const params = new URLSearchParams({
    fields: "id,name,picture.type(square){url}",
    access_token: accessToken,
  });
  const data = await graphFetch<{
    id: string;
    name: string;
    picture?: { data?: { url?: string } };
  }>(`${GRAPH_BASE}/me?${params.toString()}`);

  return {
    id: data.id,
    name: data.name,
    pictureUrl: data.picture?.data?.url,
  };
}

export async function fetchUserPages(
  userAccessToken: string
): Promise<GraphPageAccount[]> {
  const pages: GraphPageAccount[] = [];
  const params = new URLSearchParams({
    fields: "id,name,access_token,category,tasks,picture{url}",
    limit: "100",
    access_token: userAccessToken,
  });

  let nextUrl: string | undefined =
    `${GRAPH_BASE}/me/accounts?${params.toString()}`;

  while (nextUrl) {
    const res: {
      data?: GraphPageAccount[];
      paging?: { next?: string };
    } = await graphFetch(nextUrl);
    if (res.data?.length) {
      pages.push(...res.data);
    }
    nextUrl = res.paging?.next;
  }

  return pages;
}

export async function subscribePageToWebhook(
  pageId: string,
  pageAccessToken: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const params = new URLSearchParams({
      subscribed_fields:
        "messages,messaging_postbacks,message_deliveries,message_reads",
      access_token: pageAccessToken,
    });

    const data = await graphFetch<{ success?: boolean }>(
      `${GRAPH_BASE}/${encodeURIComponent(pageId)}/subscribed_apps?${params.toString()}`,
      { method: "POST" }
    );

    return { success: Boolean(data.success) };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to subscribe page",
    };
  }
}

export async function fetchPageConversationsChunk(
  pageId: string,
  pageAccessToken: string,
  cursorUrl?: string | null,
  maxBatches = 2
): Promise<{ conversations: GraphConversation[]; nextUrl: string | null }> {
  const conversations: GraphConversation[] = [];
  const params = new URLSearchParams({
    fields:
      "id,updated_time,unread_count,participants,messages.limit(3){id,message,from,created_time}",
    limit: "100",
    access_token: pageAccessToken,
  });

  let nextUrl: string | null =
    cursorUrl ||
    `${GRAPH_BASE}/${encodeURIComponent(pageId)}/conversations?${params.toString()}`;

  let batches = 0;
  while (nextUrl && batches < maxBatches) {
    const res: {
      data?: GraphConversation[];
      paging?: { next?: string };
    } = await graphFetch(nextUrl);

    if (res.data?.length) {
      conversations.push(...res.data);
    }
    nextUrl = res.paging?.next ?? null;
    batches += 1;
  }

  return { conversations, nextUrl };
}

export async function fetchPageConversations(
  pageId: string,
  pageAccessToken: string
): Promise<GraphConversation[]> {
  const conversations: GraphConversation[] = [];
  let nextUrl: string | null = null;
  do {
    const chunk = await fetchPageConversationsChunk(
      pageId,
      pageAccessToken,
      nextUrl,
      5
    );
    conversations.push(...chunk.conversations);
    nextUrl = chunk.nextUrl;
  } while (nextUrl);

  return conversations;
}

export async function fetchUserProfile(
  psid: string,
  pageAccessToken: string
): Promise<{ name?: string; profilePic?: string }> {
  try {
    const params = new URLSearchParams({
      fields: "name,first_name,last_name,profile_pic",
      access_token: pageAccessToken,
    });
    const data = await graphFetch<{
      name?: string;
      first_name?: string;
      last_name?: string;
      profile_pic?: string;
    }>(`${GRAPH_BASE}/${encodeURIComponent(psid)}?${params.toString()}`);

    const name =
      data.name ||
      [data.first_name, data.last_name].filter(Boolean).join(" ") ||
      undefined;
    return { name, profilePic: data.profile_pic };
  } catch {
    return {};
  }
}

export interface MessengerButton {
  type: "web_url" | "postback";
  title: string;
  url?: string;
  payload?: string;
}

export interface MediaAttachmentInput {
  type: "image" | "video";
  url: string;
}

export async function sendPageMessage(params: {
  pageAccessToken: string;
  recipientId: string;
  text: string;
  buttons?: MessengerButton[];
  media?: MediaAttachmentInput;
  messagingType?: "RESPONSE" | "UPDATE" | "MESSAGE_TAG";
  tag?: string;
}): Promise<{ recipient_id: string; message_id: string }> {
  const qs = new URLSearchParams({
    access_token: params.pageAccessToken,
  });
  const endpoint = `${GRAPH_BASE}/me/messages?${qs.toString()}`;

  let lastResult: { recipient_id: string; message_id: string } | null = null;

  // Send image or video attachment first if provided
  if (params.media?.url?.trim()) {
    const mediaBody: Record<string, unknown> = {
      recipient: { id: params.recipientId },
      messaging_type: params.messagingType ?? "RESPONSE",
      message: {
        attachment: {
          type: params.media.type,
          payload: {
            url: params.media.url.trim(),
            is_reusable: true,
          },
        },
      },
    };
    if (params.messagingType === "MESSAGE_TAG" && params.tag) {
      mediaBody.tag = params.tag;
    }

    lastResult = await graphFetch<{ recipient_id: string; message_id: string }>(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mediaBody),
      }
    );
  }

  const validButtons = (params.buttons ?? [])
    .filter((b) => b.title.trim() && (b.type === "web_url" ? b.url?.trim() : true))
    .slice(0, 3)
    .map((b) => {
      const safeTitle = Array.from(b.title.trim()).slice(0, 20).join("");
      return b.type === "web_url"
        ? {
            type: "web_url",
            url: b.url!.trim(),
            title: safeTitle,
          }
        : {
            type: "postback",
            title: safeTitle,
            payload: (b.payload || b.title).trim(),
          };
    });

  if (!params.text.trim() && validButtons.length === 0 && lastResult) {
    return lastResult;
  }

  const messagePayload =
    validButtons.length > 0
      ? {
          attachment: {
            type: "template",
            payload: {
              template_type: "button",
              text: params.text.slice(0, 640),
              buttons: validButtons,
            },
          },
        }
      : { text: params.text };

  const body: Record<string, unknown> = {
    recipient: { id: params.recipientId },
    messaging_type: params.messagingType ?? "RESPONSE",
    message: messagePayload,
  };
  if (params.messagingType === "MESSAGE_TAG" && params.tag) {
    body.tag = params.tag;
  }

  return graphFetch<{ recipient_id: string; message_id: string }>(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!signatureHeader) return false;
  const [algo, hash] = signatureHeader.split("=");
  if (algo !== "sha256" || !hash) return false;

  const expected = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const hashBuf = Buffer.from(hash, "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (hashBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(hashBuf, expectedBuf);
}
