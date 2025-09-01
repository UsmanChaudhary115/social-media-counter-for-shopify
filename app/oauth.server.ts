import crypto from "crypto";

// OAuth Configuration for different platforms
export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scope: string[];
  authUrl: string;
  tokenUrl: string;
  userInfoUrl?: string;
}

// OAuth platform configurations
export const oauthConfigs: Record<string, OAuthConfig> = {
  instagram: {
    clientId: process.env.INSTAGRAM_CLIENT_ID || "",
    clientSecret: process.env.INSTAGRAM_CLIENT_SECRET || "",
    redirectUri: `${process.env.SHOPIFY_APP_URL}/auth/instagram/callback`,
    scope: ["user_profile", "user_media"],
    authUrl: "https://api.instagram.com/oauth/authorize",
    tokenUrl: "https://api.instagram.com/oauth/access_token",
    userInfoUrl: "https://graph.instagram.com/me"
  },
  youtube: {
    clientId: process.env.YOUTUBE_CLIENT_ID || "",
    clientSecret: process.env.YOUTUBE_CLIENT_SECRET || "",
    redirectUri: `${process.env.SHOPIFY_APP_URL}/auth/youtube/callback`,
    scope: ["https://www.googleapis.com/auth/youtube.readonly"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    userInfoUrl: "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true"
  },
  tiktok: {
    clientId: process.env.TIKTOK_CLIENT_ID || "",
    clientSecret: process.env.TIKTOK_CLIENT_SECRET || "",
    redirectUri: `${process.env.SHOPIFY_APP_URL}/auth/tiktok/callback`,
    scope: ["user.info.basic", "video.list"],
    authUrl: "https://www.tiktok.com/v2/auth/authorize",
    tokenUrl: "https://open.tiktokapis.com/v2/oauth/token",
    userInfoUrl: "https://open.tiktokapis.com/v2/user/info"
  },
  facebook: {
    clientId: process.env.FACEBOOK_CLIENT_ID || "",
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET || "",
    redirectUri: `${process.env.SHOPIFY_APP_URL}/auth/facebook/callback`,
    scope: ["pages_read_engagement", "pages_show_list", "public_profile"],
    authUrl: "https://www.facebook.com/v18.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v18.0/oauth/access_token",
    userInfoUrl: "https://graph.facebook.com/me"
  }
  ,
  pinterest: {
    clientId: process.env.PINTEREST_CLIENT_ID || "",
    clientSecret: process.env.PINTEREST_CLIENT_SECRET || "",
    redirectUri: `${process.env.SHOPIFY_APP_URL}/auth/pinterest/callback`,
    scope: ["pins:read", "boards:read", "user_accounts:read"],
    authUrl: "https://www.pinterest.com/oauth/", // Pinterest OAuth URL
    tokenUrl: "https://api.pinterest.com/v5/oauth/token", // Pinterest token URL
    userInfoUrl: "https://api.pinterest.com/v5/user_account" // Pinterest user info
  }
};

// Generate secure state parameter for OAuth
export function generateOAuthState(): string {
  return crypto.randomBytes(32).toString('hex');
}

// Verify OAuth state parameter
export function verifyOAuthState(providedState: string, expectedState: string): boolean {
  return crypto.timingSafeEqual(
    Buffer.from(providedState, 'hex'),
    Buffer.from(expectedState, 'hex')
  );
}

// Build OAuth authorization URL
export function buildAuthUrl(platform: string, state: string): string {
  const config = oauthConfigs[platform];
  if (!config) {
    throw new Error(`Unsupported platform: ${platform}`);
  }

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: config.scope.join(" "),
    state: state,
  });

  // Platform-specific parameters
  if (platform === "instagram") {
    params.set("response_type", "code");
  } else if (platform === "youtube") {
    params.set("access_type", "offline");
    params.set("prompt", "consent");
  } else if (platform === "tiktok") {
    params.set("client_key", config.clientId);
  }

  return `${config.authUrl}?${params.toString()}`;
}

