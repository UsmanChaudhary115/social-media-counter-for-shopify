import prisma from "../db.server";
import { getUpgradeRecommendation, BillingPlan } from "./plan-limits.service";

// Notification types
export enum NotificationType {
  PLAN_LIMIT_REACHED = "plan_limit_reached",
  ACCOUNT_BLOCKED = "account_blocked",
  METRICS_LIMIT_REACHED = "metrics_limit_reached",
  UPGRADE_RECOMMENDATION = "upgrade_recommendation",
}

// Notification data structure
export interface Notification {
  id: string;
  shopId: string;
  type: NotificationType;
  title: string;
  message: string;
  actionUrl?: string;
  actionText?: string;
  metadata?: Record<string, any>;
  isRead: boolean;
  createdAt: Date;
  expiresAt?: Date;
}

// In-memory notification store (for development - in production you'd use Redis or database)
const notificationStore = new Map<string, Notification[]>();

// Generate unique notification ID
function generateNotificationId(): string {
  return `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Send plan limit notification
export async function sendPlanLimitNotification(
  shopId: string,
  reason: string,
  blockedAccounts: number = 0
): Promise<void> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { shopDomain: true, billingPlan: true },
  });

  if (!shop) return;

  const currentPlan = (shop.billingPlan as BillingPlan) || "None";
  const upgrade = getUpgradeRecommendation(shopId, currentPlan);

  const notification: Notification = {
    id: generateNotificationId(),
    shopId,
    type: NotificationType.PLAN_LIMIT_REACHED,
    title: "Plan Limit Reached",
    message: `${reason}${blockedAccounts > 0 ? ` ${blockedAccounts} account(s) have been blocked.` : ''}`,
    actionUrl: "/app/billing",
    actionText: upgrade.recommendedPlan ? `Upgrade to ${upgrade.recommendedPlan}` : "View Plans",
    metadata: {
      currentPlan,
      recommendedPlan: upgrade.recommendedPlan,
      reasons: upgrade.reasons,
      blockedAccounts,
    },
    isRead: false,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // Expires in 7 days
  };

  await storeNotification(notification);
  
  // Log for development
  console.log(`📧 Plan limit notification sent to shop ${shop.shopDomain}: ${reason}`);
}

// Send account blocked notification  
export async function sendAccountBlockedNotification(
  shopId: string,
  platform: string,
  profileName: string,
  reason: string
): Promise<void> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { shopDomain: true, billingPlan: true },
  });

  if (!shop) return;

  const notification: Notification = {
    id: generateNotificationId(),
    shopId,
    type: NotificationType.ACCOUNT_BLOCKED,
    title: "Social Account Blocked",
    message: `Your ${platform} account "${profileName}" has been blocked: ${reason}`,
    actionUrl: "/app/billing",
    actionText: "Upgrade Plan",
    metadata: {
      platform,
      profileName,
      reason,
    },
    isRead: false,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  };

  await storeNotification(notification);
  
  console.log(`🚫 Account blocked notification sent to shop ${shop.shopDomain}: ${platform} - ${profileName}`);
}

// Send metrics limit reached notification
export async function sendMetricsLimitNotification(
  shopId: string,
  usedCount: number,
  limitCount: number
): Promise<void> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { shopDomain: true, billingPlan: true },
  });

  if (!shop) return;

  const notification: Notification = {
    id: generateNotificationId(),
    shopId,
    type: NotificationType.METRICS_LIMIT_REACHED,
    title: "Daily Metrics Limit Reached",
    message: `You've reached your daily metrics limit (${usedCount}/${limitCount}). Metrics will refresh tomorrow or upgrade for higher limits.`,
    actionUrl: "/app/billing",
    actionText: "Upgrade for More Metrics",
    metadata: {
      usedCount,
      limitCount,
      resetsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    },
    isRead: false,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // Expires in 24 hours
  };

  await storeNotification(notification);
  
  console.log(`📊 Metrics limit notification sent to shop ${shop.shopDomain}: ${usedCount}/${limitCount}`);
}

// Send upgrade recommendation notification
export async function sendUpgradeRecommendationNotification(
  shopId: string,
  currentPlan: BillingPlan,
  triggerReason: string
): Promise<void> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { shopDomain: true },
  });

  if (!shop) return;

  const upgrade = getUpgradeRecommendation(shopId, currentPlan);
  
  if (!upgrade.shouldUpgrade || !upgrade.recommendedPlan) return;

  const notification: Notification = {
    id: generateNotificationId(),
    shopId,
    type: NotificationType.UPGRADE_RECOMMENDATION,
    title: "Consider Upgrading Your Plan",
    message: `${triggerReason} Upgrade to ${upgrade.recommendedPlan} to unlock more features.`,
    actionUrl: "/app/billing",
    actionText: `Upgrade to ${upgrade.recommendedPlan}`,
    metadata: {
      currentPlan,
      recommendedPlan: upgrade.recommendedPlan,
      reasons: upgrade.reasons,
      triggerReason,
    },
    isRead: false,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // Expires in 14 days
  };

  await storeNotification(notification);
  
  console.log(`💡 Upgrade recommendation sent to shop ${shop.shopDomain}: ${currentPlan} → ${upgrade.recommendedPlan}`);
}

