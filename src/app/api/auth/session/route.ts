import { NextResponse } from "next/server";
import { clearSessionCookie, getSession } from "@/lib/auth/session";
import { isFacebookConfigured } from "@/lib/facebook/graph";
import { getStorageMode } from "@/lib/store";

export async function GET() {
  const session = await getSession();
  return NextResponse.json({
    authenticated: Boolean(session),
    user: session
      ? {
          id: session.userId,
          name: session.userName,
          avatar: session.userAvatar,
          isDemo: Boolean(session.isDemo),
        }
      : null,
    facebookConfigured: isFacebookConfigured(),
    storageMode: getStorageMode(),
  });
}

export async function DELETE() {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
