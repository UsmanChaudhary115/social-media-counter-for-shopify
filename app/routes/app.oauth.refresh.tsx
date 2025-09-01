import { type ActionFunctionArgs, json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { updateAllShopMetricsFromAPI } from "../services/metrics.service";
import prisma from "../db.server";

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);

  try {
    // Find the shop
    const shop = await prisma.shop.findUnique({
      where: { shopDomain: session.shop },
      select: { id: true },
    });

    if (!shop) {
      return json({ success: false, error: "Shop not found" }, { status: 404 });
    }

    // Update metrics for all API-connected accounts (without plan limits for manual refresh)
    const result = await updateAllShopMetricsFromAPI(shop.id, false);

    return json({
      success: true,
      updated: result.updated,
      failed: result.failed,
      message: `Updated ${result.updated} accounts${result.failed > 0 ? `, ${result.failed} failed` : ""}`,
    });
  } catch (error) {
    console.error("Refresh metrics error:", error);
    return json({
      success: false,
      error: "Failed to refresh metrics",
    }, { status: 500 });
  }
}
