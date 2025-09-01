import { Banner, Button, Text, InlineStack, Box } from "@shopify/polaris";

export interface UpgradeBannerProps {
  currentPlan: string;
  recommendedPlan: string;
  reason: string;
  blockedAccounts?: number;
  onUpgrade: () => void;
  onDismiss?: () => void;
  features?: string[];
}

// Main upgrade banner component
export function UpgradeBanner({
  currentPlan,
  recommendedPlan,
  reason,
  blockedAccounts = 0,
  onUpgrade,
  onDismiss,
  features = []
}: UpgradeBannerProps) {
  const getBannerTone = () => {
    if (blockedAccounts > 0) return "critical";
    if (reason.includes("limit")) return "warning";
    return "info";
  };

  const getTitle = () => {
    if (blockedAccounts > 0) {
      return `${blockedAccounts} Account${blockedAccounts > 1 ? 's' : ''} Blocked - Upgrade Required`;
    }
    return "Plan Upgrade Recommended";
  };

  return (
    <Banner
      title={getTitle()}
      tone={getBannerTone()}
      onDismiss={onDismiss}
      action={{
        content: `Upgrade to ${recommendedPlan.toUpperCase()}`,
        onAction: onUpgrade,
      }}
    >
      <Box>
        <Text as="p" variant="bodyMd">
          {reason}
        </Text>
        
        {features.length > 0 && (
          <Box paddingBlockStart="200">
            <Text as="p" variant="bodySm" fontWeight="medium">
              {recommendedPlan.toUpperCase()} plan includes:
            </Text>
            <ul style={{ marginTop: "8px", paddingLeft: "16px" }}>
              {features.map((feature, index) => (
                <li key={index}>
                  <Text as="span" variant="bodySm">
                    {feature}
                  </Text>
                </li>
              ))}
            </ul>
          </Box>
        )}
      </Box>
    </Banner>
  );
}

// Compact plan status indicator
export function PlanStatusIndicator({
  currentPlan,
  accountsUsed,
  maxAccounts,
  metricsUsedToday,
  dailyMetricsLimit,
  onUpgrade
}: {
  currentPlan: string;
  accountsUsed: number;
  maxAccounts: number;
  metricsUsedToday: number;
  dailyMetricsLimit: number;
  onUpgrade: () => void;
}) {
  const accountsAtLimit = maxAccounts > 0 && accountsUsed >= maxAccounts;
  const metricsAtLimit = dailyMetricsLimit > 0 && metricsUsedToday >= dailyMetricsLimit;
  const nearAccountLimit = maxAccounts > 0 && accountsUsed >= maxAccounts * 0.8;
  const nearMetricsLimit = dailyMetricsLimit > 0 && metricsUsedToday >= dailyMetricsLimit * 0.8;

  const shouldShowWarning = accountsAtLimit || metricsAtLimit || nearAccountLimit || nearMetricsLimit;

  if (!shouldShowWarning) return null;

  return (
    <Box 
      padding="200" 
      background={accountsAtLimit || metricsAtLimit ? "bg-surface-critical-subdued" : "bg-surface-caution-subdued"}
      borderRadius="100"
    >
      <InlineStack gap="200" align="space-between">
        <Box>
          <Text as="span" variant="bodySm" fontWeight="medium">
            {currentPlan.toUpperCase()} Plan Usage
          </Text>
          <Box paddingBlockStart="050">
            {maxAccounts > 0 && (
              <Text as="p" variant="bodySm" tone={accountsAtLimit ? "critical" : nearAccountLimit ? "caution" : "subdued"}>
                Accounts: {accountsUsed}/{maxAccounts}
              </Text>
            )}
            {dailyMetricsLimit > 0 && (
              <Text as="p" variant="bodySm" tone={metricsAtLimit ? "critical" : nearMetricsLimit ? "caution" : "subdued"}>
                Daily metrics: {metricsUsedToday}/{dailyMetricsLimit}
              </Text>
            )}
          </Box>
        </Box>
        
        {(accountsAtLimit || metricsAtLimit) && (
          <Button 
            size="micro" 
            variant="primary"
            onClick={onUpgrade}
          >
            Upgrade
          </Button>
        )}
      </InlineStack>
    </Box>
  );
}

// Notification bell component
export function NotificationBell({
  count,
  onClick
}: {
  count: number;
  onClick: () => void;
}) {
  if (count === 0) return null;

  return (
    <Button
      variant="plain"
      size="micro"
      onClick={onClick}
    >
      🔔 {count} alert{count > 1 ? 's' : ''}
    </Button>
  );
}

// Feature comparison table for upgrade prompts
export function FeatureComparisonTable({
  currentPlan,
  recommendedPlan,
  onUpgrade
}: {
  currentPlan: string;
  recommendedPlan: string;
  onUpgrade: () => void;
}) {
  const planFeatures = {
    free: {
      accounts: 2,
      dailyMetrics: 10,
      platforms: ["Instagram", "Facebook"],
      autoRefresh: false,
      advanced: false,
      price: "Free"
    },
    basic: {
      accounts: 5,
      dailyMetrics: 50,
      platforms: ["Instagram", "Facebook", "YouTube"],
      autoRefresh: true,
      advanced: false,
      price: "$2.99/month"
    },
    pro: {
      accounts: 15,
      dailyMetrics: 200,
      platforms: ["Instagram", "Facebook", "YouTube", "TikTok"],
      autoRefresh: true,
      advanced: true,
      price: "$4.99/month"
    },
    enterprise: {
      accounts: "Unlimited",
      dailyMetrics: "Unlimited",
      platforms: ["All platforms"],
      autoRefresh: true,
      advanced: true,
      price: "$7.99/month"
    }
  } as const;

  const current = planFeatures[currentPlan as keyof typeof planFeatures];
  const recommended = planFeatures[recommendedPlan as keyof typeof planFeatures];

  if (!current || !recommended) return null;

  return (
    <Box padding="300" background="bg-surface" borderRadius="200" borderWidth="025" borderColor="border">
      <Text as="h4" variant="headingSm">
        Plan Comparison
      </Text>
      
      <Box paddingBlockStart="200">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px", fontSize: "14px" }}>
          <div><strong>Feature</strong></div>
          <div><strong>{current.price}</strong></div>
          <div><strong>{recommended.price}</strong></div>
          
          <div>Max Accounts</div>
          <div>{current.accounts}</div>
          <div style={{ color: "#00a47c", fontWeight: "bold" }}>{recommended.accounts}</div>
          
          <div>Daily Metrics</div>
          <div>{current.dailyMetrics}</div>
          <div style={{ color: "#00a47c", fontWeight: "bold" }}>{recommended.dailyMetrics}</div>
          
          <div>Auto-Refresh</div>
          <div>{current.autoRefresh ? "✅" : "❌"}</div>
          <div>{recommended.autoRefresh ? "✅" : "❌"}</div>
          
          <div>Advanced Metrics</div>
          <div>{current.advanced ? "✅" : "❌"}</div>
          <div>{recommended.advanced ? "✅" : "❌"}</div>
        </div>
      </Box>
      
      <Box paddingBlockStart="300">
        <Button variant="primary" onClick={onUpgrade}>
          Upgrade to {recommendedPlan.toUpperCase()}
        </Button>
      </Box>
    </Box>
  );
}
