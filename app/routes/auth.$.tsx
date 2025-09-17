import type { LoaderFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const returnTo = url.searchParams.get("returnTo");
  console.log("[/auth loader] URL:", url.toString());
  try {
    const { session } = await authenticate.admin(request);
    console.log("[/auth loader] Shopify session found for shop:", session?.shop);
  } catch (e) {
    console.log("[/auth loader] No valid Shopify session found.");
  }
  if (returnTo) {
    console.log("[/auth loader] Redirecting to returnTo:", returnTo);
    return Response.redirect(returnTo, 302);
  }
  console.log("[/auth loader] Redirecting to /admin/socials");
  return Response.redirect("/admin/socials", 302);
};
