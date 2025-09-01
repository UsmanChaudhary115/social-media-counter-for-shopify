import { type ActionFunctionArgs, type LoaderFunctionArgs, json } from "@remix-run/node";
import { useLoaderData, useSubmit } from "@remix-run/react";
import { authenticate } from "../shopify.server";
import {
  triggerCronJob,
  getCronJobsStatus,
  cronUtils,
} from "../services/cron.service";
import {
  getJobHistory,
  getJobStatistics,
  runMetricsJobForShop,
  healthCheckScheduledJobs,
  resetBlockedAccounts,
} from "../services/scheduled-metrics.service";
import { getShopNotifications } from "../services/notifications.service";
import { Card, Page, Layout, Button, Text, Badge, DataTable, Banner } from "@shopify/polaris";
import prisma from "../db.server";

// Loader - get current job status and history
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);

  try {
    // Get shop info
    const shop = await prisma.shop.findUnique({
      where: { shopDomain: session.shop },
      select: { id: true, shopDomain: true, plan: true },
    });

    if (!shop) {
      throw new Response("Shop not found", { status: 404 });
    }

    // Get job status and statistics
    const cronStatus = getCronJobsStatus();
    const jobStats = await getJobStatistics();
    const jobHistory = getJobHistory();
    const healthCheck = await healthCheckScheduledJobs();
    const notifications = await getShopNotifications(shop.id, true);

    return json({
      shop: {
        id: shop.id,
        domain: shop.shopDomain,
        plan: shop.plan || "free",
      },
      cronStatus,
      jobStats,
      jobHistory: jobHistory.slice(0, 5), // Last 5 jobs
      healthCheck,
      notifications: notifications.slice(0, 10), // Last 10 notifications
    });
  } catch (error) {
    console.error("Jobs loader error:", error);
    return json({ error: "Failed to load job data" }, { status: 500 });
  }
}

// Actions for job management
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const action = formData.get("action") as string;

  try {
    const shop = await prisma.shop.findUnique({
      where: { shopDomain: session.shop },
      select: { id: true },
    });

    if (!shop) {
      return json({ success: false, error: "Shop not found" }, { status: 404 });
    }

    switch (action) {
      case "trigger-daily-job":
        const success = await triggerCronJob("daily-metrics");
        return json({
          success,
          message: success ? "Daily metrics job triggered successfully" : "Failed to trigger job",
        });

      case "trigger-cleanup":
        const cleanupSuccess = await triggerCronJob("weekly-cleanup");
        return json({
          success: cleanupSuccess,
          message: cleanupSuccess ? "Cleanup job triggered successfully" : "Failed to trigger cleanup",
        });

      case "run-shop-job":
        const shopResult = await runMetricsJobForShop(shop.id);
        return json({
          success: shopResult.success,
          message: shopResult.success 
            ? `Updated ${shopResult.updated} accounts, blocked ${shopResult.blocked}` 
            : `Job failed: ${shopResult.errors.join(", ")}`,
          data: shopResult,
        });

      case "reset-blocked":
        const resetResult = await resetBlockedAccounts(shop.id);
        return json({
          success: true,
          message: `Reset ${resetResult.resetCount} blocked accounts`,
          data: resetResult,
        });

      case "start-jobs":
        cronUtils.startAll();
        return json({
          success: true,
          message: "All cron jobs started",
        });

      case "stop-jobs":
        cronUtils.stopAll();
        return json({
          success: true,
          message: "All cron jobs stopped",
        });

      default:
        return json({ success: false, error: "Unknown action" }, { status: 400 });
    }
  } catch (error) {
    console.error("Jobs action error:", error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    }, { status: 500 });
  }
}

