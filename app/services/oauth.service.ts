import prisma from "../db.server";
import { refreshAccessToken, getUserProfile } from "../oauth.server";

export interface SocialMetrics {
  followers: number;
  likes: number;
  views: number;
  posts: number;
}

// Check if a token is expired or about to expire (within 5 minutes)
export function isTokenExpired(expiresAt: Date | null): boolean {
  if (!expiresAt) return false;
  const fiveMinutesFromNow = new Date(Date.now() + 5 * 60 * 1000);
  return expiresAt <= fiveMinutesFromNow;
}

// Get valid access token for an account (refresh if needed)
export async function getValidAccessToken(accountId: string): Promise<string | null> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: accountId },
    select: {
      platformId: true,
      accessToken: true,
      refreshToken: true,
      expiresAt: true,
    },
  });

  if (!account?.accessToken) {
    return null;
  }

  // If token is not expired, return it
  if (!isTokenExpired(account.expiresAt)) {
    return account.accessToken;
  }

  // Try to refresh the token
  if (account.refreshToken) {
    try {
      const newTokenData = await refreshAccessToken(account.platformId, account.refreshToken);
      
      // Update the account with new tokens
      await prisma.socialAccount.update({
        where: { id: accountId },
        data: {
          accessToken: newTokenData.accessToken,
          refreshToken: newTokenData.refreshToken || account.refreshToken,
          expiresAt: newTokenData.expiresAt,
          updatedAt: new Date(),
        },
      });

      return newTokenData.accessToken;
    } catch (error) {
      console.error(`Failed to refresh token for account ${accountId}:`, error);
      
      // Mark account as needing re-authentication
      await prisma.socialAccount.update({
        where: { id: accountId },
        data: {
          accessToken: null,
          refreshToken: null,
          expiresAt: null,
          input_mode: "manual", // Fall back to manual mode
        },
      });
      
      return null;
    }
  }

  // Token expired and no refresh token available
  return null;
}

// Fetch metrics from Instagram API
export async function fetchInstagramMetrics(accessToken: string): Promise<Partial<SocialMetrics>> {
  try {
    // Get user info
    const userResponse = await fetch(`https://graph.instagram.com/me?fields=account_type,media_count&access_token=${accessToken}`);
    if (!userResponse.ok) throw new Error("Failed to fetch user info");
    const userData = await userResponse.json();

    // Get media for engagement metrics
    const mediaResponse = await fetch(`https://graph.instagram.com/me/media?fields=like_count,comments_count,media_type&access_token=${accessToken}`);
    if (!mediaResponse.ok) throw new Error("Failed to fetch media");
    const mediaData = await mediaResponse.json();

    const totalLikes = mediaData.data?.reduce((sum: number, media: any) => sum + (media.like_count || 0), 0) || 0;
    const totalComments = mediaData.data?.reduce((sum: number, media: any) => sum + (media.comments_count || 0), 0) || 0;

    return {
      posts: userData.media_count || 0,
      likes: totalLikes + totalComments, // Combine likes and comments as engagement
    };
  } catch (error) {
    console.error("Instagram API error:", error);
    return {};
  }
}

// Fetch metrics from YouTube API
export async function fetchYouTubeMetrics(accessToken: string): Promise<Partial<SocialMetrics>> {
  try {
    // Get channel statistics
    const channelResponse = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true&access_token=${accessToken}`
    );
    if (!channelResponse.ok) throw new Error("Failed to fetch channel stats");
    const channelData = await channelResponse.json();

    const stats = channelData.items?.[0]?.statistics;
    if (!stats) return {};

    return {
      followers: parseInt(stats.subscriberCount) || 0,
      views: parseInt(stats.viewCount) || 0,
      posts: parseInt(stats.videoCount) || 0,
    };
  } catch (error) {
    console.error("YouTube API error:", error);
    return {};
  }
}

// Fetch metrics from TikTok API
export async function fetchTikTokMetrics(accessToken: string): Promise<Partial<SocialMetrics>> {
  try {
    // Get user info
    const userResponse = await fetch("https://open.tiktokapis.com/v2/user/info/", {
      headers: {
        "Authorization": `Bearer ${accessToken}`,
      },
    });
    if (!userResponse.ok) throw new Error("Failed to fetch user info");
    const userData = await userResponse.json();

    // Get video list for metrics
    const videosResponse = await fetch("https://open.tiktokapis.com/v2/video/list/", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        max_count: 20,
      }),
    });
    
    if (!videosResponse.ok) throw new Error("Failed to fetch videos");
    const videosData = await videosResponse.json();

    const totalViews = videosData.data?.videos?.reduce((sum: number, video: any) => sum + (video.view_count || 0), 0) || 0;
    const totalLikes = videosData.data?.videos?.reduce((sum: number, video: any) => sum + (video.like_count || 0), 0) || 0;

    return {
      followers: userData.data?.user?.follower_count || 0,
      likes: totalLikes,
      views: totalViews,
      posts: videosData.data?.videos?.length || 0,
    };
  } catch (error) {
    console.error("TikTok API error:", error);
    return {};
  }
}

// Fetch metrics from Facebook API
export async function fetchFacebookMetrics(accessToken: string): Promise<Partial<SocialMetrics>> {
  try {
    // Get page info (assuming Facebook Page, not personal profile)
    const pageResponse = await fetch(`https://graph.facebook.com/me?fields=fan_count,posts.limit(10){likes.summary(true),comments.summary(true)}&access_token=${accessToken}`);
    if (!pageResponse.ok) throw new Error("Failed to fetch page info");
    const pageData = await pageResponse.json();

    const totalLikes = pageData.posts?.data?.reduce((sum: number, post: any) => {
      const postLikes = post.likes?.summary?.total_count || 0;
      const postComments = post.comments?.summary?.total_count || 0;
      return sum + postLikes + postComments;
    }, 0) || 0;

    return {
      followers: pageData.fan_count || 0,
      likes: totalLikes,
      posts: pageData.posts?.data?.length || 0,
    };
  } catch (error) {
    console.error("Facebook API error:", error);
    return {};
  }
}

