// // app/services/metrics.service.ts
// import fetch from "node-fetch";

// export interface NormalizedMetrics {
//   profileName: string;
//   followers: number | null;
//   likes: number | null;
//   views: number | null;
//   posts: number | null;
//   avatar?: string;
//   additionalData?: {
//     description?: string;
//     lastUpdated: string;
//   };
// }

// export async function fetchYouTubeMetricsByUsername(username: string): Promise<NormalizedMetrics> {
//   const apiKey = process.env.YOUTUBE_API_KEY;
//   if (!apiKey) throw new Error("YouTube API key not set");

//   const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(
//     username
//   )}&type=channel&key=${apiKey}`;
//   const searchRes = await fetch(searchUrl);
//   if (!searchRes.ok) throw new Error("YouTube search API error");
//   const searchData = (await searchRes.json()) as {
//     items?: Array<{ id?: { channelId?: string } }>;
//   };
//   const channelId = searchData.items?.[0]?.id?.channelId;
//   if (!channelId) throw new Error("Channel not found for username");

//   const statsUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet&id=${channelId}&key=${apiKey}`;
//   const statsRes = await fetch(statsUrl);
//   if (!statsRes.ok) throw new Error("YouTube channel API error");
//   const statsData = (await statsRes.json()) as { items?: Array<any> };
//   const channel = statsData.items?.[0];
//   if (!channel) throw new Error("Channel data not found");

//   return {
//     profileName: channel.snippet.title,
//     followers: parseInt(channel.statistics.subscriberCount) || 0,
//     likes: null,
//     views: parseInt(channel.statistics.viewCount) || 0,
//     posts: parseInt(channel.statistics.videoCount) || 0,
//     avatar: channel.snippet.thumbnails?.default?.url,
//     additionalData: {
//       description: channel.snippet.description,
//       lastUpdated: new Date().toISOString(),
//     },
//   };
// }

// export async function fetchTikTokMetricsByUsername(username: string): Promise<NormalizedMetrics> {
//   const apiKey = process.env.TIKAPI_KEY;
//   if (!apiKey) throw new Error("TikAPI API key not set");

//   const response = await fetch(`https://api.tikapi.io/public/check?username=${encodeURIComponent(username)}`, {
//     headers: {
//       Authorization: apiKey,
//     },
//   });
//   if (!response.ok) {
//     throw new Error(`TikAPI error: ${response.status} ${response.statusText}`);
//   }
//   const result = await response.json() as any;
//   if (result.status !== "success" || !result.data) {
//     throw new Error("TikAPI returned error or missing data");
//   }
//   return {
//     profileName: result.data.username,
//     followers: result.data.follower_count,
//     likes: result.data.likes_count,
//     views: null,
//     posts: result.data.video_count,
//     avatar: result.data.avatar,
//     additionalData: {
//       lastUpdated: new Date().toISOString(),
//     },
//   };
// }


import fetch from "node-fetch";
import TikAPI  from "tikapi";
import ValidationException from "tikapi";
import ResponseException from "tikapi";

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
      profileName: channel.snippet.title,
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
      profileName: user.nickname || username,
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



// export async function fetchTikTokMetricsByUsername(username: string): Promise<NormalizedMetrics> {
//   const apiKey = process.env.TIKAPI_KEY;
//   if (!apiKey) throw new Error("TikAPI API key not set");

//   // const response = await fetch(`https://api.tikapi.io/public/check?username=${encodeURIComponent(username)}`, {
//   //   headers: {
//   //     Authorization: apiKey,
//   //   },
//   // });
//   const api = TikAPI(apiKey);
//   try {
//   const response = await api.public.check({
//     username: "darimooch"
//   });

//   // Parse response
//   const data = await response.json();

//   // Extract stats safely
//   const stats = data.userInfo?.stats || {};
//   const user = data.userInfo?.user || {};

//   return {
//     profileName: user.nickname || "darimooch",
//     followers: stats.followerCount || 0,
//     likes: stats.heartCount || 0,
//     views: null, // TikTok API does not provide total video views
//     posts: stats.videoCount || 0,
//     avatar: user.avatarLarger || user.avatarMedium || user.avatarThumb || undefined,
//     additionalData: {
//       description: user.signature || "",
//       lastUpdated: new Date().toISOString(),
//     },
//   };

// } catch (error) {
//   if (error.response) {
//     console.error("API error:", error.response.status);
//   } else {
//     console.error("Unexpected error:", error.message);
//   }
// }
// };