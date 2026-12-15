"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type {
  CampaignLogEntry,
  CampaignRun,
  Conversation,
  PublicPage,
} from "@/types/facebook";

export interface CampaignRecipient {
  id: string;
  pageId: string;
  pageName: string;
  participantId: string;
  participantName: string;
  participantAvatar?: string;
}

interface CampaignViewProps {
  pages: PublicPage[];
  allConversations: CampaignRecipient[];
  history: CampaignRun[];
  onCampaignComplete: () => void;
  onRunningChange?: (running: boolean) => void;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true }
    );
  });
}

export function CampaignView({
  pages,
  allConversations,
  history,
  onCampaignComplete,
  onRunningChange,
}: CampaignViewProps) {
  const [selectedPageId, setSelectedPageId] = useState<string>("all");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [messageTemplate, setMessageTemplate] = useState(
    "Hi {first_name}, thanks for messaging us! Let us know if you have any questions."
  );
  const [buttons, setButtons] = useState<Array<{ title: string; url: string }>>(
    []
  );
  const [mediaType, setMediaType] = useState<"none" | "image" | "video">(
    "none"
  );
  const [mediaUrl, setMediaUrl] = useState("");
  const [delaySeconds, setDelaySeconds] = useState<number>(2);

  const [running, setRunning] = useState(false);
  const [waitingNote, setWaitingNote] = useState<string | null>(null);
  const [liveLogs, setLiveLogs] = useState<CampaignLogEntry[]>([]);
  const [progress, setProgress] = useState({
    total: 0,
    sent: 0,
    failed: 0,
  });
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const syncedPageIds = useMemo(
    () => new Set(pages.map((p) => p.id)),
    [pages]
  );

  const pageRecipients = useMemo(() => {
    const syncedOnly = allConversations.filter((c) =>
      syncedPageIds.has(c.pageId)
    );
    if (selectedPageId === "all") return syncedOnly;
    return syncedOnly.filter((c) => c.pageId === selectedPageId);
  }, [allConversations, selectedPageId, syncedPageIds]);

  function makeKey(conv: CampaignRecipient): string {
    return `${conv.pageId}::${conv.participantId}`;
  }

  function toggleRecipient(key: string) {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function selectAllRecipients() {
    setSelectedKeys(pageRecipients.map(makeKey));
  }

  function clearRecipients() {
    setSelectedKeys([]);
  }

  async function handleStartCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (selectedKeys.length === 0 || !messageTemplate.trim()) return;

    const validButtons = buttons.filter(
      (b) => b.title.trim() && b.url.trim()
    );
    const targets = selectedKeys.map((key) => {
      const [pageId, recipientId] = key.split("::");
      const conv = allConversations.find(
        (c) => c.pageId === pageId && c.participantId === recipientId
      );
      return {
        pageId,
        pageName: conv?.pageName || `Page ${pageId}`,
        recipientId,
        recipientName: conv?.participantName || `User ${recipientId.slice(-6)}`,
      };
    });

    setRunning(true);
    onRunningChange?.(true);
    setError(null);
    setWaitingNote(null);
    setLiveLogs([]);
    setProgress({
      total: targets.length,
      sent: 0,
      failed: 0,
    });

    const controller = new AbortController();
    abortRef.current = controller;

    let campaignId: string | null = null;

    try {
      const startRes = await fetch("/api/campaigns/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          action: "start",
          pageId: selectedPageId,
          totalRecipients: targets.length,
          delaySeconds,
          messageTemplate: messageTemplate.trim(),
        }),
      });

      const startData = (await startRes.json().catch(() => ({}))) as {
        campaignId?: string;
        error?: string;
      };
      if (!startRes.ok || !startData.campaignId) {
        throw new Error(startData.error || "Failed to start campaign");
      }
      campaignId = startData.campaignId;

      for (let i = 0; i < targets.length; i++) {
        if (controller.signal.aborted) break;

        const target = targets[i];
        if (i > 0 && delaySeconds > 0) {
          setWaitingNote(
            `Waiting ${delaySeconds}s before sending to ${target.recipientName}...`
          );
          await sleep(delaySeconds * 1000, controller.signal);
          setWaitingNote(null);
        }

        try {
          const sendRes = await fetch("/api/campaigns/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              action: "send",
              campaignId,
              pageId: target.pageId,
              pageName: target.pageName,
              recipientId: target.recipientId,
              recipientName: target.recipientName,
              messageTemplate: messageTemplate.trim(),
              buttons: validButtons,
              media:
                mediaType !== "none" && mediaUrl.trim()
                  ? { type: mediaType, url: mediaUrl.trim() }
                  : undefined,
            }),
          });

          const sendData = (await sendRes.json().catch(() => ({}))) as {
            entry?: CampaignLogEntry;
            error?: string;
          };
          if (sendData.entry) {
            setLiveLogs((prev) => [sendData.entry!, ...prev]);
            setProgress((prev) => ({
              ...prev,
              sent: prev.sent + (sendData.entry!.status === "sent" ? 1 : 0),
              failed:
                prev.failed + (sendData.entry!.status === "failed" ? 1 : 0),
            }));
          } else {
            const fallbackEntry: CampaignLogEntry = {
              id: `log_${Date.now()}_${i}`,
              campaignId,
              pageId: target.pageId,
              pageName: target.pageId,
              recipientId: target.recipientId,
              recipientName: target.recipientName,
              message: messageTemplate.trim(),
              status: "failed",
              error: sendData.error || `HTTP ${sendRes.status}`,
              timestamp: new Date().toISOString(),
            };
            setLiveLogs((prev) => [fallbackEntry, ...prev]);
            setProgress((prev) => ({ ...prev, failed: prev.failed + 1 }));
          }
        } catch (sendErr) {
          if ((sendErr as Error).name === "AbortError") {
            throw sendErr;
          }
          const fallbackEntry: CampaignLogEntry = {
            id: `log_${Date.now()}_${i}`,
            campaignId,
            pageId: target.pageId,
            pageName: target.pageId,
            recipientId: target.recipientId,
            recipientName: target.recipientName,
            message: messageTemplate.trim(),
            status: "failed",
            error:
              sendErr instanceof Error ? sendErr.message : "Network error",
            timestamp: new Date().toISOString(),
          };
          setLiveLogs((prev) => [fallbackEntry, ...prev]);
          setProgress((prev) => ({ ...prev, failed: prev.failed + 1 }));
        }
      }

      onCampaignComplete();
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Campaign failed");
      }
    } finally {
      if (campaignId) {
        await fetch("/api/campaigns/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete", campaignId }),
        }).catch(() => undefined);
      }
      setRunning(false);
      onRunningChange?.(false);
      setWaitingNote(null);
      abortRef.current = null;
      onCampaignComplete();
    }
  }

  function handleStopCampaign() {
    abortRef.current?.abort();
  }

  const completedCount = progress.sent + progress.failed;
  const pct =
    progress.total > 0 ? Math.round((completedCount / progress.total) * 100) : 0;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
      <header className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Message Campaign Sender
        </h2>
      </header>

      <div className="p-5 grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Composer Form */}
        <form
          onSubmit={handleStartCampaign}
          className="xl:col-span-6 space-y-4 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              1. Select Page
            </label>
            <select
              value={selectedPageId}
              onChange={(e) => {
                setSelectedPageId(e.target.value);
                setSelectedKeys([]);
              }}
              disabled={running || pages.length === 0}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              {pages.length === 0 ? (
                <option value="all">No pages connected</option>
              ) : (
                <>
                  <option value="all">
                    All Connected Pages ({allConversations.length} recipients)
                  </option>
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.conversationCount} recipients)
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          {/* Recipients */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                2. Select Recipients ({selectedKeys.length}/
                {pageRecipients.length})
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={selectAllRecipients}
                  disabled={running || pageRecipients.length === 0}
                  className="text-blue-600 hover:underline disabled:opacity-50"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={clearRecipients}
                  disabled={running || selectedKeys.length === 0}
                  className="text-slate-500 hover:underline disabled:opacity-50"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/70">
              {pageRecipients.length === 0 ? (
                <p className="p-4 text-xs text-slate-400 text-center">
                  No recipients found yet.
                </p>
              ) : (
                pageRecipients.map((r) => {
                  const key = makeKey(r);
                  const checked = selectedKeys.includes(key);
                  return (
                    <label
                      key={r.id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={running}
                          onChange={() => toggleRecipient(key)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <Avatar
                          name={r.participantName}
                          src={r.participantAvatar}
                          size="sm"
                        />
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {r.participantName}
                        </span>
                      </div>
                      {selectedPageId === "all" && (
                        <span className="text-[11px] text-blue-600 dark:text-blue-400 truncate shrink-0">
                          {r.pageName}
                        </span>
                      )}
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Message */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              3. Campaign Message
            </label>
            <textarea
              rows={4}
              value={messageTemplate}
              onChange={(e) => setMessageTemplate(e.target.value)}
              disabled={running}
              placeholder="Write your message..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Optional Media (Image or Video URL) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Media Attachment (Optional: Picture or Video)
              </label>
              <div className="flex items-center gap-1">
                {(["none", "image", "video"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={running}
                    onClick={() => setMediaType(t)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                      mediaType === t
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {t === "none" ? "None" : t}
                  </button>
                ))}
              </div>
            </div>

            {mediaType !== "none" && (
              <input
                type="url"
                value={mediaUrl}
                disabled={running}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder={
                  mediaType === "image"
                    ? "Direct image URL (https://.../photo.jpg)"
                    : "Direct MP4 video URL (https://.../video.mp4)"
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}
          </div>

          {/* Optional CTA Buttons */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                CTA Buttons (Optional, max 3)
              </label>
              {buttons.length < 3 && (
                <button
                  type="button"
                  disabled={running}
                  onClick={() =>
                    setButtons((prev) => [...prev, { title: "", url: "" }])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  Add Button
                </button>
              )}
            </div>

            {buttons.map((btn, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <input
                  type="text"
                  maxLength={20}
                  value={btn.title}
                  disabled={running}
                  onChange={(e) =>
                    setButtons((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, title: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Button text (e.g. ☎️ Missed video call)"
                  className="sm:col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <input
                  type="url"
                  value={btn.url}
                  disabled={running}
                  onChange={(e) =>
                    setButtons((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, url: e.target.value } : item
                      )
                    )
                  }
                  placeholder="https://..."
                  className="sm:col-span-6 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
                <button
                  type="button"
                  disabled={running}
                  onClick={() =>
                    setButtons((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="sm:col-span-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center"
                  title="Remove button"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            {/* Live Messenger Preview */}
            {(messageTemplate.trim() ||
              buttons.length > 0 ||
              (mediaType !== "none" && mediaUrl.trim())) && (
              <div className="pt-1">
                <p className="text-[11px] font-medium text-slate-400 mb-1.5">
                  Messenger Preview
                </p>
                <div className="space-y-1.5">
                  {mediaType === "image" && mediaUrl.trim() && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl.trim()}
                      alt="Media preview"
                      className="max-w-xs rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                  )}
                  {mediaType === "video" && mediaUrl.trim() && (
                    <video
                      src={mediaUrl.trim()}
                      controls
                      className="max-w-xs rounded-2xl border border-slate-200 dark:border-slate-700"
                    />
                  )}
                  <div className="inline-block max-w-xs rounded-2xl bg-[#F0F2F5] dark:bg-slate-800 px-3.5 py-3 text-xs text-slate-900 dark:text-slate-100 space-y-2.5 shadow-xs">
                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                      {messageTemplate || "Your message..."}
                    </p>
                    {buttons.some((b) => b.title.trim()) && (
                      <div className="space-y-1.5">
                        {buttons
                          .filter((b) => b.title.trim())
                          .map((b, i) => (
                            <div
                              key={i}
                              className="w-full text-center px-3 py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium text-xs shadow-2xs"
                            >
                              {b.title}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Delay */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              4. Delay Between Sends (seconds)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={60}
                step={1}
                value={delaySeconds}
                disabled={running}
                onChange={(e) =>
                  setDelaySeconds(Math.max(0, Number(e.target.value)))
                }
                className="w-20 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
              />
              <div className="flex items-center gap-1">
                {[0, 2, 5, 10].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={running}
                    onClick={() => setDelaySeconds(sec)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                      delaySeconds === sec
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={
                running ||
                selectedKeys.length === 0 ||
                !messageTemplate.trim()
              }
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {running
                ? `Sending (${completedCount}/${progress.total})...`
                : `Launch Campaign (${selectedKeys.length} recipient${selectedKeys.length === 1 ? "" : "s"})`}
            </button>

            {running && (
              <button
                type="button"
                onClick={handleStopCampaign}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            )}
          </div>
        </form>

        {/* Live Logs & History */}
        <div className="xl:col-span-6 space-y-5">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Delivery Logs
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-medium">
                  Sent: {progress.sent}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-medium">
                  Failed: {progress.failed}
                </span>
              </div>
            </div>

            {progress.total > 0 && (
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {completedCount} of {progress.total} processed ({pct}%)
                  </span>
                  {waitingNote && (
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <Clock className="h-3 w-3 animate-pulse" />
                      {waitingNote}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 border border-slate-200 dark:border-slate-800 rounded-xl">
              {liveLogs.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">
                  Launch a campaign to stream live delivery logs here.
                </p>
              ) : (
                liveLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 text-xs flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {log.status === "sent" ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {log.recipientName}{" "}
                          <span className="text-[11px] font-normal text-blue-600 dark:text-blue-400">
                            · {log.pageName}
                          </span>
                        </p>
                        {log.status === "sent" ? (
                          <p className="text-[11px] text-slate-500">
                            Delivered
                          </p>
                        ) : (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">
                            {log.error}
                          </p>
                        )}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase shrink-0 ${
                        log.status === "sent"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {history.length > 0 && (
            <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Campaigns
              </h3>
              <div className="space-y-2">
                {history.slice(0, 5).map((run) => (
                  <div
                    key={run.id}
                    className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {run.pageName} · {run.totalRecipients} recipients (
                        {run.delaySeconds}s delay)
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {run.messageTemplate}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[11px] font-medium">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {run.sentCount} sent
                      </span>
                      <span className="text-rose-600 dark:text-rose-400">
                        {run.failedCount} failed
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
