import prisma from "../db.server";

type Platform = "instagram" | "facebook" | "tiktok" | "youtube" | "pinterest";

function isPlatform(value: string): value is Platform {
  return (
    value === "instagram" ||
    value === "facebook" ||
    value === "tiktok" ||
    value === "youtube" ||
    value === "pinterest"
  );
}
 

// Plan types and their limits
export enum PlanType {
  FREE = "free",
  BASIC = "basic", 
  PRO = "pro",
  ENTERPRISE = "enterprise"
}

// Plan limits configuration
export const PLAN_LIMITS = {
  [PlanType.FREE]: {
    maxAccounts: 2,
    maxMetricsPerDay: 10,
    allowedPlatforms: ["instagram", "facebook", ],
    features: {
      autoRefresh: false,
      advancedMetrics: false,
      exportData: false,
    }
  },
  [PlanType.BASIC]: {
    maxAccounts: 5,
    maxMetricsPerDay: 50,
    allowedPlatforms: ["instagram", "facebook", "youtube"],
    features: {
      autoRefresh: true,
      advancedMetrics: false,
      exportData: true,
    }
  },
  [PlanType.PRO]: {
    maxAccounts: 15,
    maxMetricsPerDay: 200,
    allowedPlatforms: ["instagram", "facebook", "youtube", "tiktok"],
    features: {
      autoRefresh: true,
      advancedMetrics: true,
      exportData: true,
    }
  },
  [PlanType.ENTERPRISE]: {
    maxAccounts: -1, // Unlimited
    maxMetricsPerDay: -1, // Unlimited
    allowedPlatforms: ["instagram", "facebook", "youtube", "tiktok", "pinterest"],
    features: {
      autoRefresh: true,
      advancedMetrics: true,
      exportData: true,
    }
  }
} as const;

// Get shop's current plan (default to FREE if not set)
export async function getShopPlan(shopId: string): Promise<PlanType> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { plan: true },
  });

  // Default to FREE plan if not set
  return (shop?.plan as PlanType) || PlanType.FREE;
}

// Check if shop can add more accounts
export async function canAddAccount(shopId: string, platform: string): Promise<{
  allowed: boolean;
  reason?: string;
  currentCount?: number;
  maxAllowed?: number;
}> {
  const plan = await getShopPlan(shopId);
  const limits = PLAN_LIMITS[plan];

  
  // Check if platform is allowed
  if (isPlatform(platform)) { 
  await prisma.socialAccount.count({
  where: {
      platform: {
        name: platform, 
      },
    },
  });
  } else { 
    return {
      allowed: false,
      reason: `Platform ${platform} not available in ${plan} plan`,
    };
  }

  // Check account count limit
  if (limits.maxAccounts !== -1) {
    const currentAccountCount = await prisma.socialAccount.count({
      where: {
        shopId,
        isActive: true,
        input_mode: "api",
      },
    });

    if (currentAccountCount >= limits.maxAccounts) {
      return {
        allowed: false,
        reason: `Account limit reached (${currentAccountCount}/${limits.maxAccounts})`,
        currentCount: currentAccountCount,
        maxAllowed: limits.maxAccounts,
      };
    }

    return {
      allowed: true,
      currentCount: currentAccountCount,
      maxAllowed: limits.maxAccounts,
    };
  }

  return { allowed: true };
}

// Check if shop can fetch metrics today
export async function canFetchMetrics(shopId: string): Promise<{
  allowed: boolean;
  reason?: string;
  usedToday?: number;
  dailyLimit?: number;
  resetsAt?: Date;
}> {
  const plan = await getShopPlan(shopId);
  const limits = PLAN_LIMITS[plan];

  // Check if auto-refresh is enabled for this plan
  if (!limits.features.autoRefresh) {
    return {
      allowed: false,
      reason: `Auto-refresh not available in ${plan} plan`,
    };
  }

  // Check daily metrics limit
  if (limits.maxMetricsPerDay !== -1) {
    // Get today's date range
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);

    // Count metrics fetched today (we'll track this in a new table)
    const usedToday = await getMetricsUsageToday(shopId);

    if (usedToday >= limits.maxMetricsPerDay) {
      const resetsAt = new Date(startOfDay);
      resetsAt.setDate(resetsAt.getDate() + 1);

      return {
        allowed: false,
        reason: `Daily metrics limit reached (${usedToday}/${limits.maxMetricsPerDay})`,
        usedToday,
        dailyLimit: limits.maxMetricsPerDay,
        resetsAt,
      };
    }

    return {
      allowed: true,
      usedToday,
      dailyLimit: limits.maxMetricsPerDay,
    };
  }

  return { allowed: true };
}

