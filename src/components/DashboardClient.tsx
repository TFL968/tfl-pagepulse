"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { CampaignView, type CampaignRecipient } from "@/components/CampaignView";
import { InboxView } from "@/components/InboxView";
import {
  Sidebar,
  type SessionInfo,
  type SocialLinks,
} from "@/components/Sidebar";
import { WebhookModal } from "@/components/WebhookModal";
import type { CampaignRun, Conversation, PublicPage } from "@/types/facebook";

interface DashboardClientProps {
  initialError?: string | null;
  initialConnected?: boolean;
}

const FIXED_SOCIAL_LINKS: SocialLinks = {
  facebook: "https://www.facebook.com/tflautomotion",
  whatsapp: "https://wa.me/8801339704076",
  telegram: "https://t.me/terrafusionlabs",
  support: "https://t.me/TFL_admin",
};

export function DashboardClient({
  initialError,
  initialConnected,
}: DashboardClientProps) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [pages, setPages] = useState<PublicPage[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [campaignRecipients, setCampaignRecipients] = useState<
    CampaignRecipient[]
  >([]);
  const [campaigns, setCampaigns] = useState<CampaignRun[]>([]);

  const [selectedPageId, setSelectedPageId] = useState<string>("all");
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [activeTab, setActiveTab] = useState<"inbox" | "campaigns">("inbox");

  const [syncing, setSyncing] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [campaignRunning, setCampaignRunning] = useState(false);

  const [banner, setBanner] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(
    initialError
      ? { type: "error", message: initialError }
      : initialConnected
        ? {
            type: "success",
            message:
              "Facebook connected! Pages synced and subscribed to webhooks.",
          }
        : null
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const savedTheme = localStorage.getItem("tfl_pagepulse_theme");
        const isDark = savedTheme === "dark";
        setDarkMode(isDark);
        document.documentElement.classList.toggle("dark", isDark);
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  function handleToggleDarkMode() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("tfl_pagepulse_theme", next ? "dark" : "light");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  const refreshData = useCallback(async (pageFilter: string) => {
    const sessionRes = await fetch("/api/auth/session", { cache: "no-store" });
    if (!sessionRes.ok) return;

    const sessionData = (await sessionRes.json()) as SessionInfo;
    setSession(sessionData);

    if (!sessionData.authenticated) {
      setCampaignRecipients([]);
      setConversations([]);
      setPages([]);
      setTotalUnread(0);
      setCampaigns([]);
      return;
    }

    const [pagesRes, inboxRes, recipientsRes, campaignsRes] = await Promise.all([
      fetch("/api/pages", { cache: "no-store" }),
      fetch(`/api/inbox?pageId=${encodeURIComponent(pageFilter)}&limit=400`, {
        cache: "no-store",
      }),
      fetch("/api/campaigns/recipients?pageId=all", { cache: "no-store" }),
      fetch("/api/campaigns", { cache: "no-store" }),
    ]);

    if (pagesRes.ok) {
      const pData = (await pagesRes.json()) as {
        pages: PublicPage[];
        totalUnread: number;
      };
      setPages(pData.pages);
      setTotalUnread(pData.totalUnread);
    }

    if (inboxRes.ok) {
      const data = (await inboxRes.json()) as {
        conversations: Conversation[];
        pages: PublicPage[];
        totalUnread: number;
      };
      setConversations(data.conversations);
      setPages(data.pages);
      setTotalUnread(data.totalUnread);
    } else {
      const errText = await inboxRes.text().catch(() => "");
      setBanner({
        type: "error",
        message: `Inbox load error (${inboxRes.status}): ${errText.slice(0, 140)}`,
      });
    }

    if (recipientsRes.ok) {
      const rData = (await recipientsRes.json()) as {
        recipients: CampaignRecipient[];
      };
      setCampaignRecipients(rData.recipients);
    }

    if (campaignsRes.ok) {
      const data = (await campaignsRes.json()) as { campaigns: CampaignRun[] };
      setCampaigns(data.campaigns);
    }
  }, []);

  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void refreshData(selectedPageId);
    }, 0);
    return () => {
      clearTimeout(initialTimer);
    };
  }, [refreshData, selectedPageId]);

  async function handleSyncPages() {
    setSyncing(true);
    setBanner(null);
    try {
      const pagesRes = await fetch("/api/pages/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "pages" }),
      });
      const pagesText = await pagesRes.text();
      let pagesData: {
        error?: string;
        pagesSynced?: number;
        pages?: PublicPage[];
      } = {};
      try {
        pagesData = JSON.parse(pagesText);
      } catch {
        throw new Error(
          pagesText.slice(0, 120) || `Sync failed (HTTP ${pagesRes.status})`
        );
      }
      if (!pagesRes.ok) {
        throw new Error(pagesData.error || "Sync failed");
      }

      const syncedPages = pagesData.pages ?? [];
      if (syncedPages.length > 0) {
        setPages(syncedPages);
      }
      let totalConversations = 0;

      for (let i = 0; i < syncedPages.length; i++) {
        const p = syncedPages[i];
        let nextUrl: string | null = null;
        let pageCount = 0;

        do {
          setBanner({
            type: "success",
            message: `Syncing ${p.name} (${i + 1}/${syncedPages.length})${pageCount > 0 ? ` · ${pageCount} loaded` : ""}...`,
          });
          const convRes = await fetch("/api/pages/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              step: "page-conversations",
              pageId: p.id,
              nextUrl,
            }),
          });
          if (!convRes.ok) {
            nextUrl = null;
            break;
          }
          const convData = (await convRes.json().catch(() => ({}))) as {
            conversationsSynced?: number;
            nextUrl?: string | null;
          };
          const chunkCount = convData.conversationsSynced ?? 0;
          pageCount += chunkCount;
          totalConversations += chunkCount;
          nextUrl = convData.nextUrl ?? null;
        } while (nextUrl);
      }

      setBanner({
        type: "success",
        message: `Synced ${syncedPages.length} pages · ${totalConversations} conversations.`,
      });
      await refreshData(selectedPageId);
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to sync pages",
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleDisconnect() {
    await fetch("/api/auth/session", { method: "DELETE" });
    await refreshData("all");
    setSelectedPageId("all");
    setBanner(null);
  }

  async function handleLoadDemo() {
    setLoadingDemo(true);
    setBanner(null);
    try {
      const res = await fetch("/api/demo/seed", { method: "POST" });
      if (!res.ok) throw new Error("Failed to load demo workspace");
      await refreshData("all");
      setSelectedPageId("all");
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof Error ? err.message : "Demo load failed",
      });
    } finally {
      setLoadingDemo(false);
    }
  }

  async function handleSelectConversation(conv: Conversation) {
    setSelectedConversationId(conv.id);
    if (conv.unreadCount > 0) {
      await fetch("/api/inbox/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conv.id }),
      });
      await refreshData(selectedPageId);
    }
  }

  async function handleSendReply(
    pageId: string,
    recipientId: string,
    text: string
  ) {
    const res = await fetch("/api/inbox/reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pageId, recipientId, text }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Reply failed");
    }
    await refreshData(selectedPageId);
  }

  return (
    <div className="min-h-screen lg:h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        session={session}
        pages={pages}
        totalUnread={totalUnread}
        selectedPageId={selectedPageId}
        activeTab={activeTab}
        syncing={syncing}
        loadingDemo={loadingDemo}
        socialLinks={FIXED_SOCIAL_LINKS}
        darkMode={darkMode}
        onSelectPage={(id) => {
          setSelectedPageId(id);
          setSelectedConversationId(null);
        }}
        onSelectTab={setActiveTab}
        onSyncPages={handleSyncPages}
        onDisconnect={handleDisconnect}
        onLoadDemo={handleLoadDemo}
        onOpenWebhookInfo={() => setWebhookModalOpen(true)}
        onToggleDarkMode={handleToggleDarkMode}
      />

      <main className="flex-1 flex flex-col min-h-0">
        {banner && (
          <div
            className={`px-4 py-2.5 text-xs flex items-center justify-between gap-3 border-b ${
              banner.type === "error"
                ? "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
                : "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === "error" && (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{banner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-0.5 rounded hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!session?.authenticated ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/tfl-pagepulse-logo.jpg"
              alt="TFL PagePulse"
              className="h-16 w-16 rounded-2xl object-cover shadow-md border border-slate-200 dark:border-slate-800"
            />
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                TFL PagePulse
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connect your Facebook account to access your Pages, Inbox, and
                Campaigns.
              </p>
            </div>
            <a
              href="/api/auth/facebook"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white shadow-sm transition-colors"
            >
              Connect Facebook Pages
            </a>
          </div>
        ) : activeTab === "inbox" ? (
          <InboxView
            pages={pages}
            conversations={conversations}
            selectedPageId={selectedPageId}
            selectedConversationId={selectedConversationId}
            isDemo={Boolean(session?.user?.isDemo)}
            onSelectConversation={handleSelectConversation}
            onSendReply={handleSendReply}
          />
        ) : (
          <CampaignView
            pages={pages}
            allConversations={campaignRecipients}
            history={campaigns}
            onCampaignComplete={() => refreshData(selectedPageId)}
            onRunningChange={setCampaignRunning}
          />
        )}
      </main>

      <WebhookModal
        open={webhookModalOpen}
        onClose={() => setWebhookModalOpen(false)}
      />
    </div>
  );
}
