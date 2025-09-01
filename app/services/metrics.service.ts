// YouTube metrics fetching using API key and channel username
type YouTubeSearchResponse = {
  items?: Array<{
    id?: {
      channelId?: string;
    };
  }>;
};
export async function fetchYouTubeMetricsByUsername(username: string): Promise<NormalizedMetrics> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error("YouTube API key not set");

  // Step 1: Get Channel ID from username
  const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(username)}&type=channel&key=${apiKey}`;
  const searchRes = await fetch(searchUrl);
  if (!searchRes.ok) throw new Error("YouTube search API error");
  // const searchData = await searchRes.json();
  if (!searchRes.ok) throw new Error("YouTube search API error");
  const searchData = await searchRes.json() as YouTubeSearchResponse;
  const channelId = searchData.items?.[0]?.id?.channelId;
  if (!channelId) throw new Error("Channel not found for username");

  // Step 2: Get channel statistics
  const statsUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet&id=${channelId}&key=${apiKey}`;
  const statsRes = await fetch(statsUrl);
  if (!statsRes.ok) throw new Error("YouTube channel API error");
  const statsData = await statsRes.json() as { items?: Array<any> };
  const channel = statsData.items?.[0];
  if (!channel) throw new Error("Channel data not found");

  return {
    profileName: channel.snippet.title,
    followers: parseInt(channel.statistics.subscriberCount) || 0,
    likes: null, // Not fetched in this flow
    views: parseInt(channel.statistics.viewCount) || 0,
    posts: parseInt(channel.statistics.videoCount) || 0,
    avatar: channel.snippet.thumbnails?.default?.url,
    additionalData: {
      description: channel.snippet.description,
      lastUpdated: new Date().toISOString(),
    },
  };
}
// TikTok metrics fetching using TikAPI
import fetch from "node-fetch";

export async function fetchTikTokMetrics(username: string): Promise<NormalizedMetrics> {
  const apiKey = process.env.TIKAPI_KEY;
  if (!apiKey) throw new Error("TikAPI API key not set");

  const response = await fetch(`https://api.tikapi.io/public/check?username=${encodeURIComponent(username)}`, {
    headers: {
      "Authorization": apiKey
    }
  });
  if (!response.ok) {
    throw new Error(`TikAPI error: ${response.status} ${response.statusText}`);
  }
  const result = await response.json() as any;
  if (result.status !== "success" || !result.data) {
    throw new Error("TikAPI returned error or missing data");
  }
  return {
    profileName: result.data.username,
    followers: result.data.follower_count,
    likes: result.data.likes_count,
    views: null, // TikAPI does not provide total views
    posts: result.data.video_count,
    additionalData: { 
      lastUpdated: new Date().toISOString(),
    },
  };
}
import prisma from "../db.server";
import { getValidAccessToken } from "./oauth.service";
import { canFetchMetrics, shouldBlockAccount, recordMetricsUsage } from "./plan-limits.service";
import { sendAccountBlockedNotification, sendMetricsLimitNotification } from "./notifications.service";

// Normalized metrics structure for all platforms
export interface NormalizedMetrics {
  profileName: string;
  followers: number | null;
  likes: number | null;
  views: number | null;
  posts: number | null;
    avatar?: string;
    additionalData?: {
      subscriberCount?: number; // YouTube specific
      videoCount?: number; // YouTube specific
      totalViewCount?: number; // YouTube total channel views
      engagementRate?: number; // Calculated engagement rate
      lastUpdated: string; // ISO timestamp
    description?: string; // YouTube channel description
    };
}

// Platform-specific error for unavailable data
export class MetricNotAvailableError extends Error {
  constructor(platform: string, metric: string) {
    super(`${metric} not available for ${platform}`);
    this.name = "MetricNotAvailableError";
  }
}

