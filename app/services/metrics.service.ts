// Pinterest v5 API fetcher
export async function fetchPinterestMetricsByUsername(username: string, shopDomain: string): Promise<NormalizedMetrics> {
  // Find the Pinterest account and token for this shop
  const prisma = (await import("../db.server")).default;
  const shop = await prisma.shop.findUnique({ where: { shopDomain } });
  if (!shop) throw new Error("Shop not found");
  const pinterestAccount = await prisma.socialAccount.findFirst({
    where: { shopId: shop.id, platformId: "pinterest" },
    include: { token: true },
  });
  if (!pinterestAccount || !pinterestAccount.token?.accessToken) {
    throw new Error("Pinterest account or access token not found. Please authenticate first.");
  }
  const accessToken = pinterestAccount.token.accessToken;

  // Fetch user info from Pinterest v5 API
  const res = await fetch("https://api.pinterest.com/v5/user_account", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Pinterest API error: ${res.status} ${errText}`);
  }
  const data = await res.json();
  // Normalize Pinterest data (adjust fields as needed)
  return {
    profileName: data.username || username,
    followers: data.follower_count || 0,
    likes: null,
    views: null,
    posts: data.pin_count || 0,
    avatar: data.profile_image || undefined,
    additionalData: {
      description: data.about || "",
      lastUpdated: new Date().toISOString(),
    },
  };
}
import fetch from "node-fetch";
import TikAPI  from "tikapi";

export interface NormalizedMetrics {
  profileName: string;
  followers: number | null;
  likes: number | null;
  views: number | null;
  posts: number | null;
  avatar?: string;
  additionalData?: {
    description?: string;
    lastUpdated: string;
  };
}

export async function fetchYouTubeMetricsByUsername(username: string): Promise<NormalizedMetrics> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    console.error("YouTube API key not set in environment variables");
    throw new Error("YouTube API key not set");
  }
  console.log("Fetching YouTube metrics for username:", username);

  try {
    const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(
      username
    )}&type=channel&key=${apiKey}`;
    console.log("YouTube search URL:", searchUrl);
    const searchRes = await fetch(searchUrl);
    const searchText = await searchRes.text();
    console.log("YouTube search response:", searchText);
    if (!searchRes.ok) {
      throw new Error(`YouTube search API error: ${searchRes.status} ${searchText}`);
    }
    const searchData = JSON.parse(searchText) as {
      items?: Array<{ id?: { channelId?: string } }>;
    };
    const channelId = searchData.items?.[0]?.id?.channelId;
    if (!channelId) {
      throw new Error("Channel not found for username");
    }
    console.log("Found channel ID:", channelId);

    const statsUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet&id=${channelId}&key=${apiKey}`;
    console.log("YouTube stats URL:", statsUrl);
    const statsRes = await fetch(statsUrl);
    const statsText = await statsRes.text();
    console.log("YouTube stats response:", statsText);
    if (!statsRes.ok) {
      throw new Error(`YouTube channel API error: ${statsRes.status} ${statsText}`);
    }
    const statsData = JSON.parse(statsText) as { items?: Array<any> };
    const channel = statsData.items?.[0];
    if (!channel) {
      throw new Error("Channel data not found");
    }

    return {
      profileName: username,
      followers: parseInt(channel.statistics.subscriberCount) || 0,
      likes: null,
      views: parseInt(channel.statistics.viewCount) || 0,
      posts: parseInt(channel.statistics.videoCount) || 0,
      avatar: channel.snippet.thumbnails?.default?.url,
      additionalData: {
        description: channel.snippet.description,
        lastUpdated: new Date().toISOString(),
      },
    };
  } catch (error) {
    console.error("fetchYouTubeMetricsByUsername error:", error);
    throw error;
  }
}

interface TikAPIResponse {
  userInfo?: {
    stats?: {
      followerCount?: number;
      heartCount?: number;
      videoCount?: number;
    };
    user?: {
      nickname?: string;
      avatarLarger?: string;
      avatarMedium?: string;
      avatarThumb?: string;
      signature?: string;
    };
  };
}

export async function fetchTikTokMetricsByUsername(
  username: string
): Promise<NormalizedMetrics> {
  const apiKey = process.env.TIKAPI_KEY;
  if (!apiKey) throw new Error("TikAPI API key not set");

  const api = TikAPI(apiKey);

  try {
    const raw = await api.public.check({ username });
    console.log("TikAPI raw response for", username, ":", raw);

    const data = raw.json; // <-- unwrap JSON here
    const stats = data.userInfo?.stats || {};
    const user = data.userInfo?.user || {};

    return {
      profileName: username,
      followers: Number(stats.followerCount) || 0,
      likes: Number(stats.heartCount) || 0,
      views: null,
      posts: Number(stats.videoCount) || 0,
      avatar:
        user.avatarLarger || user.avatarMedium || user.avatarThumb || undefined,
      additionalData: {
        description: user.signature || "",
        lastUpdated: new Date().toISOString(),
      },
    };
  } catch (error: any) {
    if (error.response) {
      console.error("API error:", error.response.status);
    } else {
      console.error("Unexpected error:", error.message);
    }
    throw error;
  }
}