import { type LoaderFunctionArgs, redirect } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { 
  exchangeCodeForToken, 
  getUserProfile, 
  verifyOAuthState, 
  oauthConfigs 
} from "../oauth.server";
import prisma from "../db.server";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const platform = params.platform;
  
  if (!platform || !oauthConfigs[platform]) {
    return redirect("/app?error=invalid_platform");
  }

  // Get OAuth state from cookie
  const cookies = request.headers.get("Cookie") || "";
  const oauthStateCookie = cookies
    .split(";")
    .find(c => c.trim().startsWith("oauth_state="))
    ?.split("=")[1];

  if (!oauthStateCookie) {
    return redirect("/app?error=missing_state");
  }

  let sessionData;
  try {
    sessionData = JSON.parse(atob(oauthStateCookie));
  } catch {
    return redirect("/app?error=invalid_state");
  }

  // Check for OAuth errors
  const error = url.searchParams.get("error");
  if (error) {
    console.log(`OAuth error for ${platform}:`, error);
    const errorDescription = url.searchParams.get("error_description") || "Unknown error";
    
    if (error === "access_denied") {
      return redirect(`/app?error=access_denied&platform=${platform}`);
    }
    
    return redirect(`/app?error=oauth_failed&platform=${platform}&details=${encodeURIComponent(errorDescription)}`);
  }

  // Verify state parameter
  const state = url.searchParams.get("state");
  if (!state || !verifyOAuthState(state, sessionData.state)) {
    return redirect("/app?error=invalid_state");
  }

  // Get authorization code
  const code = url.searchParams.get("code");
  if (!code) {
    return redirect("/app?error=missing_code");
  }

  try {
    // Authenticate with Shopify to get session
    const { session } = await authenticate.admin(request);
    
    // Exchange code for tokens
    const tokenData = await exchangeCodeForToken(platform, code);
    
    // Get user profile to verify connection and get username
    const userProfile = await getUserProfile(platform, tokenData.accessToken);
    
    // Find or create the shop
    const shop = await prisma.shop.upsert({
      where: { shopDomain: session.shop },
      update: {},
      create: {
        shopDomain: session.shop,
        scope: session.scope ?? undefined,
        installedAt: new Date(),
        billingPlan: "None",
      },
    });

    // Check if this platform account is already connected
    const existingAccount = await prisma.socialAccount.findFirst({
      where: {
        shopId: shop.id,
        platformId: platform,
      },
    });

    if (existingAccount) {
      // Update existing account with new tokens
      await prisma.socialAccount.update({
        where: { id: existingAccount.id },
        data: {
          accessToken: tokenData.accessToken,
          refreshToken: tokenData.refreshToken,
          expiresAt: tokenData.expiresAt,
          tokenScopes: tokenData.scope,
          profileName: userProfile.username,
          input_mode: "api", // Mark as API-connected
          isActive: true,
          updatedAt: new Date(),
        },
      });
    } else {
      // Create new social account with OAuth tokens
      await prisma.socialAccount.create({
        data: {
          shopId: shop.id,
          platformId: platform,
          profileName: userProfile.username,
          accessToken: tokenData.accessToken,
          refreshToken: tokenData.refreshToken,
          expiresAt: tokenData.expiresAt,
          tokenScopes: tokenData.scope,
          input_mode: "api", // Mark as API-connected
          isActive: true,
          followers: 0,
          likes: 0,
          views: 0,
          posts: 0,
        },
      });
    }

    // Clear OAuth state cookie and redirect to success
    const redirectUrl = sessionData.redirectAfter || "/app";
    return redirect(`${redirectUrl}?success=oauth_connected&platform=${platform}&username=${encodeURIComponent(userProfile.username)}`, {
      headers: {
        "Set-Cookie": "oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" // Clear cookie
      }
    });

  } catch (error) {
    console.error(`OAuth callback error for ${platform}:`, error);
    
    // Clear OAuth state cookie and redirect with error
    return redirect(`/app?error=oauth_callback_failed&platform=${platform}&details=${encodeURIComponent(error.message)}`, {
      headers: {
        "Set-Cookie": "oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" // Clear cookie
      }
    });
  }
}