// Store notification (in development - in production use proper storage)
async function storeNotification(notification: Notification): Promise<void> {
  const shopNotifications = notificationStore.get(notification.shopId) || [];
  shopNotifications.push(notification);
  
  // Keep only last 50 notifications per shop
  if (shopNotifications.length > 50) {
    shopNotifications.splice(0, shopNotifications.length - 50);
  }
  
  notificationStore.set(notification.shopId, shopNotifications);
}

// Get notifications for a shop
export async function getShopNotifications(
  shopId: string,
  includeRead: boolean = false
): Promise<Notification[]> {
  const notifications = notificationStore.get(shopId) || [];
  
  // Filter out expired notifications
  const now = new Date();
  const validNotifications = notifications.filter(n => 
    !n.expiresAt || n.expiresAt > now
  );
  
  // Update store with filtered notifications
  notificationStore.set(shopId, validNotifications);
  
  // Return based on read status
  return includeRead 
    ? validNotifications 
    : validNotifications.filter(n => !n.isRead);
}

// Mark notification as read
export async function markNotificationAsRead(
  shopId: string, 
  notificationId: string
): Promise<boolean> {
  const notifications = notificationStore.get(shopId) || [];
  const notification = notifications.find(n => n.id === notificationId);
  
  if (notification) {
    notification.isRead = true;
    return true;
  }
  
  return false;
}

// Mark all notifications as read for a shop
export async function markAllNotificationsAsRead(shopId: string): Promise<number> {
  const notifications = notificationStore.get(shopId) || [];
  let markedCount = 0;
  
  notifications.forEach(notification => {
    if (!notification.isRead) {
      notification.isRead = true;
      markedCount++;
    }
  });
  
  return markedCount;
}

// Clear expired notifications
export async function clearExpiredNotifications(): Promise<number> {
  let clearedCount = 0;
  const now = new Date();
  
  for (const [shopId, notifications] of notificationStore.entries()) {
    const validNotifications = notifications.filter(n => 
      !n.expiresAt || n.expiresAt > now
    );
    
    const expiredCount = notifications.length - validNotifications.length;
    clearedCount += expiredCount;
    
    if (expiredCount > 0) {
      notificationStore.set(shopId, validNotifications);
    }
  }
  
  return clearedCount;
}

// Get notification statistics
export async function getNotificationStats(shopId: string): Promise<{
  total: number;
  unread: number;
  byType: Record<NotificationType, number>;
}> {
  const notifications = await getShopNotifications(shopId, true);
  
  const stats = {
    total: notifications.length,
    unread: notifications.filter(n => !n.isRead).length,
    byType: {
      [NotificationType.PLAN_LIMIT_REACHED]: 0,
      [NotificationType.ACCOUNT_BLOCKED]: 0,
      [NotificationType.METRICS_LIMIT_REACHED]: 0,
      [NotificationType.UPGRADE_RECOMMENDATION]: 0,
    },
  };
  
  notifications.forEach(notification => {
    stats.byType[notification.type]++;
  });
  
  return stats;
}

// Email notification helpers (for future implementation)
export interface EmailNotificationData {
  to: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}

// Generate email content for plan limit notifications
export function generateUpgradeEmailContent(
  shopDomain: string,
  currentPlan: BillingPlan,
  recommendedPlan: BillingPlan,
  reasons: string[]
): EmailNotificationData {
  const subject = `${shopDomain} - Upgrade to ${recommendedPlan} Plan`;
  
  const htmlBody = `
    <h2>Time to Upgrade Your Social Media Analytics Plan!</h2>
    <p>Hi there,</p>
    <p>Your current <strong>${currentPlan}</strong> plan is limiting your social media analytics capabilities.</p>
    
    <h3>Why upgrade to ${recommendedPlan}?</h3>
    <ul>
      ${reasons.map(reason => `<li>${reason}</li>`).join('')}
    </ul>
    
    <p>
      <a href="https://${shopDomain}/admin/apps/your-app/billing" 
         style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">
        Upgrade to ${recommendedPlan}
      </a>
    </p>
    
    <p>Thanks,<br>Your Social Media Analytics Team</p>
  `;
  
  const textBody = `
Time to Upgrade Your Social Media Analytics Plan!

Hi there,

Your current ${currentPlan} plan is limiting your social media analytics capabilities.

Why upgrade to ${recommendedPlan}?
${reasons.map(reason => `• ${reason}`).join('\n')}

Upgrade now: https://${shopDomain}/admin/apps/your-app/billing

Thanks,
Your Social Media Analytics Team
  `;

  return {
    to: `admin@${shopDomain}`, // This would be replaced with actual admin email
    subject,
    htmlBody,
    textBody,
  };
}

// Send email notification (placeholder for future implementation)
export async function sendEmailNotification(
  emailData: EmailNotificationData
): Promise<boolean> {
  // TODO: Implement with email service (SendGrid, AWS SES, etc.)
  console.log(`📧 Email notification would be sent to: ${emailData.to}`);
  console.log(`📧 Subject: ${emailData.subject}`);
  console.log(`📧 Content: ${emailData.textBody.substring(0, 100)}...`);
  
  return true; // Simulate success
}
