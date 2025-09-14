import * as cron from "node-cron";
import { runDailyMetricsJob, recordJobResult, type ScheduledJobResult } from "./scheduled-metrics.service";

// Cron job manager
class CronJobManager {
  private jobs: Map<string, ReturnType<typeof cron.schedule>> = new Map();
  private isInitialized = false;

  // Initialize all scheduled jobs
  public initialize(): void {
    if (this.isInitialized) {
      console.log("⚠️  Cron jobs already initialized");
      return;
    }

    console.log("🚀 Initializing scheduled jobs...");

    // Daily metrics job at midnight (00:00)
    const dailyMetricsJob = cron.schedule(
      "0 0 * * *", // Every day at midnight
      async () => {
        console.log("🕛 Triggered daily metrics job");
        try {
          const result = await runDailyMetricsJob();
          recordJobResult(result);
          
          // Log summary
          console.log(`✅ Daily job completed: ${result.accountsUpdated} updated, ${result.accountsBlocked} blocked`);
          
          // Send summary notification if there were issues
          if (result.errors.length > 0 || result.accountsBlocked > 0) {
            console.log(`⚠️  Job had ${result.errors.length} errors and blocked ${result.accountsBlocked} accounts`);
          }
        } catch (error) {
          console.error("💥 Daily metrics job failed:", error);
        }
      },
      {
        timezone: "UTC", // Use UTC for consistency
      }
    );

    this.jobs.set("daily-metrics", dailyMetricsJob);

    // Weekly cleanup job - runs every Sunday at 2 AM
    const weeklyCleanupJob = cron.schedule(
      "0 2 * * 0", // Every Sunday at 2 AM
      async () => {
        console.log("🧹 Running weekly cleanup job");
        try {
          // Clean up expired notifications
          const { clearExpiredNotifications } = await import("./notifications.service");
          const expiredCount = await clearExpiredNotifications();
          console.log(`🗑️  Cleared ${expiredCount} expired notifications`);

          // Clean up old job history (keep last 30 days)
          // In production, you'd clean up database records here
          console.log("📊 Cleanup completed");
        } catch (error) {
          console.error("💥 Weekly cleanup failed:", error);
        }
      },
      {
        timezone: "UTC",
      }
    );

    this.jobs.set("weekly-cleanup", weeklyCleanupJob);

    // Health check job - runs every hour
    const healthCheckJob = cron.schedule(
      "0 * * * *", // Every hour
      async () => {
        try {
          const { healthCheckScheduledJobs } = await import("./scheduled-metrics.service");
          const health = await healthCheckScheduledJobs();
          
          if (!health.systemHealthy) {
            console.log(`⚠️  System health issues detected: ${health.issues.join(", ")}`);
          }
           
          
          if (health.stats.blockedAccounts > health.stats.apiConnectedAccounts * 0.2) {
            console.log(`🚫 Warning: High account block rate (${health.stats.blockedAccounts}/${health.stats.apiConnectedAccounts})`);
          }
        } catch (error) {
          console.error("💥 Health check failed:", error);
        }
      },
      {
        timezone: "UTC",
      }
    );

    this.jobs.set("health-check", healthCheckJob);

    this.isInitialized = true;
    console.log(`✅ Initialized ${this.jobs.size} scheduled jobs`);
  }

  // Start all jobs
  public startJobs(): void {
    if (!this.isInitialized) {
      this.initialize();
    }

    console.log("▶️  Starting scheduled jobs...");
    
    this.jobs.forEach((job, name) => {
      if (!job.getStatus()) {
        job.start();
        console.log(`✅ Started job: ${name}`);
      } else {
        console.log(`ℹ️  Job already running: ${name}`);
      }
    });

    console.log("🎯 All scheduled jobs are now running");
  }

  // Stop all jobs
  public stopJobs(): void {
    console.log("⏹️  Stopping scheduled jobs...");
    
    this.jobs.forEach((job, name) => {
      if (job.getStatus()) {
        job.stop();
        console.log(`🛑 Stopped job: ${name}`);
      }
    });

    console.log("🔴 All scheduled jobs stopped");
  }

  // Get job status
  public getJobsStatus(): Record<string, boolean> {
    const status: Record<string, boolean> = {};
    this.jobs.forEach((job, name) => {
      const jobStatus = job.getStatus();
      if (typeof jobStatus === "boolean") {
        status[name] = jobStatus;
      } else if (typeof jobStatus === "string") {
        status[name] = jobStatus === "success";
      } else if (jobStatus instanceof Promise) {
        // If getStatus returns a Promise, resolve it synchronously is not possible here
        // Set as false or handle as needed
        status[name] = false;
      } else {
        status[name] = false;
      }
    });
    return status;
  }