// Instagram metrics fetching
export async function fetchInstagramMetrics(accessToken: string): Promise<NormalizedMetrics> {
  try {
    // Get user basic info
    const userResponse = await fetch(
      `https://graph.instagram.com/me?fields=id,username,account_type,media_count&access_token=${accessToken}`
    );
    
    if (!userResponse.ok) {
      throw new Error(`Instagram API error: ${userResponse.status} ${userResponse.statusText}`);
    }
    
    const userData = await userResponse.json() as any;

    // Get recent media for engagement metrics (last 25 posts)
    const mediaResponse = await fetch(
      `https://graph.instagram.com/me/media?fields=id,media_type,like_count,comments_count,timestamp&limit=25&access_token=${accessToken}`
    );
    
    if (!mediaResponse.ok) {
      throw new Error(`Instagram Media API error: ${mediaResponse.status} ${mediaResponse.statusText}`);
    }
    
    const mediaData = await mediaResponse.json() as any;

    // Calculate engagement metrics
    const media = mediaData.data || [];
    const totalLikes = media.reduce((sum: number, item: any) => sum + (item.like_count || 0), 0);
    const totalComments = media.reduce((sum: number, item: any) => sum + (item.comments_count || 0), 0);
    const totalEngagement = totalLikes + totalComments;

    // Instagram Basic Display API doesn't provide follower count directly
    // For business accounts, you'd need Instagram Business API
    return {
      profileName: userData.username || "",
      followers: null, // Not available in Basic Display API
      likes: totalEngagement, // Combined likes + comments from recent posts
      views: null, // Not available for all media types
      posts: userData.media_count || 0,
      additionalData: {
        engagementRate: media.length > 0 ? totalEngagement / media.length : 0,
        lastUpdated: new Date().toISOString(),
      },
    };
  } catch (error) {
    console.error("Instagram metrics fetch error:", error);
    throw error;
  }
}

 

// Facebook Page metrics fetching
// export async function fetchFacebookMetrics(accessToken: string): Promise<NormalizedMetrics> {
//   try {
//     // Get page info with follower count and basic metrics
//     const pageResponse = await fetch(
//       `https://graph.facebook.com/me?fields=id,name,fan_count,posts.limit(10){id,created_time,likes.summary(true),comments.summary(true),shares}&access_token=${accessToken}`
//     );
    
//     if (!pageResponse.ok) {
//       throw new Error(`Facebook API error: ${pageResponse.status} ${pageResponse.statusText}`);
//     }
    
//     const pageData = await pageResponse.json();

//     // Calculate engagement from recent posts
//     const posts = pageData.posts?.data || [];
//     const totalLikes = posts.reduce((sum: number, post: any) => 
//       sum + (post.likes?.summary?.total_count || 0), 0);
//     const totalComments = posts.reduce((sum: number, post: any) => 
//       sum + (post.comments?.summary?.total_count || 0), 0);
//     const totalShares = posts.reduce((sum: number, post: any) => 
//       sum + (post.shares?.count || 0), 0);

//     // Get page insights for additional metrics (requires pages_read_insights permission)
//     let totalReach = null;
//     try {
//       const insightsResponse = await fetch(
//         `https://graph.facebook.com/me/insights?metric=page_impressions&period=lifetime&access_token=${accessToken}`
//       );
      
//       if (insightsResponse.ok) {
//         const insightsData = await insightsResponse.json();
//         const impressions = insightsData.data?.[0]?.values?.[0]?.value;
//         totalReach = impressions || null;
//       }
//     } catch (insightsError) {
//       console.log("Facebook insights not available (may require additional permissions)");
//     }

//     return {
//       profileName: pageData.name || "",
//       followers: pageData.fan_count || 0,
//       likes: totalLikes + totalComments + totalShares, // Combined engagement
//       views: totalReach, // Page impressions if available
//       posts: posts.length,
//       additionalData: {
//         engagementRate: pageData.fan_count > 0 ? 
//           ((totalLikes + totalComments + totalShares) / pageData.fan_count) * 100 : 0,
//         lastUpdated: new Date().toISOString(),
//       },
//     };
//   } catch (error) {
//     console.error("Facebook metrics fetch error:", error);
//     throw error;
//   }
// }