// Update social account metrics from API
export async function updateAccountMetrics(accountId: string): Promise<boolean> {
  const account = await prisma.socialAccount.findUnique({
    where: { id: accountId },
    select: {
      platformId: true,
      accessToken: true,
      input_mode: true,
    },
  });

  if (!account || account.input_mode !== "api" || !account.accessToken) {
    return false;
  }

  try {
    const accessToken = await getValidAccessToken(accountId);
    if (!accessToken) {
      console.log(`No valid access token for account ${accountId}`);
      return false;
    }

    let metrics: Partial<SocialMetrics> = {};

    // Fetch metrics based on platform
    switch (account.platformId) {
      case "instagram":
        metrics = await fetchInstagramMetrics(accessToken);
        break;
      case "youtube":
        metrics = await fetchYouTubeMetrics(accessToken);
        break;
      case "tiktok":
        metrics = await fetchTikTokMetrics(accessToken);
        break;
      case "facebook":
        metrics = await fetchFacebookMetrics(accessToken);
        break;
      default:
        console.log(`Unsupported platform for metrics: ${account.platformId}`);
        return false;
    }

    // Update account with fetched metrics
    if (Object.keys(metrics).length > 0) {
      await prisma.socialAccount.update({
        where: { id: accountId },
        data: {
          ...metrics,
          updatedAt: new Date(),
        },
      });
      return true;
    }

    return false;
  } catch (error) {
    console.error(`Failed to update metrics for account ${accountId}:`, error);
    return false;
  }
}

// Update all API-connected accounts for a shop
export async function updateAllAccountMetrics(shopId: string): Promise<{
  updated: number;
  failed: number;
}> {
  const accounts = await prisma.socialAccount.findMany({
    where: {
      shopId,
      input_mode: "api",
      isActive: true,
    },
    select: { id: true },
  });

  let updated = 0;
  let failed = 0;

  for (const account of accounts) {
    const success = await updateAccountMetrics(account.id);
    if (success) {
      updated++;
    } else {
      failed++;
    }
  }

  return { updated, failed };
}

// Disconnect an OAuth account (clear tokens)
export async function disconnectAccount(accountId: string): Promise<boolean> {
  try {
    await prisma.socialAccount.update({
      where: { id: accountId },
      data: {
        accessToken: null,
        refreshToken: null,
        expiresAt: null,
        tokenScopes: null,
        input_mode: "manual",
        updatedAt: new Date(),
      },
    });
    return true;
  } catch (error) {
    console.error(`Failed to disconnect account ${accountId}:`, error);
    return false;
  }
}

// Get OAuth connection status for a shop
export async function getOAuthStatus(shopId: string) {
  const accounts = await prisma.socialAccount.findMany({
    where: { shopId },
    select: {
      id: true,
      platformId: true,
      profileName: true,
      accessToken: true,
      expiresAt: true,
      input_mode: true,
      isActive: true,
      platform: {
        select: {
          name: true,
        },
      },
    },
  });

  return accounts.map(account => ({
    id: account.id,
    platform: account.platformId,
    platformName: account.platform.name,
    profileName: account.profileName,
    isConnected: !!account.accessToken,
    isExpired: account.expiresAt ? isTokenExpired(account.expiresAt) : false,
    inputMode: account.input_mode,
    isActive: account.isActive,
  }));
}
