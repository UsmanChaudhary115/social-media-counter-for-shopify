import prisma from "../db.server";
import { fetchTikTokMetricsByUsername, fetchYouTubeMetricsByUsername, fetchPinterestMetricsByUsername, type NormalizedMetrics } from "./metrics.service";
export async function fetchAndUpdateMetrics(platformId: string, username: string, shopDomain: string): Promise<{ success: boolean; metrics?: NormalizedMetrics; error?: string }> {
  console.log("fetchAndUpdateMetrics called:", { platformId, username, shopDomain });
  try {
    let metrics: NormalizedMetrics;
    if (platformId === "tiktok") {
      metrics = await fetchTikTokMetricsByUsername(username);
    } else if (platformId === "youtube") {
      metrics = await fetchYouTubeMetricsByUsername(username);
    } else if (platformId === "pinterest") {
      metrics = await fetchPinterestMetricsByUsername(username, shopDomain);
    } else {
      console.error("Unsupported platform:", platformId);
      return { success: false, error: `Unsupported platform: ${platformId}` };
    }
    console.log("Fetched metrics:", metrics);

    const shop = await prisma.shop.findUnique({ where: { shopDomain } });
    if (!shop) {
      console.error("Shop not found for domain:", shopDomain);
      return { success: false, error: "Shop not found" };
    }
    console.log("Found shop:", shop);

    const existingAccount = await prisma.socialAccount.findFirst({
      where: {
        shopId: shop.id,
        platformId,
        profileName: username,
      },
    });
    console.log("Existing account:", existingAccount);

    const baseData = {
      profileName: metrics.profileName,
      followers: metrics.followers ?? 0,
      likes: metrics.likes ?? 0,
      views: metrics.views ?? 0,
      posts: metrics.posts ?? 0,
      isActive: true,
    };

    if (existingAccount) {
      console.log("Updating existing account:", baseData);
      await prisma.socialAccount.update({
        where: { id: existingAccount.id },
        data: baseData,
      });
    } else {
      console.log("Creating new account:", baseData);
      await prisma.socialAccount.create({
        data: {
          ...baseData,
          shopId: shop.id,
          platformId,
        },
      });
    }

    return { success: true, metrics };
  } catch (error) {
    console.error("fetchAndUpdateMetrics error:", error);
    return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

  // console.log("fetchAndUpdateMetrics called:", { platformId, username, shopDomain });
  // try {
  //   let metrics: NormalizedMetrics;
  //   if (platformId === "tiktok") {
  //     metrics = await fetchTikTokMetricsByUsername(username);
  //   } else if (platformId === "youtube") {
  //     metrics = await fetchYouTubeMetricsByUsername(username);
  //   } else if (platformId === "pinterest") {
  //     metrics = await fetchPinterestMetricsByUsername(username, shopDomain);
  //   } else {
  //     console.error("Unsupported platform:", platformId);
  //     return { success: false, error: `Unsupported platform: ${platformId}` };
  //   }
  //   console.log("Fetched metrics:", metrics);

  //   const shop = await prisma.shop.findUnique({ where: { shopDomain } });
  //   if (!shop) {
  //     console.error("Shop not found for domain:", shopDomain);
  //     return { success: false, error: "Shop not found" };
  //   }
  //   console.log("Found shop:", shop);

  //   const existingAccount = await prisma.socialAccount.findFirst({
  //     where: {
  //       shopId: shop.id,
  //       platformId,
  //       profileName: username,
  //     },
  //   });
  //   console.log("Existing account:", existingAccount);

  //   const baseData = {
  //     profileName: metrics.profileName,
  //     followers: metrics.followers ?? 0,
  //     likes: metrics.likes ?? 0,
  //     views: metrics.views ?? 0,
  //     posts: metrics.posts ?? 0,
  //     isActive: true,
  //   };

  //   if (existingAccount) {
  //     console.log("Updating existing account:", baseData);
  //     await prisma.socialAccount.update({
  //       where: { id: existingAccount.id },
  //       data: baseData,
  //     });
  //   } else {
  //     console.log("Creating new account:", baseData);
  //     await prisma.socialAccount.create({
  //       data: {
  //         ...baseData,
  //         shopId: shop.id,
  //         platformId,
  //       },
  //     });
  //   }

  //   return { success: true, metrics };
  // } catch (error) {
  //   console.error("fetchAndUpdateMetrics error:", error);
  //   return { success: false, error: error instanceof Error ? error.message : "Unknown error" };
  // }
