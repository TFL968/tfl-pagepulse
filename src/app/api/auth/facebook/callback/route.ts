import { NextResponse } from "next/server";
import {
  consumeOAuthStateCookie,
  setSessionCookie,
} from "@/lib/auth/session";
import {
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  fetchFacebookUser,
  getAppBaseUrl,
} from "@/lib/facebook/graph";
import { syncUserPagesAndConversations } from "@/lib/facebook/sync";

export async function GET(req: Request) {
  const baseUrl = getAppBaseUrl(req);
  const { searchParams } = new URL(req.url);

  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  if (error) {
    return NextResponse.redirect(
      `${baseUrl}/?error=${encodeURIComponent(errorDescription || error)}`
    );
  }

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const expectedState = await consumeOAuthStateCookie();

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      `${baseUrl}/?error=${encodeURIComponent(
        "Invalid or expired OAuth state. Please try connecting Facebook again."
      )}`
    );
  }

  try {
    const redirectUri = `${baseUrl}/api/auth/facebook/callback`;
    const shortToken = await exchangeCodeForToken(code, redirectUri);
    const longToken = await exchangeForLongLivedToken(shortToken.access_token);
    const user = await fetchFacebookUser(longToken.access_token);

    const expiresInSeconds = longToken.expires_in ?? 60 * 60 * 24 * 60;
    await setSessionCookie({
      userId: user.id,
      userName: user.name,
      userAvatar: user.pictureUrl,
      accessToken: longToken.access_token,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    });

    // Automatically fetch /me/accounts, store tokens, and subscribe pages to webhook
    await syncUserPagesAndConversations(longToken.access_token);

    return NextResponse.redirect(`${baseUrl}/?connected=1`);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Facebook OAuth callback failed";
    return NextResponse.redirect(
      `${baseUrl}/?error=${encodeURIComponent(message)}`
    );
  }
}
