// // app/routes/api.social-metrics.ts
// import { json, type ActionFunctionArgs } from "@remix-run/node";
// import { fetchAndUpdateMetrics } from "../services/social-metrics.server";

// export async function action({ request }: ActionFunctionArgs) {
//   const body = await request.json();
//   const { platformId, username, shopDomain } = body;

//   if (!platformId || !username || !shopDomain) {
//     return json({ success: false, error: "Missing platformId, username, or shopDomain" }, { status: 400 });
//   }

//   const result = await fetchAndUpdateMetrics(platformId, username, shopDomain);
//   return json(result);
// }

import { json, type ActionFunctionArgs } from "@remix-run/node";
import { fetchAndUpdateMetrics } from "../services/social-metrics.server";

export async function action({ request }: ActionFunctionArgs) {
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
}