// Main metrics fetching function for any platform
export async function fetchMetricsForPlatform(
  platform: string, 
  accessToken: string
): Promise<NormalizedMetrics> {
  switch (platform.toLowerCase()) {
    case "instagram":
      return await fetchInstagramMetrics(accessToken);
    case "youtube":
      return await fetchYouTubeMetricsByUsername(accessToken);
    case "tiktok":
      return await fetchTikTokMetrics(accessToken);
    // case "facebook":
    //   return await fetchFacebookMetrics(accessToken);
    default:
      throw new Error(`Metrics fetching not supported for platform: ${platform}`);
  }
}

// Fetch and update metrics for a specific social account
export async function updateAccountMetricsFromAPI(accountId: string): Promise<{
  success: boolean;
  metrics?: NormalizedMetrics;
  error?: string;
}> {
  try {
    // Get account details
    const account = await prisma.socialAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        platformId: true,
        profileName: true,
        input_mode: true,
        accessToken: true,
        expiresAt: true,
      },
    });

    if (!account) {
      return { success: false, error: "Account not found" };
    }

    if (account.input_mode !== "api") {
      return { success: false, error: "Account is not in API mode" };
    }

    // Get valid access token (refresh if needed)
    const validToken = await getValidAccessToken(accountId);
    if (!validToken) {
      return { success: false, error: "No valid access token available" };
    }

    // Fetch metrics from platform API
    const metrics = await fetchMetricsForPlatform(account.platformId, validToken);

    // Update account in database
    const updateData: any = {
      updatedAt: new Date(),
    };

    // Only update fields that are not null
    if (metrics.profileName) updateData.profileName = metrics.profileName;
    if (metrics.followers !== null) updateData.followers = metrics.followers;
    if (metrics.likes !== null) updateData.likes = metrics.likes;
    if (metrics.views !== null) updateData.views = metrics.views;
    if (metrics.posts !== null) updateData.posts = metrics.posts;

    await prisma.socialAccount.update({
      where: { id: accountId },
      data: updateData,
    });

    return { success: true, metrics };
  } catch (error) {
    console.error(`Failed to update metrics for account ${accountId}:`, error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : "Unknown error" 
    };
  }
}

// Fetch and update metrics for all API-connected accounts of a shop (with plan limits)
export async function updateAllShopMetricsFromAPI(shopId: string, checkPlanLimits: boolean = false): Promise<{
  totalAccounts: number;
  updated: number;
  failed: number;
  blocked: number;
  results: Array<{
    accountId: string;
    platform: string;
    success: boolean;
    blocked?: boolean;
    error?: string;
    metrics?: NormalizedMetrics;
  }>;
}> {
  // Check plan limits if requested
  if (checkPlanLimits) {
    const metricsCheck = await canFetchMetrics(shopId);
    if (!metricsCheck.allowed) {
      // Send notification about metrics limit
      if (metricsCheck.reason?.includes("Daily metrics limit reached")) {
        await sendMetricsLimitNotification(
          shopId,
          metricsCheck.usedToday || 0,
          metricsCheck.dailyLimit || 0
        );
      }
      
      return {
        totalAccounts: 0,
        updated: 0,
        failed: 0,
        blocked: 0,
        results: [],
      };
    }
  }

  // Get all API-connected accounts for the shop
  const accounts = await prisma.socialAccount.findMany({
    where: {
      shopId,
      input_mode: "api",
      isActive: true,
      accessToken: { not: null },
    },
    select: {
      id: true,
      platformId: true,
      profileName: true,
      blocked_by_plan: true,
    },
  });

  const results = [];
  let updated = 0;
  let failed = 0;
  let blocked = 0;
  const successfulAccountIds: string[] = [];

  for (const account of accounts) {
    // Check if account should be blocked by plan limits
    if (checkPlanLimits) {
      const blockCheck = await shouldBlockAccount(shopId, account.platformId);
      
      if (blockCheck.blocked) {
        // Mark account as blocked in database
        await prisma.socialAccount.update({
          where: { id: account.id },
          data: {
            blocked_by_plan: true,
            block_reason: blockCheck.reason,
            last_block_at: new Date(),
          },
        });

        // Send notification if not already blocked
        if (!account.blocked_by_plan) {
          await sendAccountBlockedNotification(
            shopId,
            account.platformId,
            account.profileName,
            blockCheck.reason || "Plan limit exceeded"
          );
        }

        results.push({
          accountId: account.id,
          platform: account.platformId,
          success: false,
          blocked: true,
          error: blockCheck.reason,
        });

        blocked++;
        continue;
      }

      // If account was previously blocked but now unblocked, clear the flag
      if (account.blocked_by_plan) {
        await prisma.socialAccount.update({
          where: { id: account.id },
          data: {
            blocked_by_plan: false,
            block_reason: null,
            last_block_at: null,
          },
        });
      }
    }

    const result = await updateAccountMetricsFromAPI(account.id);
    
    results.push({
      accountId: account.id,
      platform: account.platformId,
      success: result.success,
      blocked: false,
      error: result.error,
      metrics: result.metrics,
    });

    if (result.success) {
      updated++;
      successfulAccountIds.push(account.id);
    } else {
      failed++;
    }
  }

  // Record metrics usage for successful updates
  if (checkPlanLimits && successfulAccountIds.length > 0) {
    await recordMetricsUsage(shopId, successfulAccountIds);
  }

  return {
    totalAccounts: accounts.length,
    updated,
    failed,
    blocked,
    results,
  };
}