// Get today's metrics usage for a shop
async function getMetricsUsageToday(shopId: string): Promise<number> {
  const today = new Date();
  const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  // Count successful metrics updates today
  const usage = await prisma.socialAccount.count({
    where: {
      shopId,
      input_mode: "api",
      updatedAt: {
        gte: startOfDay,
        lt: endOfDay,
      },
    },
  });

  return usage;
}

// Record metrics usage (called after successful metrics fetch)
export async function recordMetricsUsage(shopId: string, accountIds: string[]): Promise<void> {
  // Update the updatedAt timestamp for tracking daily usage
  await prisma.socialAccount.updateMany({
    where: {
      id: { in: accountIds },
      shopId,
    },
    data: {
      updatedAt: new Date(),
    },
  });
}

// Get plan limits for a shop
export async function getShopPlanLimits(shopId: string) {
  const plan = await getShopPlan(shopId);
  const limits = PLAN_LIMITS[plan];
  const usage = await getMetricsUsageToday(shopId);

  const currentAccountCount = await prisma.socialAccount.count({
    where: {
      shopId,
      isActive: true,
      input_mode: "api",
    },
  });

  return {
    plan,
    limits,
    usage: {
      accountsUsed: currentAccountCount,
      metricsUsedToday: usage,
    },
    canAddAccounts: limits.maxAccounts === -1 || currentAccountCount < limits.maxAccounts,
    canFetchMetrics: limits.maxMetricsPerDay === -1 || usage < limits.maxMetricsPerDay,
  };
}

// Check if a specific account should be blocked by plan limits
export async function shouldBlockAccount(shopId: string, platform: string): Promise<{
  blocked: boolean;
  reason?: string;
}> {
  const plan = await getShopPlan(shopId);
  const limits = PLAN_LIMITS[plan];

  // Check platform availability
  if (isPlatform(platform)) {
  // Now TypeScript knows platform is "instagram" | "facebook"
  await prisma.socialAccount.count({
  where: {
      platform: {
        name: platform, // platform is "instagram" | "facebook"
      },
    },
  });
  } else {
    // Handle unsupported platform
    return {
      blocked: true,
      reason: `Platform ${platform} not available in ${plan} plan`,
    };
  }

  // Check if metrics fetching is allowed
  const metricsCheck = await canFetchMetrics(shopId);
  if (!metricsCheck.allowed) {
    return {
      blocked: true,
      reason: metricsCheck.reason,
    };
  }

  return { blocked: false };
}

// Get upgrade recommendations based on current usage
export function getUpgradeRecommendation(shopId: string, currentPlan: PlanType): {
  shouldUpgrade: boolean;
  recommendedPlan?: PlanType;
  reasons: string[];
} {
  const currentLimits = PLAN_LIMITS[currentPlan];
  const reasons = [];
  let recommendedPlan: PlanType | undefined;

  switch (currentPlan) {
    case PlanType.FREE:
      reasons.push("Unlock YouTube analytics");
      reasons.push("Enable automatic daily metrics refresh");
      reasons.push("Add up to 5 social accounts");
      recommendedPlan = PlanType.BASIC;
      break;
    
    case PlanType.BASIC:
      reasons.push("Add TikTok analytics");
      reasons.push("Advanced engagement metrics");
      reasons.push("Up to 15 social accounts");
      recommendedPlan = PlanType.PRO;
      break;
    
    case PlanType.PRO:
      reasons.push("Unlimited accounts and metrics");
      reasons.push("Priority support");
      reasons.push("Custom integrations");
      recommendedPlan = PlanType.ENTERPRISE;
      break;
    
    case PlanType.ENTERPRISE:
      // No upgrade needed
      break;
  }

  return {
    shouldUpgrade: reasons.length > 0,
    recommendedPlan,
    reasons,
  };
}
