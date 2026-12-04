import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "User Data Deletion — TFL PagePulse",
  description: "Instructions for deleting your Facebook data from TFL PagePulse.",
};

export default function DataDeletionPage() {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 py-12 px-4">
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            User Data Deletion — TFL PagePulse
          </h1>
          <Link
            href="/"
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Back to Dashboard
          </Link>
        </div>

        <p className="text-sm leading-relaxed">
          TFL PagePulse respects your privacy. You can remove your Facebook
          account access and request deletion of all stored Page tokens and
          conversation logs at any time using the steps below:
        </p>

        <ol className="list-decimal list-inside space-y-2 text-sm leading-relaxed">
          <li>
            Click the <strong>Disconnect</strong> button in the TFL PagePulse
            sidebar to clear your active session.
          </li>
          <li>
            Go to your Facebook Account <strong>Settings &amp; Privacy</strong>{" "}
            &rarr; <strong>Settings</strong> &rarr;{" "}
            <strong>Business Integrations</strong> (or{" "}
            <strong>Apps and Websites</strong>).
          </li>
          <li>
            Find <strong>TFL PagePulse</strong> and click{" "}
            <strong>Remove</strong> to revoke all granted permissions.
          </li>
          <li>
            To request immediate erasure of cached Page tokens or message logs
            from our database, message our support team at{" "}
            <a
              href="https://t.me/TFL_admin"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              https://t.me/TFL_admin
            </a>
            .
          </li>
        </ol>
      </div>
    </main>
  );
}
