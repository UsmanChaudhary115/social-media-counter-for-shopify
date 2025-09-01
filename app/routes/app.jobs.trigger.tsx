import { type ActionFunctionArgs, json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { triggerCronJob } from "../services/cron.service";
import { runMetricsJobForShop } from "../services/scheduled-metrics.service";
import prisma from "../db.server";

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const jobType = formData.get("jobType") as string;

  try {
    // Find the shop
    const shop = await prisma.shop.findUnique({
      where: { shopDomain: session.shop },
      select: { id: true, shopDomain: true },
    });

    if (!shop) {
      return json({ success: false, error: "Shop not found" }, { status: 404 });
    }

    console.log(`🎯 Manual job trigger requested by ${shop.shopDomain}: ${jobType}`);

    switch (jobType) {
      case "daily-metrics":
        // Trigger the full daily metrics job for all shops
        const dailySuccess = await triggerCronJob("daily-metrics");
        return json({
          success: dailySuccess,
          message: dailySuccess 
            ? "Daily metrics job triggered for all shops" 
            : "Failed to trigger daily job",
          jobType: "daily-metrics",
        });

      case "shop-metrics":
        // Run metrics job for just this shop
        const shopResult = await runMetricsJobForShop(shop.id);
        return json({
          success: shopResult.success,
          message: shopResult.success 
            ? `Updated ${shopResult.updated} accounts, blocked ${shopResult.blocked}` 
            : `Job failed: ${shopResult.errors.join(", ")}`,
          jobType: "shop-metrics",
          data: {
            updated: shopResult.updated,
            blocked: shopResult.blocked,
            errors: shopResult.errors,
          },
        });

      case "cleanup":
        // Trigger cleanup job
        const cleanupSuccess = await triggerCronJob("weekly-cleanup");
        return json({
          success: cleanupSuccess,
          message: cleanupSuccess 
            ? "Cleanup job triggered successfully" 
            : "Failed to trigger cleanup",
          jobType: "cleanup",
        });

      default:
        return json({
          success: false,
          error: `Unknown job type: ${jobType}`,
        }, { status: 400 });
    }

  } catch (error) {
    console.error(`Job trigger error for ${jobType}:`, error);
    return json({
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
      jobType,
    }, { status: 500 });
  }
}
