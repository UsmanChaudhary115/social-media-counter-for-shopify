import { Badge, Text, InlineStack, Button, Box } from "@shopify/polaris";
import { useState } from "react";

// Connection status types
export type ConnectionStatus = "connected" | "expired" | "blocked" | "disconnected" | "error";

export interface ConnectionStatusProps {
  platformName: string;
  status: ConnectionStatus;
  profileName?: string;
  lastUpdated?: string | null;
  blockReason?: string | null;
  onConnect?: () => void;
  onDisconnect?: () => void;
  onReconnect?: () => void;
  isApiSupported?: boolean;
  showActions?: boolean;
}

// Connection status badge component
export function ConnectionStatusBadge({ 
  status, 
  profileName,
  showDetails = false 
}: {
  status: ConnectionStatus;
  profileName?: string;
  showDetails?: boolean;
}) {
  const getStatusConfig = (status: ConnectionStatus) => {
    switch (status) {
      case "connected":
        return {
          tone: "success" as const,
          text: "🔗 Connected",
          icon: "✅",
          description: "Auto-sync enabled"
        };
      case "expired":
        return {
          tone: "warning" as const,
          text: "⚠️ Token Expired",
          icon: "⚠️",
          description: "Reconnection needed"
        };
      case "blocked":
        return {
          tone: "critical" as const,
          text: "🚫 Blocked",
          icon: "🚫",
          description: "Upgrade plan required"
        };
      case "disconnected":
        return {
          tone: "info" as const,
          text: "📝 Manual Mode",
          icon: "📝",
          description: "Manual entry"
        };
      case "error":
        return {
          tone: "critical" as const,
          text: "❌ Error",
          icon: "❌",
          description: "Connection failed"
        };
      default:
        return {
          tone: "subdued" as const,
          text: "Unknown",
          icon: "❓",
          description: "Unknown status"
        };
    }
  };

  const config = getStatusConfig(status);

  return (
    <Box>
      <InlineStack gap="100" align="center">
        <Badge tone={config.tone}>
          {config.text}
        </Badge>
        {showDetails && (
          <Text as="span" variant="bodySm" tone="subdued">
            {config.description}
          </Text>
        )}
      </InlineStack>
      {profileName && showDetails && (
        <Text as="p" variant="bodySm" tone="subdued">
          @{profileName}
        </Text>
      )}
    </Box>
  );
}

// Last updated timestamp component
export function LastUpdatedTimestamp({ 
  lastUpdated, 
  label = "Last updated"
}: {
  lastUpdated?: string | null;
  label?: string;
}) {
  if (!lastUpdated) {
    return (
      <Text as="span" variant="bodySm" tone="subdued">
        {label}: Never
      </Text>
    );
  }

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    
    return date.toLocaleDateString();
  };

  return (
    <Text as="span" variant="bodySm" tone="subdued">
      {label}: {formatTimestamp(lastUpdated)}
    </Text>
  );
}

// Platform connection overview component
export function PlatformConnectionOverview({ 
  platforms, 
  onConnect 
}: {
  platforms: Array<{
    platformId: string;
    platformName: string;
    status: ConnectionStatus;
    profileName?: string;
    isApiSupported: boolean;
  }>;
  onConnect: (platformId: string) => void;
}) {
  return (
    <Box padding="300">
      <Text as="h3" variant="headingSm">
        Platform Connections
      </Text>
      <Box paddingBlockStart="200">
        <InlineStack gap="300" wrap>
          {platforms.map(platform => (
            <Box 
              key={platform.platformId}
              padding="200"
              background={platform.status === "connected" ? "bg-surface-success-subdued" : "bg-surface"}
              borderWidth="025"
              borderColor="border"
              borderRadius="100"
            >
              <InlineStack gap="150" align="center">
                <Text as="span" variant="bodySm" fontWeight="medium">
                  {platform.platformName}
                </Text>
                <ConnectionStatusBadge 
                  status={platform.status}
                  profileName={platform.profileName}
                />
                {platform.isApiSupported && platform.status === "disconnected" && (
                  <Button 
                    size="micro"
                    variant="plain"
                    onClick={() => onConnect(platform.platformId)}
                  >
                    Connect
                  </Button>
                )}
              </InlineStack>
            </Box>
          ))}
        </InlineStack>
      </Box>
    </Box>
  );
}

// Account activity log component
export function AccountActivityLog({ 
  activities 
}: {
  activities: Array<{
    timestamp: string;
    action: string;
    platform?: string;
    status: "success" | "error" | "warning" | "info";
  }>;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (activities.length === 0) {
    return (
      <Text as="p" variant="bodySm" tone="subdued">
        No recent activity
      </Text>
    );
  }

  const recentActivities = isExpanded ? activities : activities.slice(0, 3);

  return (
    <Box>
      <InlineStack gap="200" align="space-between">
        <Text as="h4" variant="headingXs">
          Recent Activity
        </Text>
        {activities.length > 3 && (
          <Button 
            variant="plain" 
            size="micro"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? "Show less" : `Show all (${activities.length})`}
          </Button>
        )}
      </InlineStack>
      
      <Box paddingBlockStart="200">
        {recentActivities.map((activity, index) => (
          <Box key={index} paddingBlockEnd="100">
            <InlineStack gap="200" align="space-between">
              <Text as="span" variant="bodySm">
                {activity.platform && `[${activity.platform}] `}{activity.action}
              </Text>
              <LastUpdatedTimestamp 
                lastUpdated={activity.timestamp} 
                label=""
              />
            </InlineStack>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

// Platform limits indicator
export function PlatformLimitsIndicator({ 
  currentPlan,
  allowedPlatforms,
  currentPlatformCount,
  maxPlatforms 
}: {
  currentPlan: string;
  allowedPlatforms: string[];
  currentPlatformCount: number;
  maxPlatforms: number;
}) {
  const isNearLimit = maxPlatforms > 0 && currentPlatformCount >= maxPlatforms * 0.8;
  const isAtLimit = maxPlatforms > 0 && currentPlatformCount >= maxPlatforms;

  return (
    <Box padding="200" background="bg-surface-secondary" borderRadius="100">
      <InlineStack gap="200" align="space-between">
        <Text as="span" variant="bodySm" fontWeight="medium">
          {currentPlan.toUpperCase()} Plan
        </Text>
        <Text as="span" variant="bodySm" tone={isAtLimit ? "critical" : isNearLimit ? "caution" : "subdued"}>
          {maxPlatforms === -1 
            ? "Unlimited platforms" 
            : `${currentPlatformCount}/${maxPlatforms} platforms`
          }
        </Text>
      </InlineStack>
      
      <Box paddingBlockStart="100">
        <Text as="p" variant="bodySm" tone="subdued">
          Allowed: {allowedPlatforms.join(", ")}
        </Text>
      </Box>
    </Box>
  );
}
