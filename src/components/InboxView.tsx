"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCheck,
  MessageSquare,
  Search,
  Send,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { Conversation, PublicPage } from "@/types/facebook";

interface InboxViewProps {
  pages: PublicPage[];
  conversations: Conversation[];
  selectedPageId: string;
  selectedConversationId: string | null;
  isDemo: boolean;
  onSelectConversation: (conv: Conversation) => void;
  onSendReply: (
    pageId: string,
    recipientId: string,
    text: string
  ) => Promise<void>;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function InboxView({
  pages,
  conversations,
  selectedPageId,
  selectedConversationId,
  isDemo,
  onSelectConversation,
  onSendReply,
}: InboxViewProps) {
  const [search, setSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [loadedMessages, setLoadedMessages] = useState<
    Record<string, Conversation["messages"]>
  >({});

  const selectedPage = pages.find((p) => p.id === selectedPageId);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (unreadOnly && c.unreadCount === 0) return false;
      if (!q) return true;
      return (
        c.participantName.toLowerCase().includes(q) ||
        c.pageName.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [conversations, search, unreadOnly]);

  const activeConversation =
    conversations.find((c) => c.id === selectedConversationId) ||
    filteredConversations[0] ||
    null;

  const activeMessages = activeConversation
    ? loadedMessages[activeConversation.id] ?? activeConversation.messages
    : [];

  useEffect(() => {
    if (!activeConversation) return;
    let cancelled = false;
    fetch(
      `/api/inbox/messages?conversationId=${encodeURIComponent(activeConversation.id)}`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { conversation?: Conversation } | null) => {
        if (!cancelled && data?.conversation?.messages) {
          setLoadedMessages((prev) => ({
            ...prev,
            [activeConversation.id]: data.conversation!.messages,
          }));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeConversation?.id, activeConversation?.lastMessageAt]);

  async function handleReplySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConversation || !replyText.trim() || sending) return;
    setSending(true);
    setReplyError(null);
    try {
      await onSendReply(
        activeConversation.pageId,
        activeConversation.participantId,
        replyText.trim()
      );
      setReplyText("");
    } catch (err) {
      setReplyError(
        err instanceof Error ? err.message : "Failed to send message"
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Top Bar */}
      <header className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {selectedPage ? selectedPage.name : "Unread"}
        </h2>
      </header>

      {/* Split Pane */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0">
        {/* Conversation List */}
        <div className="md:col-span-5 lg:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex flex-col min-h-0 max-h-80 md:max-h-none">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search sender, page, or message..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500">
                {filteredConversations.length} conversation
                {filteredConversations.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                onClick={() => setUnreadOnly((v) => !v)}
                className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                  unreadOnly
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                Unread only
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <MessageSquare className="h-7 w-7 mx-auto opacity-40" />
                <p>No conversations match your filter.</p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = activeConversation?.id === conv.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv)}
                    className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                      isActive
                        ? "bg-blue-50/80 dark:bg-blue-950/40"
                        : "hover:bg-white dark:hover:bg-slate-900"
                    }`}
                  >
                    <Avatar
                      name={conv.participantName}
                      src={conv.participantAvatar}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {conv.participantName}
                        </p>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatTime(conv.lastMessageAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium truncate">
                        {conv.pageName}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {conv.lastDirection === "outbound" ? "You: " : ""}
                          {conv.lastMessage}
                        </p>
                        {conv.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-blue-600 text-white shrink-0">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Message Thread */}
        <div className="md:col-span-7 lg:col-span-8 flex flex-col min-h-0 bg-white dark:bg-slate-950">
          {activeConversation ? (
            <>
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={activeConversation.participantName}
                    src={activeConversation.participantAvatar}
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {activeConversation.participantName}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {activeConversation.pageName}
                    </p>
                  </div>
                </div>
                {activeConversation.unreadCount === 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                    <CheckCheck className="h-3.5 w-3.5" />
                    Read
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {activeMessages.map((msg) => {
                  const outbound = msg.direction === "outbound";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        outbound ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                          outbound
                            ? "bg-blue-600 text-white rounded-br-sm"
                            : "bg-slate-100 dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-bl-sm"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">
                          {msg.text}
                        </p>
                      </div>
                      <span className="mt-1 text-[10px] text-slate-400">
                        {formatTime(msg.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={handleReplySubmit}
                className="p-3.5 border-t border-slate-200 dark:border-slate-800 space-y-2"
              >
                {replyError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {replyError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply as ${activeConversation.pageName}...`}
                    className="flex-1 px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || sending}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sending ? "Sending..." : "Send"}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 space-y-2">
              <MessageSquare className="h-10 w-10 opacity-30" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                Select a conversation
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
