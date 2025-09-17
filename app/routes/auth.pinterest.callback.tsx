
import { LoaderFunctionArgs, json, redirect } from "@remix-run/node";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";


export async function loader({ request }: LoaderFunctionArgs) {

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const shopParam = url.searchParams.get("shop");
  const host = url.searchParams.get("host");
  console.log("[Pinterest Callback] URL:", url.toString());
  console.log("[Pinterest Callback] code:", code, "state:", state, "error:", error, "shop:", shopParam, "host:", host);

  if (error) {
    return json({ success: false, error }, { status: 400 });
  }
  if (!code) {
    return json({ success: false, error: "Missing authorization code." }, { status: 400 });
  }

  // Try to authenticate the shopify admin session to get shop info
  let session;
  try {
    ({ session } = await authenticate.admin(request));
    console.log("[Pinterest Callback] Shopify session found for shop:", session?.shop);
  } catch (e) {
    console.log("[Pinterest Callback] No valid Shopify session found.");
    session = null;
  }

  // If session is missing, redirect to embedded app context to restore session
  if (!session) {
    // Try to get shop and host from query or state
    // If not present, show error
    if (!shopParam || !host) {
      console.log("[Pinterest Callback] Missing shop/host params, cannot restore session.");
      return json({ success: false, error: "Missing Shopify session and shop/host params. Please reopen the app from your Shopify admin." }, { status: 400 });
    }
    // Redirect to the embedded app URL to restore session, then back to this callback
    const redirectUrl = `/auth?shop=${encodeURIComponent(shopParam)}&host=${encodeURIComponent(host)}&returnTo=${encodeURIComponent(url.pathname + url.search)}`;
    console.log("[Pinterest Callback] Redirecting to:", redirectUrl);
    return redirect(redirectUrl);
  }

  const shopDomain = session.shop;

  const clientId = process.env.PINTEREST_CLIENT_ID;
  const clientSecret = process.env.PINTEREST_CLIENT_SECRET;
  const redirectUri = `https://admin.shopify.com/store/basecapstuidostest/apps/social-media-counter-4/auth/pinterest/callback`;

  // Exchange code for access token
  const tokenRes = await fetch("https://api.pinterest.com/v5/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: clientId!,
      client_secret: clientSecret!,
      redirect_uri: redirectUri,
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok) {
    return json({ success: false, error: tokenData.error || "Failed to get access token" }, { status: 400 });
  }

  // Find the shop and Pinterest social account
  const shopRecord = await prisma.shop.findUnique({ where: { shopDomain } });
  if (!shopRecord) {
    return json({ success: false, error: "Shop not found" }, { status: 400 });
  }

  // Find or create the Pinterest social account for this shop
  let pinterestAccount = await prisma.socialAccount.findFirst({
    where: {
      shopId: shopRecord.id,
      platformId: "pinterest",
    },
  });
  if (!pinterestAccount) {
    pinterestAccount = await prisma.socialAccount.create({
      data: {
        shopId: shopRecord.id,
        platformId: "pinterest",
        profileName: "", // You may want to update this later
      },
    });
  }

  // Upsert the token for this account
  await prisma.socialAccountToken.upsert({
    where: { socialAccountId: pinterestAccount.id },
    update: {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? null,
      tokenType: tokenData.token_type ?? null,
      expiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
      scope: tokenData.scope ?? null,
    },
    create: {
      socialAccountId: pinterestAccount.id,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? null,
      tokenType: tokenData.token_type ?? null,
      expiresAt: tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null,
      scope: tokenData.scope ?? null,
    },
  });
  console.log("Redirecting to /admin/social/automated");
  // Redirect or show success
//   return redirect("/admin/social/automated");
    
    return new Response(`
    <script>
        window.top.location.href = "/admin/social/automated";
    </script>
    `, {
    headers: { "Content-Type": "text/html" },
    });
}

export default function PinterestCallback() {
  return null;
}
