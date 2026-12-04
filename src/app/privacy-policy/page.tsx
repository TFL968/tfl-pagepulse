import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — TFL PagePulse",
  description: "Privacy Policy for TFL PagePulse unified Facebook Page inbox and messaging platform.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 py-12 px-4">
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Privacy Policy — TFL PagePulse
          </h1>
          <Link
            href="/"
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Back to Dashboard
          </Link>
        </div>

        <p className="text-sm text-slate-500">
          Effective Date: December 4, 2026
        </p>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Information We Collect
          </h2>
          <p>
            When you connect your Facebook account to TFL PagePulse, we request
            access to your managed Facebook Pages (<code>pages_show_list</code>,{" "}
            <code>pages_read_engagement</code>, <code>pages_messaging</code>,
            and <code>pages_manage_metadata</code>) solely to display your page
            conversations, track unread message counts, receive real-time
            Messenger webhooks, and send replies or broadcasts on your behalf.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. How We Use Information
          </h2>
          <p>
            Page access tokens, conversation metadata, and message logs are
            stored securely and used exclusively to operate your unified inbox
            and authorized messaging workflows. We do not sell, rent, or share
            your Facebook Page data or subscriber information with third
            parties.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Data Retention & Deletion
          </h2>
          <p>
            You may disconnect your Facebook account at any time from the
            dashboard, or request full deletion of your stored Page tokens and
            conversation records by following our{" "}
            <Link
              href="/data-deletion"
              className="text-blue-600 hover:underline"
            >
              User Data Deletion instructions
            </Link>
            .
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Contact
          </h2>
          <p>
            For privacy questions or support, contact our team via{" "}
            <a
              href="https://t.me/TFL_admin"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 hover:underline"
            >
              @TFL_admin
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
