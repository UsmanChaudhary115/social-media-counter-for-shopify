import prisma from "../db.server";
import { updateAllSocialMetrics } from "./metrics.service";
import { 
  canFetchMetrics,
} from "./plan-limits.service";
import { 
  clearExpiredNotifications
} from "./notifications.service";

// Job execution result
export interface ScheduledJobResult {
  jobId: string;
  startTime: Date;
  endTime: Date;
  totalShops: number;
  shopsProcessed: number;
  totalAccounts: number;
  accountsUpdated: number;
  accountsBlocked: number;
  errors: Array<{
    shopId: string;
    accountId?: string;
    error: string;
  }>;
  notifications: {
    planLimitAlerts: number;
    accountBlocked: number;
    metricsLimitReached: number;
  };
}

// Daily metrics fetching job
export async function runDailyMetricsJob(): Promise<ScheduledJobResult> {
  const jobId = `job_${Date.now()}`;
  const startTime = new Date();
  
  console.log(`🕛 Starting daily metrics job ${jobId} at ${startTime.toISOString()}`);

  const result: ScheduledJobResult = {
    jobId,
    startTime,
    endTime: new Date(), // Will be updated at the end
    totalShops: 0,
    shopsProcessed: 0,
    totalAccounts: 0,
    accountsUpdated: 0,
    accountsBlocked: 0,
    errors: [],
    notifications: {
      planLimitAlerts: 0,
      accountBlocked: 0,
      metricsLimitReached: 0,
    },
  };

  try {
    // Clear expired notifications first
    const expiredCount = await clearExpiredNotifications();
    if (expiredCount > 0) {
      console.log(`🧹 Cleared ${expiredCount} expired notifications`);
    }

    // Get all shops with API-connected TikTok/YouTube accounts
    const shops = await prisma.shop.findMany({
      where: {
        socialLinks: {
          some: { 
            isActive: true,
            platformId: { in: ["tiktok", "youtube"] },
          },
        },
      },
      select: {
        id: true,
        shopDomain: true,
        socialLinks: {
          where: { 
            isActive: true,
            platformId: { in: ["tiktok", "youtube"] },
          },
          select: {
            id: true,
            platformId: true,
            profileName: true,
          },
        },
      },
    });

    result.totalShops = shops.length;
    result.totalAccounts = shops.reduce(
      (sum: number, shop: { socialLinks: { id: string; platformId: string; profileName: string }[] }) => sum + shop.socialLinks.length,
      0
    );

    for (const shop of shops) {
      // Check plan limits for this shop
      const metricsCheck = await canFetchMetrics(shop.id);
      if (!metricsCheck.allowed) {
        result.notifications.metricsLimitReached++;
        result.errors.push({
          shopId: shop.id,
          error: metricsCheck.reason || "Plan limit exceeded",
        });
        continue;
      }

      // Only update metrics for accounts in this shop
      for (const account of shop.socialLinks) {
        try {
          let metrics;
          if (account.platformId === "tiktok") {
            metrics = await import("./metrics.service").then(m => m.fetchTikTokMetricsByUsername(account.profileName));
          } else if (account.platformId === "youtube") {
            metrics = await import("./metrics.service").then(m => m.fetchYouTubeMetricsByUsername(account.profileName));
          } else {
            continue;
          }
          await prisma.socialAccount.update({
            where: { id: account.id },
            data: {
              followers: metrics.followers ?? 0,
              likes: metrics.likes ?? 0,
              views: metrics.views ?? 0,
              posts: metrics.posts ?? 0,
              profileName: metrics.profileName, 
            },
          });
          result.accountsUpdated++;
        } catch (error) {
          result.errors.push({
            shopId: shop.id,
            accountId: account.id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      result.shopsProcessed++;
    }

    result.endTime = new Date();
    const duration = result.endTime.getTime() - result.startTime.getTime();

    console.log(`\n✅ Daily metrics job ${jobId} completed in ${duration}ms`);
    console.log(`📊 Summary: ${result.accountsUpdated} updated, ${result.errors.length} errors`);

    return result;
  } catch (error) {
    result.endTime = new Date();
    console.error(`💥 Daily metrics job ${jobId} failed:`, error);
    result.errors.push({
      shopId: "system",
      error: error instanceof Error ? error.message : "System error",
    });
    return result;
  }
}

// Get job execution history (stored in memory for development)
const jobHistory = new Map<string, ScheduledJobResult>();

export function getJobHistory(): ScheduledJobResult[] {
  return Array.from(jobHistory.values())
    .sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
    .slice(0, 10); // Keep last 10 jobs
}

export function getJobById(jobId: string): ScheduledJobResult | undefined {
  return jobHistory.get(jobId);
}

export function recordJobResult(result: ScheduledJobResult): void {
  jobHistory.set(result.jobId, result);
  
  // Keep only last 100 job results in memory
  if (jobHistory.size > 100) {
    const oldestKeys = Array.from(jobHistory.keys()).slice(0, jobHistory.size - 100);
    oldestKeys.forEach(key => jobHistory.delete(key));
  }
}

// Get current job status and statistics
export async function getJobStatistics(): Promise<{
  lastRun?: Date;
  nextRun?: Date;
  totalJobsRun: number;
  avgAccountsPerJob: number;
  avgSuccessRate: number;
  recentErrors: string[];
}> {
  const history = getJobHistory();
  
  if (history.length === 0) {
    return {
      totalJobsRun: 0,
      avgAccountsPerJob: 0,
      avgSuccessRate: 0,
      recentErrors: [],
    };
  }

  const lastJob = history[0];
  const totalAccounts = history.reduce((sum, job) => sum + job.totalAccounts, 0);
  const totalUpdated = history.reduce((sum, job) => sum + job.accountsUpdated, 0);
  const recentErrors = history
    .slice(0, 3)
    .flatMap(job => job.errors.map(err => err.error))
    .slice(0, 5);

  // Calculate next run (midnight today or tomorrow)
  const now = new Date();
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 0); // Next midnight

  return {
    lastRun: lastJob.startTime,
    nextRun: nextMidnight,
    totalJobsRun: history.length,
    avgAccountsPerJob: Math.round(totalAccounts / history.length),
    avgSuccessRate: totalAccounts > 0 ? Math.round((totalUpdated / totalAccounts) * 100) : 0,
    recentErrors,
  };
}

// Check if job should run (development helper)
export function shouldRunJobNow(): boolean {
  const now = new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();
  
  // Run at midnight (00:00)
  return hour === 0 && minute === 0;
}

// Estimate job completion time based on account count
export async function estimateJobDuration(): Promise<{
  estimatedMinutes: number;
  totalAccounts: number;
  eligibleShops: number;
}> {
  const apiAccounts = await prisma.socialAccount.count({
    where: { 
      isActive: true, 
      blocked_by_plan: false,
    },
  });

  const eligibleShops = await prisma.shop.count({
    where: {
      socialLinks: {
        some: { 
          isActive: true,
    // accessToken is NOT required for TikTok/YouTube public fetch
          blocked_by_plan: false,
        },
      },
    },
  });

  // Estimate ~2-3 seconds per account (API calls + database operations)
  const estimatedSeconds = apiAccounts * 2.5;
  const estimatedMinutes = Math.ceil(estimatedSeconds / 60);

  return {
    estimatedMinutes,
    totalAccounts: apiAccounts,
    eligibleShops,
  };
}

// Cleanup job for development - reset blocked accounts
export async function resetBlockedAccounts(shopId?: string): Promise<{
  resetCount: number;
  affectedShops: string[];
}> {
  const whereClause = shopId 
    ? { shopId, blocked_by_plan: true }
    : { blocked_by_plan: true };

  const blockedAccounts = await prisma.socialAccount.findMany({
    where: whereClause,
    select: {
      id: true,
      shopId: true,
      platformId: true,
      profileName: true,
      shop: {
        select: { shopDomain: true },
      },
    },
  });

  await prisma.socialAccount.updateMany({
    where: whereClause,
    data: {
      blocked_by_plan: false,
      block_reason: null,
      last_block_at: null,
    },
  });

  const affectedShops = [...new Set(blockedAccounts.map((acc: { shop: { shopDomain: string } }) => acc.shop.shopDomain))] as string[];

  console.log(`🔓 Reset ${blockedAccounts.length} blocked accounts across ${affectedShops.length} shops`);

  return {
    resetCount: blockedAccounts.length,
    affectedShops,
  };
}

// Health check for the scheduled job system
export async function healthCheckScheduledJobs(): Promise<{
  systemHealthy: boolean;
  issues: string[];
  recommendations: string[];
  stats: {
    totalShops: number;
    apiConnectedAccounts: number;
    blockedAccounts: number; 
  };
}> {
  const issues: string[] = [];
  const recommendations: string[] = [];

  // Check database connectivity
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    issues.push("Database connection failed");
  }

  // Get system statistics
  const totalShops = await prisma.shop.count();
  const apiConnectedAccounts = await prisma.socialAccount.count({
    where: { 
      isActive: true,
  // accessToken is NOT required for TikTok/YouTube public fetch
    },
  });
  const blockedAccounts = await prisma.socialAccount.count({
    where: { blocked_by_plan: true },
  }); 

  // Check for issues
  if (apiConnectedAccounts === 0) {
    issues.push("No API-connected accounts found");
    recommendations.push("Encourage shops to connect their social media accounts");
  }

  if (blockedAccounts > 0) {
    issues.push(`${blockedAccounts} accounts are blocked by plan limits`);
    recommendations.push("Review blocked accounts and notify shops about upgrade options");
  }


  return {
    systemHealthy: issues.length === 0,
    issues,
    recommendations,
    stats: {
      totalShops,
      apiConnectedAccounts,
      blockedAccounts, 
    },
  };
}
