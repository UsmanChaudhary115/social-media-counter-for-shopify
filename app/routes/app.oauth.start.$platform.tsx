import { type LoaderFunctionArgs, redirect } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { buildAuthUrl, generateOAuthState, oauthConfigs } from "../oauth.server";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  
  const platform = params.platform;
  if (!platform || !oauthConfigs[platform]) {
    throw new Response("Invalid platform", { status: 400 });
  }

  // Check if platform is configured
  const config = oauthConfigs[platform];
  if (!config.clientId || !config.clientSecret) {
    throw new Response(`${platform} OAuth is not configured. Please set the required environment variables.`, { 
      status: 500 
    });
  }

  try {
    // Generate secure state parameter
    const state = generateOAuthState();
    
    // Store state in session for verification
    const url = new URL(request.url);
    const sessionData = {
      state,
      platform,
      shopDomain: session.shop,
      redirectAfter: url.searchParams.get("redirect") || "/app"
    };
    
    // Create a session cookie to store OAuth state
    const sessionCookie = btoa(JSON.stringify(sessionData));
    
    // Build OAuth authorization URL
    const authUrl = buildAuthUrl(platform, state);
    
    // Redirect to platform OAuth with state cookie
    return redirect(authUrl, {
      headers: {
        "Set-Cookie": `oauth_state=${sessionCookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600` // 10 minutes
      }
    });
  } catch (error) {
    console.error(`OAuth start error for ${platform}:`, error);
    throw new Response(`Failed to initiate ${platform} OAuth`, { status: 500 });
  }
}
