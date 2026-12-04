export interface StoredPage {
  id: string;
  name: string;
  category?: string;
  pictureUrl?: string;
  accessToken: string;
  webhookSubscribed: boolean;
  webhookError?: string;
  tasks?: string[];
  syncedAt: string;
}

export interface PublicPage {
  id: string;
  name: string;
  category?: string;
  pictureUrl?: string;
  webhookSubscribed: boolean;
  webhookError?: string;
  tasks?: string[];
  syncedAt: string;
  unreadCount: number;
  conversationCount: number;
}

export interface MessageAttachment {
  type: string;
  url?: string;
}

export interface InboxMessage {
  id: string;
  pageId: string;
  conversationId: string;
  senderId: string;
  senderName?: string;
  recipientId: string;
  text: string;
  direction: "inbound" | "outbound";
  timestamp: string;
  source: "webhook" | "sync" | "reply" | "campaign" | "demo";
  attachments?: MessageAttachment[];
}

export interface Conversation {
  id: string;
  pageId: string;
  pageName: string;
  participantId: string;
  participantName: string;
  participantAvatar?: string;
  lastMessage: string;
  lastMessageAt: string;
  lastDirection: "inbound" | "outbound";
  unreadCount: number;
  messages: InboxMessage[];
}

export interface CampaignLogEntry {
  id: string;
  campaignId: string;
  pageId: string;
  pageName: string;
  recipientId: string;
  recipientName: string;
  message: string;
  status: "sent" | "failed";
  messageId?: string;
  error?: string;
  timestamp: string;
}

export interface CampaignRun {
  id: string;
  pageId: string;
  pageName: string;
  messageTemplate: string;
  delaySeconds: number;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  startedAt: string;
  completedAt?: string;
  logs: CampaignLogEntry[];
}

export interface StoreData {
  pages: Record<string, StoredPage>;
  conversations: Record<string, Conversation>;
  campaigns: CampaignRun[];
}

export interface AuthSession {
  userId: string;
  userName: string;
  userAvatar?: string;
  accessToken: string;
  expiresAt: number;
  isDemo?: boolean;
}
