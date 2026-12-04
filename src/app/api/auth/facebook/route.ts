import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { setOAuthStateCookie } from "@/lib/auth/session";
import {
  buildFacebookOAuthUrl,
  getAppBaseUrl,
  isFacebookConfigured,
} from "@/lib/facebook/graph";

export async function GET(req: Request) {
  const baseUrl = getAppBaseUrl(req);

  if (!isFacebookConfigured()) {
    return NextResponse.redirect(
      `${baseUrl}/?error=${encodeURIComponent(
        "FACEBOOK_APP_ID and FACEBOOK_APP_SECRET are not configured in environment variables."
      )}`
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  await setOAuthStateCookie(state);

  const redirectUri = `${baseUrl}/api/auth/facebook/callback`;
  const oauthUrl = buildFacebookOAuthUrl(redirectUri, state);

  return NextResponse.redirect(oauthUrl);
}
