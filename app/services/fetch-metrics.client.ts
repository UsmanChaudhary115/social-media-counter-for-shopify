// // app/services/fetch-metrics.client.ts
// export async function triggerFetchMetrics(platformId: string, username: string, shopDomain: string) {
//   const response = await fetch("/api/social-metrics", {
//     method: "POST",
//     headers: { "Content-Type": "application/json" },
//     body: JSON.stringify({ platformId, username, shopDomain }),
//   });
//   if (!response.ok) {
//     throw new Error("Failed to fetch metrics");
//   }
//   return response.json();
// }

export async function triggerFetchMetrics(platformId: string, username: string, shopDomain: string) {
  console.log("triggerFetchMetrics called:", { platformId, username, shopDomain });
  try {
    const response = await fetch("/api/social-metrics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platformId, username, shopDomain }),
    });
    console.log("Fetch response status:", response.status, response.statusText);
    if (!response.ok) {
      const errorText = await response.text();
      console.error("Fetch failed:", errorText);
      throw new Error(`Failed to fetch metrics: ${errorText}`);
    }
    const data = await response.json();
    console.log("Fetch response data:", data);
    return data;
  } catch (error) {
    console.error("triggerFetchMetrics error:", error);
    throw error;
  }
}