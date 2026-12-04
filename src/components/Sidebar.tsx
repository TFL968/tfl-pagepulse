"use client";

import {
  CheckCircle2,
  Headphones,
  Inbox,
  LogOut,
  Megaphone,
  MessageCircle,
  Moon,
  RefreshCw,
  Send,
  Sun,
  Webhook,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { PublicPage } from "@/types/facebook";

export interface SessionInfo {
  authenticated: boolean;
  user: {
    id: string;
    name: string;
    avatar?: string;
    isDemo?: boolean;
  } | null;
  facebookConfigured: boolean;
  storageMode: string;
}

export interface SocialLinks {
  facebook: string;
  whatsapp: string;
  telegram: string;
  support: string;
}

interface SidebarProps {
  session: SessionInfo | null;
  pages: PublicPage[];
  totalUnread: number;
  selectedPageId: string;
  activeTab: "inbox" | "campaigns";
  syncing: boolean;
  loadingDemo: boolean;
  socialLinks: SocialLinks;
  darkMode: boolean;
  onSelectPage: (pageId: string) => void;
  onSelectTab: (tab: "inbox" | "campaigns") => void;
  onSyncPages: () => void;
  onDisconnect: () => void;
  onLoadDemo: () => void;
  onOpenWebhookInfo: () => void;
  onToggleDarkMode: () => void;
}

export function Sidebar({
  session,
  pages,
  totalUnread,
  selectedPageId,
  activeTab,
  syncing,
  loadingDemo,
  socialLinks,
  darkMode,
  onSelectPage,
  onSelectTab,
  onSyncPages,
  onDisconnect,
  onOpenWebhookInfo,
  onToggleDarkMode,
}: SidebarProps) {
  return (
    <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col">
      {/* Brand Header */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/tfl-pagepulse-logo.jpg"
            alt="TFL PagePulse"
            className="h-10 w-10 rounded-xl object-cover shadow-sm border border-slate-200 dark:border-slate-800"
          />
          <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            TFL PagePulse
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleDarkMode}
            title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenWebhookInfo}
            title="Webhook & App Setup"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Webhook className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 4 Social & Support Link Buttons */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
        <a
          href={socialLinks.facebook}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white shadow-xs transition-colors"
        >
          <svg
            className="h-3.5 w-3.5 fill-current shrink-0"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
          </svg>
          Facebook
        </a>

        <a
          href={socialLinks.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#25D366] hover:bg-[#20BD5A] text-white shadow-xs transition-colors"
        >
          <MessageCircle className="h-3.5 w-3.5 shrink-0" />
          WhatsApp
        </a>

        <a
          href={socialLinks.telegram}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#229ED9] hover:bg-[#1B8EC5] text-white shadow-xs transition-colors"
        >
          <Send className="h-3.5 w-3.5 shrink-0" />
          Telegram
        </a>

        <a
          href={socialLinks.support}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white shadow-xs transition-colors"
        >
          <Headphones className="h-3.5 w-3.5 shrink-0" />
          Support
        </a>
      </div>

      {/* Facebook OAuth / Demo */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
        {session?.authenticated && session.user ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {session.user.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={session.user.avatar}
                    alt={session.user.name}
                    className="h-7 w-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="h-7 w-7 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 flex items-center justify-center text-[11px] font-semibold">
                    {session.user.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex items-center gap-1.5">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {session.user.name}
                  </p>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                </div>
              </div>
              <button
                type="button"
                onClick={onDisconnect}
                title="Disconnect"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onSyncPages}
              disabled={syncing}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? "Syncing..." : "Sync Pages"}
            </button>
          </div>
        ) : (
          <a
            href="/api/auth/facebook"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
          >
            Connect Facebook Pages
          </a>
        )}
      </div>

      {/* Primary Navigation Tabs */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onSelectTab("inbox")}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
            activeTab === "inbox"
              ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900"
          }`}
        >
          <Inbox className="h-3.5 w-3.5" />
          Inbox
          {totalUnread > 0 && (
            <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-blue-600 text-white">
              {totalUnread}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("campaigns")}
          className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
            activeTab === "campaigns"
              ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-900"
          }`}
        >
          <Megaphone className="h-3.5 w-3.5" />
          Campaigns
        </button>
      </div>

      {/* Page Views List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            onSelectPage("all");
            onSelectTab("inbox");
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition-colors ${
            selectedPageId === "all"
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium"
              : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
          }`}
        >
          <span className="truncate">Unread</span>
          {totalUnread > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full ${
                selectedPageId === "all"
                  ? "bg-blue-500 text-white"
                  : "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
              }`}
            >
              {totalUnread}
            </span>
          )}
        </button>

        {pages.length > 0 && (
          <div className="pt-2 space-y-1">
            <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Pages ({pages.length})
            </p>
            {pages.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  onSelectPage(page.id);
                  onSelectTab("inbox");
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                  selectedPageId === page.id
                    ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Avatar name={page.name} src={page.pictureUrl} size="sm" />
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      page.webhookSubscribed
                        ? "bg-emerald-500"
                        : "bg-amber-400"
                    }`}
                  />
                  <span className="truncate">{page.name}</span>
                </div>
                {page.unreadCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full shrink-0 ${
                      selectedPageId === page.id
                        ? "bg-blue-500 text-white"
                        : "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
                    }`}
                  >
                    {page.unreadCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