// Exchange authorization code for access token
export async function exchangeCodeForToken(
  platform: string, 
  code: string
): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scope?: string;
}> {
  const config = oauthConfigs[platform];
  if (!config) {
    throw new Error(`Unsupported platform: ${platform}`);
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code: code,
    redirect_uri: config.redirectUri,
  });

  // Platform-specific token exchange parameters
  if (platform === "instagram") {
    body.set("grant_type", "authorization_code");
  } else if (platform === "youtube") {
    body.set("grant_type", "authorization_code");
  } else if (platform === "tiktok") {
    body.set("grant_type", "authorization_code");
    body.set("client_key", config.clientId);
  } else if (platform === "facebook") {
    body.set("grant_type", "authorization_code");
  }

  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Token exchange failed for ${platform}: ${errorText}`);
  }

  const tokenData = await response.json();

  // Parse platform-specific token response
  let accessToken: string;
  let refreshToken: string | undefined;
  let expiresAt: Date | undefined;
  let scope: string | undefined;

  if (platform === "instagram") {
    accessToken = tokenData.access_token;
    // Instagram Basic Display API doesn't provide refresh tokens
    if (tokenData.expires_in) {
      expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
    }
  } else if (platform === "youtube") {
    accessToken = tokenData.access_token;
    refreshToken = tokenData.refresh_token;
    if (tokenData.expires_in) {
      expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
    }
    scope = tokenData.scope;
  } else if (platform === "tiktok") {
    accessToken = tokenData.access_token;
    refreshToken = tokenData.refresh_token;
    if (tokenData.expires_in) {
      expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
    }
    scope = tokenData.scope;
  } else if (platform === "facebook") {
    accessToken = tokenData.access_token;
    // Facebook may provide long-lived tokens
    if (tokenData.expires_in) {
      expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
    }
  }

  return {
    accessToken: accessToken!,
    refreshToken,
    expiresAt,
    scope,
  };
}

// Refresh access token using refresh token
export async function refreshAccessToken(
  platform: string,
  refreshToken: string
): Promise<{
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
}> {
  const config = oauthConfigs[platform];
  if (!config) {
    throw new Error(`Unsupported platform: ${platform}`);
  }

  // Only some platforms support refresh tokens
  if (!["youtube", "tiktok"].includes(platform)) {
    throw new Error(`Platform ${platform} does not support token refresh`);
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Accept": "application/json",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Token refresh failed for ${platform}: ${errorText}`);
  }

  const tokenData = await response.json();

  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || refreshToken, // Keep existing if not provided
    expiresAt: tokenData.expires_in 
      ? new Date(Date.now() + tokenData.expires_in * 1000)
      : undefined,
  };
}

// Get user profile info from platform API
export async function getUserProfile(platform: string, accessToken: string): Promise<{
  id: string;
  username: string;
  displayName?: string;
}> {
  const config = oauthConfigs[platform];
  if (!config?.userInfoUrl) {
    throw new Error(`User info not supported for platform: ${platform}`);
  }

  const headers: Record<string, string> = {
    "Accept": "application/json",
  };

  // Platform-specific authorization headers
  if (platform === "instagram" || platform === "facebook") {
    headers["Authorization"] = `Bearer ${accessToken}`;
  } else if (platform === "youtube") {
    headers["Authorization"] = `Bearer ${accessToken}`;
  } else if (platform === "tiktok") {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const response = await fetch(config.userInfoUrl, {
    headers,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to get user profile for ${platform}: ${errorText}`);
  }

  const userData = await response.json();

  // Parse platform-specific user data
  if (platform === "instagram") {
    return {
      id: userData.id,
      username: userData.username,
      displayName: userData.account_type,
    };
  } else if (platform === "youtube") {
    const channel = userData.items?.[0];
    return {
      id: channel?.id || "",
      username: channel?.snippet?.title || "",
      displayName: channel?.snippet?.title,
    };
  } else if (platform === "tiktok") {
    return {
      id: userData.data?.user?.open_id || "",
      username: userData.data?.user?.display_name || "",
      displayName: userData.data?.user?.display_name,
    };
  } else if (platform === "facebook") {
    return {
      id: userData.id,
      username: userData.name || userData.id,
      displayName: userData.name,
    };
  }

  throw new Error(`Unsupported platform for user profile: ${platform}`);
}