// Get available metrics for a platform (what can be fetched)
export function getAvailableMetricsForPlatform(platform: string): {
  followers: boolean;
  likes: boolean;
  views: boolean;
  posts: boolean;
  profileName: boolean;
} {
  switch (platform.toLowerCase()) {
    case "instagram":
      return {
        profileName: true,
        followers: false, // Not available in Basic Display API
        likes: true,      // From recent posts
        views: false,     // Limited availability
        posts: true,      // Media count
      };
    case "youtube":
      return {
        profileName: true,
        followers: true,  // Subscriber count
        likes: true,      // From recent videos
        views: true,      // Total channel views
        posts: true,      // Video count
      };
    case "tiktok":
      return {
        profileName: true,
        followers: true,  // Follower count
        likes: true,      // From recent videos
        views: true,      // From recent videos (not total)
        posts: true,      // Recent video count
      };
    case "facebook":
      return {
        profileName: true,
        followers: true,  // Fan count
        likes: true,      // From recent posts
        views: true,      // Page impressions (if permissions allow)
        posts: true,      // Recent post count
      };
    default:
      return {
        profileName: false,
        followers: false,
        likes: false,
        views: false,
        posts: false,
      };
  }
}

// Test metrics fetching for an account (without saving to database)
export async function testMetricsFetch(accountId: string): Promise<{
  success: boolean;
  metrics?: NormalizedMetrics;
  error?: string;
  platformCapabilities?: ReturnType<typeof getAvailableMetricsForPlatform>;
}> {
  try {
    const account = await prisma.socialAccount.findUnique({
      where: { id: accountId },
      select: {
        platformId: true,
        accessToken: true,
        input_mode: true,
        profileName: true,
      },
    });

    if (!account) {
      return { success: false, error: "Account not found" };
    }

    if (account.input_mode !== "api" || !account.accessToken) {
      return { success: false, error: "Account is not connected via API" };
    }

    // Get valid access token
    const validToken = await getValidAccessToken(accountId);
    if (!validToken) {
      return { success: false, error: "No valid access token available" };
    }

    // Fetch metrics (test only, don't save)
    const metrics = await fetchMetricsForPlatform(account.platformId, validToken);
    const capabilities = getAvailableMetricsForPlatform(account.platformId);

    return { 
      success: true, 
      metrics, 
      platformCapabilities: capabilities 
    };
  } catch (error) {
    return { 
      success: false, 
      error: error instanceof Error ? error.message : "Unknown error" 
    };
  }
}

// Helper function to format metrics for display
export function formatMetricsForDisplay(metrics: NormalizedMetrics): {
  profileName: string;
  followers: string;
  likes: string;
  views: string;
  posts: string;
} {
  const formatNumber = (num: number | null): string => {
    if (num === null) return "N/A";
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  return {
    profileName: metrics.profileName || "Unknown",
    followers: formatNumber(metrics.followers),
    likes: formatNumber(metrics.likes),
    views: formatNumber(metrics.views),
    posts: formatNumber(metrics.posts),
  };
}
