import { type ActionFunctionArgs, json, redirect } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { disconnectAccount } from "../services/oauth.service";
import prisma from "../db.server";

export async function action({ request, params }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const accountId = params.accountId;

  if (!accountId) {
    return json({ success: false, error: "Missing account ID" }, { status: 400 });
  }

  try {
    // Verify the account belongs to the current shop
    const account = await prisma.socialAccount.findFirst({
      where: {
        id: accountId,
        shop: { shopDomain: session.shop },
      },
    });

    if (!account) {
      return json({ success: false, error: "Account not found" }, { status: 404 });
    }

    // Disconnect the OAuth account
    const success = await disconnectAccount(accountId);

    if (success) {
      return json({ success: true, message: "Account disconnected successfully" });
    } else {
      return json({ success: false, error: "Failed to disconnect account" }, { status: 500 });
    }
  } catch (error) {
    console.error("Disconnect account error:", error);
    return json({ 
      success: false, 
      error: "An error occurred while disconnecting the account" 
    }, { status: 500 });
  }

  // Fallback redirect if not a fetch request
  return redirect("/app");
}