  // Start a specific job
  public startJob(jobName: string): boolean {
    const job = this.jobs.get(jobName);
    if (job && !job.getStatus()) {
      job.start();
      console.log(`✅ Started job: ${jobName}`);
      return true;
    }
    return false;
  }

  // Stop a specific job
  public stopJob(jobName: string): boolean {
    const job = this.jobs.get(jobName);
    if (job && job.getStatus()) {
      job.stop();
      console.log(`🛑 Stopped job: ${jobName}`);
      return true;
    }
    return false;
  }

  // Manually trigger a job
  public async triggerJob(jobName: string): Promise<boolean> {
    console.log(`🎯 Manually triggering job: ${jobName}`);
    
    switch (jobName) {
      case "daily-metrics":
        try {
          const result = await runDailyMetricsJob();
          recordJobResult(result);
          console.log(`✅ Manual job completed: ${result.accountsUpdated} updated, ${result.errors.length} errors`);
          return true;
        } catch (error) {
          console.error(`💥 Manual job failed:`, error);
          return false;
        }
      
      case "weekly-cleanup":
        try {
          const { clearExpiredNotifications } = await import("./notifications.service");
          const expiredCount = await clearExpiredNotifications();
          console.log(`🧹 Manual cleanup completed: ${expiredCount} notifications cleared`);
          return true;
        } catch (error) {
          console.error(`💥 Manual cleanup failed:`, error);
          return false;
        }
      
      default:
        console.log(`❌ Unknown job: ${jobName}`);
        return false;
    }
  }

  // Get next scheduled run times
  public getNextRunTimes(): Record<string, string> {
    const nextRuns: Record<string, string> = {};
    
    // Calculate next midnight for daily job
    const now = new Date();
    const nextMidnight = new Date(now);
    nextMidnight.setHours(24, 0, 0, 0);
    nextRuns["daily-metrics"] = nextMidnight.toISOString();

    // Calculate next Sunday 2 AM for weekly cleanup
    const nextSunday = new Date(now);
    nextSunday.setDate(now.getDate() + (7 - now.getDay()) % 7);
    nextSunday.setHours(2, 0, 0, 0);
    if (nextSunday <= now) {
      nextSunday.setDate(nextSunday.getDate() + 7);
    }
    nextRuns["weekly-cleanup"] = nextSunday.toISOString();

    // Next hour for health check
    const nextHour = new Date(now);
    nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0);
    nextRuns["health-check"] = nextHour.toISOString();

    return nextRuns;
  }
}

// Global cron job manager instance
export const cronManager = new CronJobManager();

// Initialize cron jobs (call this in your app startup)
export function initializeCronJobs(): void {
  console.log("🕛 Setting up scheduled metrics jobs...");
  cronManager.initialize();
}

// Start all cron jobs
export function startCronJobs(): void {
  cronManager.startJobs();
}

// Stop all cron jobs
export function stopCronJobs(): void {
  cronManager.stopJobs();
}

// Get cron jobs status
export function getCronJobsStatus(): {
  initialized: boolean;
  jobs: Record<string, boolean>;
  nextRuns: Record<string, string>;
} {
  return {
    initialized: cronManager['isInitialized'],
    jobs: cronManager.getJobsStatus(),
    nextRuns: cronManager.getNextRunTimes(),
  };
}

// Manually trigger a specific job
// export async function triggerCronJob(jobName: string): Promise<boolean> {
//   return await cronManager.triggerJob(jobName);
// }
// export async function triggerCronJob(jobName: string): Promise<boolean> {
//   return await cronManager.triggerJob(jobName);
// }

export async function triggerCronJob(jobName: string): Promise<boolean> {
  const result = await cronManager.triggerJob(jobName);
  // If result is a string, check for "success"
  if (typeof result === "string") {
    return result === "success";
  }  
  // Fallback: treat any truthy value as success
  return !!result;
}
// Job management utilities for development
export const cronUtils = {
  // Force run daily job now (for testing)
  runDailyJobNow: () => cronManager.triggerJob("daily-metrics"),
  
  // Start/stop specific jobs
  startDailyJob: () => cronManager.startJob("daily-metrics"),
  stopDailyJob: () => cronManager.stopJob("daily-metrics"),
  
  // Get job information
  getStatus: () => cronManager.getJobsStatus(),
  getNextRuns: () => cronManager.getNextRunTimes(),
  
  // Development helpers
  startAll: () => cronManager.startJobs(),
  stopAll: () => cronManager.stopJobs(),
};