// React component for job management interface
export default function AdminJobsPage() {
  const data = useLoaderData<typeof loader>();
  const submit = useSubmit();

  const handleAction = (action: string) => {
    submit({ action }, { method: "post" });
  };

  // Format job history for data table
  const jobHistoryRows = data.jobHistory?.map((job) => [
    job.jobId,
    new Date(job.startTime).toLocaleString(),
    `${Math.round((new Date(job.endTime).getTime() - new Date(job.startTime).getTime()) / 1000)}s`,
    job.shopsProcessed.toString(),
    job.accountsUpdated.toString(),
    job.accountsBlocked.toString(),
    job.errors.length.toString(),
  ]) || [];

  return (
    <Page title="Job Management" subtitle="Manage scheduled metrics fetching jobs">
      <Layout>
        <Layout.Section>
          {data.error && (
            <Banner status="critical" title="Error">
              {data.error}
            </Banner>
          )}

          {/* System Health */}
          <Card>
            <div style={{ padding: "16px" }}>
              <Text variant="headingMd" as="h2">System Health</Text>
              <div style={{ marginTop: "12px" }}>
                <Badge status={data.healthCheck?.systemHealthy ? "success" : "critical"}>
                  {data.healthCheck?.systemHealthy ? "Healthy" : "Issues Detected"}
                </Badge>
              </div>
              
              {data.healthCheck?.issues.length > 0 && (
                <div style={{ marginTop: "12px" }}>
                  <Text variant="bodyMd" as="p">Issues:</Text>
                  <ul>
                    {data.healthCheck.issues.map((issue, i) => (
                      <li key={i}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={{ marginTop: "16px", display: "flex", gap: "12px" }}>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Total Shops:</strong> {data.healthCheck?.stats.totalShops}
                  </Text>
                </div>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>API Accounts:</strong> {data.healthCheck?.stats.apiConnectedAccounts}
                  </Text>
                </div>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Blocked:</strong> {data.healthCheck?.stats.blockedAccounts}
                  </Text>
                </div>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Expired Tokens:</strong> {data.healthCheck?.stats.expiredTokens}
                  </Text>
                </div>
              </div>
            </div>
          </Card>
        </Layout.Section>

        <Layout.Section>
          {/* Cron Job Status */}
          <Card>
            <div style={{ padding: "16px" }}>
              <Text variant="headingMd" as="h2">Scheduled Jobs Status</Text>
              
              <div style={{ marginTop: "12px" }}>
                {Object.entries(data.cronStatus?.jobs || {}).map(([jobName, isRunning]) => (
                  <div key={jobName} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <Text variant="bodyMd" as="span">{jobName}</Text>
                    <Badge status={isRunning ? "success" : "critical"}>
                      {isRunning ? "Running" : "Stopped"}
                    </Badge>
                  </div>
                ))}
              </div>

              <div style={{ marginTop: "16px" }}>
                <Text variant="bodyMd" as="p">
                  <strong>Next Daily Job:</strong> {data.cronStatus?.nextRuns?.["daily-metrics"] 
                    ? new Date(data.cronStatus.nextRuns["daily-metrics"]).toLocaleString() 
                    : "Not scheduled"}
                </Text>
              </div>

              <div style={{ marginTop: "16px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
                <Button 
                  variant="primary" 
                  onClick={() => handleAction("trigger-daily-job")}
                >
                  Run Daily Job Now
                </Button>
                <Button onClick={() => handleAction("run-shop-job")}>
                  Run Job for This Shop
                </Button>
                <Button onClick={() => handleAction("trigger-cleanup")}>
                  Run Cleanup
                </Button>
                <Button 
                  variant="plain" 
                  onClick={() => handleAction("reset-blocked")}
                >
                  Reset Blocked Accounts
                </Button>
              </div>
            </div>
          </Card>
        </Layout.Section>

        <Layout.Section>
          {/* Job Statistics */}
          <Card>
            <div style={{ padding: "16px" }}>
              <Text variant="headingMd" as="h2">Job Statistics</Text>
              
              <div style={{ marginTop: "12px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "16px" }}>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Total Jobs Run:</strong> {data.jobStats?.totalJobsRun || 0}
                  </Text>
                </div>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Avg Accounts/Job:</strong> {data.jobStats?.avgAccountsPerJob || 0}
                  </Text>
                </div>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Success Rate:</strong> {data.jobStats?.avgSuccessRate || 0}%
                  </Text>
                </div>
                <div>
                  <Text variant="bodyMd" as="p">
                    <strong>Last Run:</strong> {data.jobStats?.lastRun 
                      ? new Date(data.jobStats.lastRun).toLocaleString() 
                      : "Never"}
                  </Text>
                </div>
              </div>

              {data.jobStats?.recentErrors.length > 0 && (
                <div style={{ marginTop: "16px" }}>
                  <Text variant="bodyMd" as="p"><strong>Recent Errors:</strong></Text>
                  <ul style={{ marginTop: "8px" }}>
                    {data.jobStats.recentErrors.slice(0, 3).map((error, i) => (
                      <li key={i} style={{ color: "#d72c0d" }}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>
        </Layout.Section>

        <Layout.Section>
          {/* Job History */}
          <Card>
            <div style={{ padding: "16px" }}>
              <Text variant="headingMd" as="h2">Recent Job History</Text>
              
              {jobHistoryRows.length > 0 ? (
                <div style={{ marginTop: "16px" }}>
                  <DataTable
                    columnContentTypes={[
                      "text", // Job ID
                      "text", // Start Time
                      "text", // Duration
                      "numeric", // Shops
                      "numeric", // Updated
                      "numeric", // Blocked
                      "numeric", // Errors
                    ]}
                    headings={[
                      "Job ID",
                      "Start Time", 
                      "Duration",
                      "Shops",
                      "Updated",
                      "Blocked",
                      "Errors",
                    ]}
                    rows={jobHistoryRows}
                  />
                </div>
              ) : (
                <div style={{ marginTop: "16px" }}>
                  <Text variant="bodyMd" as="p">No job history available</Text>
                </div>
              )}
            </div>
          </Card>
        </Layout.Section>

        <Layout.Section>
          {/* Notifications */}
          <Card>
            <div style={{ padding: "16px" }}>
              <Text variant="headingMd" as="h2">Recent Notifications</Text>
              
              {data.notifications?.length > 0 ? (
                <div style={{ marginTop: "16px" }}>
                  {data.notifications.map((notification) => (
                    <div 
                      key={notification.id} 
                      style={{ 
                        padding: "12px", 
                        border: "1px solid #e1e5e9", 
                        borderRadius: "4px", 
                        marginBottom: "8px",
                        backgroundColor: notification.isRead ? "#f9fafb" : "#fff",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <div>
                          <Text variant="bodyMd" as="p">
                            <strong>{notification.title}</strong>
                          </Text>
                          <Text variant="bodyMd" as="p" color="subdued">
                            {notification.message}
                          </Text>
                          <Text variant="bodyMd" as="p" color="subdued">
                            {new Date(notification.createdAt).toLocaleString()}
                          </Text>
                        </div>
                        <Badge status={notification.isRead ? "info" : "attention"}>
                          {notification.type}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ marginTop: "16px" }}>
                  <Text variant="bodyMd" as="p">No notifications</Text>
                </div>
              )}
            </div>
          </Card>
        </Layout.Section>

        <Layout.Section>
          {/* Job Controls */}
          <Card>
            <div style={{ padding: "16px" }}>
              <Text variant="headingMd" as="h2">Job Controls</Text>
              <Text variant="bodyMd" as="p" color="subdued">
                Use these controls for testing and debugging the scheduled job system.
              </Text>
              
              <div style={{ marginTop: "16px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
                <Button onClick={() => handleAction("start-jobs")}>
                  Start All Jobs
                </Button>
                <Button onClick={() => handleAction("stop-jobs")}>
                  Stop All Jobs
                </Button>
              </div>

              <div style={{ marginTop: "12px" }}>
                <Text variant="bodyMd" as="p" color="subdued">
                  <strong>Warning:</strong> These controls affect the entire application. 
                  Use carefully in production environments.
                </Text>
              </div>
            </div>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
