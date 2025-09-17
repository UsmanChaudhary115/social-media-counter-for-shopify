import { json, type ActionFunctionArgs } from "@remix-run/node";
import { fetchAndUpdateMetrics } from "../services/social-metrics.server";

export async function action({ request }: ActionFunctionArgs) {
  try {
    console.log("API /api/social-metrics called");
    const body = await request.json();
    console.log("Request body:", body);
    const { platformId, username, shopDomain } = body;

    if (!platformId || !username || !shopDomain) {
      console.error("Missing required fields:", { platformId, username, shopDomain });
      return json({ success: false, error: "Missing platformId, username, or shopDomain" }, { status: 400 });
    }

    const result = await fetchAndUpdateMetrics(platformId, username, shopDomain);
    console.log("fetchAndUpdateMetrics result:", result);
    return json(result);
  } catch (error: any) {
    console.error("/api/social-metrics error:", error);
    return json({ success: false, error: error?.message || "Unknown error" }, { status: 400 });
  }
}