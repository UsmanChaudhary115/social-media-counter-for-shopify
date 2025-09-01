import prisma from "../db.server";
import { updateAccountMetricsFromAPI, updateAllShopMetricsFromAPI } from "./metrics.service";
import { 
  canFetchMetrics, 
  shouldBlockAccount, 
  recordMetricsUsage,
  getShopPlan,
  PlanType 
} from "./plan-limits.service";
import {
  sendPlanLimitNotification,
  sendAccountBlockedNotification,
  sendMetricsLimitNotification,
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

    // Get all shops with API-connected accounts
    const shopsWithApiAccounts = await prisma.shop.findMany({
      where: {
        socialLinks: {
          some: {
            input_mode: "api",
            isActive: true,
            accessToken: { not: null },
          },
        },
      },
      select: {
        id: true,
        shopDomain: true,
        plan: true,
        socialLinks: {
          where: {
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
        },
      },
    });

    result.totalShops = shopsWithApiAccounts.length;
    console.log(`🏪 Found ${result.totalShops} shops with API-connected accounts`);

    for (const shop of shopsWithApiAccounts) {
      console.log(`\n🔄 Processing shop: ${shop.shopDomain} (${shop.socialLinks.length} accounts)`);
      result.totalAccounts += shop.socialLinks.length;

      try {
        // Check if shop can fetch metrics today
        const metricsCheck = await canFetchMetrics(shop.id);
        
        if (!metricsCheck.allowed) {
          console.log(`⏭️  Skipping shop ${shop.shopDomain}: ${metricsCheck.reason}`);
          
          // Send notification if it's a metrics limit issue
          if (metricsCheck.reason?.includes("Daily metrics limit reached")) {
            await sendMetricsLimitNotification(
              shop.id,
              metricsCheck.usedToday || 0,
              metricsCheck.dailyLimit || 0
            );
            result.notifications.metricsLimitReached++;
          }
          
          continue;
        }

        const shopResult = await processShopAccounts(shop.id, shop.socialLinks);
        
        result.accountsUpdated += shopResult.updated;
        result.accountsBlocked += shopResult.blocked;
        result.errors.push(...shopResult.errors);
        result.notifications.accountBlocked += shopResult.notifications.accountBlocked;
        result.notifications.planLimitAlerts += shopResult.notifications.planLimitAlerts;
        
        result.shopsProcessed++;
        
      } catch (error) {
        console.error(`❌ Error processing shop ${shop.shopDomain}:`, error);
        result.errors.push({
          shopId: shop.id,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    result.endTime = new Date();
    const duration = result.endTime.getTime() - result.startTime.getTime();
    
    console.log(`\n✅ Daily metrics job ${jobId} completed in ${duration}ms`);
    console.log(`📊 Summary: ${result.accountsUpdated} updated, ${result.accountsBlocked} blocked, ${result.errors.length} errors`);
    console.log(`📧 Notifications: ${result.notifications.planLimitAlerts + result.notifications.accountBlocked + result.notifications.metricsLimitReached} sent`);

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

// Process accounts for a specific shop
async function processShopAccounts(
  shopId: string,
  accounts: Array<{
    id: string;
    platformId: string;
    profileName: string;
    blocked_by_plan: boolean;
  }>
): Promise<{
  updated: number;
  blocked: number;
  errors: Array<{ shopId: string; accountId: string; error: string }>;
  notifications: {
    accountBlocked: number;
    planLimitAlerts: number;
  };
}> {
  const shopResult: {
    updated: number;
    blocked: number;
    errors: Array<{ shopId: string; accountId: string; error: string }>;
    notifications: {
      accountBlocked: number;
      planLimitAlerts: number;
    };
  } = {
    updated: 0,
    blocked: 0,
    errors: [],
    notifications: {
      accountBlocked: 0,
      planLimitAlerts: 0,
    },
  };

  const successfulAccountIds: string[] = [];

  for (const account of accounts) {
    try {
      // Check if account should be blocked by plan limits
      const blockCheck = await shouldBlockAccount(shopId, account.platformId);
      
      if (blockCheck.blocked) {
        // Mark account as blocked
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
          shopResult.notifications.accountBlocked++;
        }

        shopResult.blocked++;
        console.log(`🚫 Blocked ${account.platformId} account: ${account.profileName} - ${blockCheck.reason}`);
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
        console.log(`Unblocked ${account.platformId} account: ${account.profileName}`);
      }

      // Fetch metrics for the account
      const updateResult = await updateAccountMetricsFromAPI(account.id);
      
      if (updateResult.success) {
        successfulAccountIds.push(account.id);
        shopResult.updated++;
        console.log(`📊 Updated ${account.platformId} metrics for: ${account.profileName}`);
      } else {
        shopResult.errors.push({
          shopId,
          accountId: account.id,
          error: updateResult.error || "Unknown error",
        });
        console.log(`❌ Failed to update ${account.platformId} metrics for: ${account.profileName} - ${updateResult.error}`);
      }

    } catch (error) {
      shopResult.errors.push({
        shopId,
        accountId: account.id,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      console.error(`💥 Error processing account ${account.profileName}:`, error);
    }
  }

  // Record metrics usage for successful updates
  if (successfulAccountIds.length > 0) {
    await recordMetricsUsage(shopId, successfulAccountIds);
  }

  return shopResult;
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

// Manually trigger metrics job for a specific shop (for testing)
export async function runMetricsJobForShop(shopId: string): Promise<{
  success: boolean;
  updated: number;
  blocked: number;
  errors: string[];
}> {
  console.log(`🎯 Running manual metrics job for shop: ${shopId}`);

  try {
    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      select: {
        shopDomain: true,
        socialLinks: {
          where: {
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
        },
      },
    });

    if (!shop) {
      return { success: false, updated: 0, blocked: 0, errors: ["Shop not found"] };
    }

    const result = await processShopAccounts(shopId, shop.socialLinks);
    
    // Record usage for successful updates
    if (result.updated > 0) {
      const successfulIds = shop.socialLinks
        .filter(acc => !result.errors.some(err => err.accountId === acc.id))
        .map(acc => acc.id);
      await recordMetricsUsage(shopId, successfulIds);
    }

    return {
      success: true,
      updated: result.updated,
      blocked: result.blocked,
      errors: result.errors.map(err => err.error),
    };

  } catch (error) {
    console.error(`Manual metrics job failed for shop ${shopId}:`, error);
    return {
      success: false,
      updated: 0,
      blocked: 0,
      errors: [error instanceof Error ? error.message : "Unknown error"],
    };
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
      input_mode: "api",
      isActive: true,
      accessToken: { not: null },
      blocked_by_plan: false,
    },
  });

  const eligibleShops = await prisma.shop.count({
    where: {
      socialLinks: {
        some: {
          input_mode: "api",
          isActive: true,
          accessToken: { not: null },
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

  const affectedShops = [...new Set(blockedAccounts.map(acc => acc.shop.shopDomain))];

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
    expiredTokens: number;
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
      input_mode: "api",
      isActive: true,
      accessToken: { not: null },
    },
  });
  const blockedAccounts = await prisma.socialAccount.count({
    where: { blocked_by_plan: true },
  });
  const expiredTokens = await prisma.socialAccount.count({
    where: {
      input_mode: "api",
      expiresAt: { lt: new Date() },
      accessToken: { not: null },
    },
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

  if (expiredTokens > 0) {
    issues.push(`${expiredTokens} accounts have expired tokens`);
    recommendations.push("Implement token refresh mechanism or notify users to reconnect");
  }

  if (expiredTokens / Math.max(apiConnectedAccounts, 1) > 0.1) {
    issues.push("High token expiration rate (>10%)");
    recommendations.push("Review OAuth token refresh implementation");
  }

  return {
    systemHealthy: issues.length === 0,
    issues,
    recommendations,
    stats: {
      totalShops,
      apiConnectedAccounts,
      blockedAccounts,
      expiredTokens,
    },
  };
}
