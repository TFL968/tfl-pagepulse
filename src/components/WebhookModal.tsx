"use client";

import { Check, Copy, X } from "lucide-react";
import { useState } from "react";

interface WebhookModalProps {
  open: boolean;
  onClose: () => void;
}

export function WebhookModal({ open, onClose }: WebhookModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-app.vercel.app";
  const webhookUrl = `${origin}/api/webhook`;

  function copyUrl() {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Meta App & Webhook Setup
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
              1. Webhook Callback URL
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 font-mono text-[11px] truncate">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={copyUrl}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
              2. OAuth Redirect URI
            </p>
            <code className="block px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 font-mono text-[11px] break-all">
              {`${origin}/api/auth/facebook/callback`}
            </code>
          </div>

          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
              3. Requested Graph API Permissions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                "pages_show_list",
                "pages_read_engagement",
                "pages_messaging",
                "pages_manage_metadata",
              ].map((scope) => (
                <span
                  key={scope}
                  className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono text-[11px]"
                >
                  {scope}
                </span>
              ))}
            </div>
          </div>

          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
              4. Vercel Environment Variables
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              Set{" "}
              <code>FACEBOOK_APP_ID</code>,{" "}
              <code>FACEBOOK_APP_SECRET</code>,{" "}
              <code>WEBHOOK_VERIFY_TOKEN</code>,{" "}
              <code>SESSION_SECRET</code>, and{" "}
              <code>UPSTASH_REDIS_REST_URL</code> +{" "}
              <code>UPSTASH_REDIS_REST_TOKEN</code> (for persistent storage on
              Vercel).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
