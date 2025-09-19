
import { LoaderFunctionArgs, json, redirect } from "@remix-run/node";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  console.log("[Pinterest Callback] Started");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error) {
    console.error("[Pinterest Callback] Error from Pinterest:", error);
    return new Response(`Pinterest error: ${error}`, { status: 400 });
  }

  if (!code) {
    console.error("[Pinterest Callback] No code found in callback");
    return new Response("No code found", { status: 400 });
  }
  const redirectUrl = process.env.PINTEREST_REDIRECT_URI; 
  // 🔑 Switch redirect URI based on environment
  const redirectUri =
    process.env.NODE_ENV === "production"
      ? `${process.env.SHOPIFY_APP_URL}/auth/pinterest/callback`
      : redirectUrl;

  // Exchange code for access token
  const tokenResponse = await fetch("https://api.pinterest.com/v5/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri!,
      client_id: process.env.PINTEREST_CLIENT_ID!,
      client_secret: process.env.PINTEREST_CLIENT_SECRET!,
    }),
  });

  const tokenData = await tokenResponse.json();

  if (!tokenResponse.ok) {
    console.error("[Pinterest Callback] Token exchange failed:", tokenData);
    return new Response(
      `Failed to get Pinterest access token: ${JSON.stringify(tokenData)}`,
      { status: 400 }
    );
  }

  console.log("[Pinterest Callback] Access token received:", tokenData);

  // ✅ In production, validate Shopify session
  // if (process.env.NODE_ENV === "production") {
  //   try {
  //     const { admin } = await authenticate.admin(request);
  //     const session = await admin.session.getCurrent();

  //     if (!session) {
  //       console.error("[Pinterest Callback] Shopify session not found");
  //       return new Response("Shopify session not found", { status: 401 });
  //     }

  //     console.log("[Pinterest Callback] Shopify session validated:", session);
  //   } catch (err) {
  //     console.error("[Pinterest Callback] Shopify auth error:", err);
  //     return new Response("Shopify authentication failed", { status: 401 });
  //   }
  // }

  // Redirect back to Shopify app after Pinterest auth
  const appBaseUrl = process.env.SHOPIFY_APP_URL!;
  return new Response(
    `<script>window.top.location.href = "${appBaseUrl}/admin/social/automated";</script>`,
    { headers: { "Content-Type": "text/html" } }
  );
};