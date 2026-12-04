import { Suspense } from "react";
import { DashboardClient } from "@/components/DashboardClient";

interface HomePageProps {
  searchParams: Promise<{
    error?: string;
    connected?: string;
  }>;
}

async function DashboardWrapper({ searchParams }: HomePageProps) {
  const params = await searchParams;
  return (
    <DashboardClient
      initialError={params.error ?? null}
      initialConnected={params.connected === "1"}
    />
  );
}

export default function HomePage({ searchParams }: HomePageProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
          Loading Unified Inbox...
        </div>
      }
    >
      <DashboardWrapper searchParams={searchParams} />
    </Suspense>
  );
}
