import { initializeCronJobs, startCronJobs, getCronJobsStatus } from "./services/cron.service";

// Server initialization function
export function initializeServer(): void {
  console.log("🚀 Initializing Social Media Analytics server...");

  try {
    // Initialize and start cron jobs
    initializeCronJobs();
    startCronJobs();

    // Log status
    const status = getCronJobsStatus();
    console.log("📅 Cron jobs status:", status);

    // Setup graceful shutdown
    process.on("SIGINT", () => {
      console.log("\n🛑 Gracefully shutting down server...");
      const { stopCronJobs } = require("./services/cron.service");
      stopCronJobs();
      process.exit(0);
    });

    process.on("SIGTERM", () => {
      console.log("\n🔚 Server termination requested...");
      const { stopCronJobs } = require("./services/cron.service");
      stopCronJobs();
      process.exit(0);
    });

    console.log("✅ Server initialization completed");
    console.log("🕛 Daily metrics job scheduled for midnight (UTC)");
    console.log("🧹 Weekly cleanup job scheduled for Sundays at 2 AM (UTC)");
    console.log("🔍 Health check job scheduled every hour");

  } catch (error) {
    console.error("💥 Server initialization failed:", error);
  }
}

// Call initialization when this module is imported
if (process.env.NODE_ENV !== "test") {
  // Only initialize in production/development, not during tests
  initializeServer();
}
