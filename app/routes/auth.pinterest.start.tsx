import { LoaderFunctionArgs, redirect } from "@remix-run/node";

export async function loader({ request }: LoaderFunctionArgs) {
  const clientId = process.env.PINTEREST_CLIENT_ID;
  const redirectUri = "https://admin.shopify.com/store/basecapstuidostest/apps/social-media-counter-4/auth/pinterest/callback";
  const scope = "pins:read boards:read user_accounts:read";
  const state = Math.random().toString(36).substring(2, 15); // For CSRF protection, store in session if needed

  const authUrl = `https://www.pinterest.com/oauth/?response_type=code&client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${state}`;

  return redirect(authUrl);
}

export default function PinterestStart() {
  return null;
}
