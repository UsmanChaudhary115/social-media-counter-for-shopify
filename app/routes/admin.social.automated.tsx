// app/routes/admin.social.automated.tsx
import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useFetcher, useNavigate } from "@remix-run/react";
import { Card, TextField, Button, Layout, Page, Banner, BlockStack, InlineStack, FormLayout, Checkbox, Box, Text } from "@shopify/polaris";
import { useState } from "react";
import { TikTokIcon, YouTubeIcon, InstagramIcon, FacebookIcon, PinterestIcon, XIcon } from "../components/Icons";
import { triggerFetchMetrics } from "../services/fetch-metrics.client";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

const platforms = [
  { id: "instagram", name: "Instagram", icon: InstagramIcon },
  { id: "youtube", name: "YouTube", icon: YouTubeIcon },
  { id: "tiktok", name: "TikTok", icon: TikTokIcon },
  { id: "facebook", name: "Facebook Page", icon: FacebookIcon },
  { id: "pinterest", name: "Pinterest", icon: PinterestIcon },
  { id: "x", name: "X", icon: XIcon },
];

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  console.log("Shop domain:", session.shop); // Add for debugging
  const shop = await prisma.shop.findUnique({ where: { shopDomain: session.shop } });
  if (!shop) {
    console.log("No shop found for domain:", session.shop); // Add for debugging
    return json({ accounts: [], shopDomain: session.shop });
  }

  const accounts = await prisma.socialAccount.findMany({
    where: { shopId: shop.id },
    select: {
      platformId: true,
      profileName: true,
      followers: true,
      likes: true,
      views: true,
      posts: true,
      isActive: true,
    },
  });

  return json({ accounts, shopDomain: session.shop });
}

export default function AdminSocialsAutomated() {
  const { accounts, shopDomain } = useLoaderData<typeof loader>();
  const fetcher = useFetcher();
  const navigate = useNavigate();
  const [showTikTok, setShowTikTok] = useState(true);
  const [formState, setFormState] = useState(() =>
    platforms.map((p) => {
      const existing = accounts.find((a) => a.platformId === p.id);
      return {
        platformId: p.id,
        profileName: existing?.profileName ?? "",
        followers: existing ? String(existing.followers) : "",
        likes: existing ? String(existing.likes) : "",
        views: existing ? String(existing.views) : "",
        posts: existing ? String(existing.posts) : "",
        isActive: existing ? existing.isActive : false,
        avatar: "",
      };
    })
  );
  const [error, setError] = useState<string>("");

  // async function handleFetchMetrics(index: number) {
  //   setError("");
  //   const entry = formState[index];
  //   if (!entry.profileName) {
  //     setError("Profile name is required");
  //     return;
  //   }
  //   try {
  //     const result = await triggerFetchMetrics(entry.platformId, entry.profileName, shopDomain);
  //     if (result.success && result.metrics) {
  //       setFormState((prev) => {
  //         const updated = [...prev];
  //         updated[index] = {
  //           ...updated[index],
  //           followers: result.metrics.followers?.toString() ?? "",
  //           likes: result.metrics.likes?.toString() ?? "",
  //           views: result.metrics.views?.toString() ?? "",
  //           posts: result.metrics.posts?.toString() ?? "",
  //           avatar: result.metrics.avatar ?? "",
  //           isActive: true,
  //         };
  //         return updated;
  //       });
  //     } else {
  //       setError(result.error || "Failed to fetch metrics");
  //     }
  //   } catch (err: any) {
  //     setError(err.message || "Failed to fetch metrics");
  //   }
  // }
  async function handleFetchMetrics(index: number) {
  setError("");
  const entry = formState[index];
  console.log("handleFetchMetrics called for index:", index, "entry:", entry);
  if (!entry.profileName) {
    setError("Profile name is required");
    console.error("Profile name missing");
    return;
  }
  try {
    const result = await triggerFetchMetrics(entry.platformId, entry.profileName, shopDomain);
    console.log("handleFetchMetrics result:", result);
    if (result.success && result.metrics) {
      setFormState((prev) => {
        const updated = [...prev];
        updated[index] = {
          ...updated[index],
          followers: result.metrics.followers?.toString() ?? "",
          likes: result.metrics.likes?.toString() ?? "",
          views: result.metrics.views?.toString() ?? "",
          posts: result.metrics.posts?.toString() ?? "",
          avatar: result.metrics.avatar ?? "",
          isActive: true,
        };
        console.log("Updated formState:", updated);
        return updated;
      });
    } else {
      setError(result.error || "Failed to fetch metrics");
      console.error("Fetch metrics failed:", result.error);
    }
  } catch (err: any) {
    setError(err.message || "Failed to fetch metrics");
    console.error("handleFetchMetrics error:", err);
  }
}

  const updateField = (index: number, field: string, value: string | boolean) => {
    setFormState((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  return (
    <Page
      title="Automated Socials Dashboard"
      primaryAction={{
        content: "Switch to Manual Mode",
        onAction: () => navigate("/admin/socials"),
      }}
    >
      <Layout>
        <Layout.Section>
          <Button onClick={() => setShowTikTok((v) => !v)}>
            {showTikTok ? "Hide TikTok Section" : "Show TikTok Section"}
          </Button>
        </Layout.Section>
        {error && (
          <Layout.Section>
            <Banner tone="critical">{error}</Banner>
          </Layout.Section>
        )}
        {formState.map((entry, index) => {
          const platform = platforms.find((p) => p.id === entry.platformId)!;
          const IconComponent = platform.icon;
          if (entry.platformId === "tiktok" && !showTikTok) return null;
          return (
            <Layout.Section key={entry.platformId}>
              <Card>
                <Box paddingBlockEnd="300">
                  <Text as="h2" variant="headingMd">{platform.name}</Text>
                </Box>
                <Box padding="400" position="relative">
                  <div style={{ position: "absolute", top: 0, left: 0 }}>
                    <Checkbox
                      label=""
                      checked={entry.isActive}
                      onChange={(val) => updateField(index, "isActive", val)}
                    />
                  </div>
                  <BlockStack gap="300">
                    <InlineStack align="center" gap="200">
                      <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}>
                        <div>
                          <IconComponent width={32} height={32} />
                        </div>
                        <div style={{ color: "#45C081" }}>
                          <Text as="h3" variant="headingSm">
                            {platform.name}
                          </Text>
                        </div>
                      </div>
                    </InlineStack>
                    <FormLayout>
                      <TextField
                        label="Profile name"
                        placeholder="username"
                        value={entry.profileName}
                        onChange={(val) => updateField(index, "profileName", val)}
                        disabled={!entry.isActive}
                        autoComplete="off"
                      />
                      {(["tiktok", "youtube"].includes(entry.platformId)) && (
                        <Button
                          onClick={() => handleFetchMetrics(index)}
                          disabled={!entry.isActive || !entry.profileName || fetcher.state === "submitting"}
                          loading={fetcher.state === "submitting"}
                        >
                          Fetch {platform.name} Metrics
                        </Button>
                      )}
                      <TextField
                        label="Posts"
                        type="number"
                        min={0}
                        value={entry.posts}
                        onChange={(val) => updateField(index, "posts", val)}
                        disabled={(["tiktok", "youtube"].includes(entry.platformId)) || !entry.isActive}
                        autoComplete="off"
                      />
                      <TextField
                        label="Followers"
                        type="number"
                        min={0}
                        value={entry.followers}
                        onChange={(val) => updateField(index, "followers", val)}
                        disabled={(["tiktok", "youtube"].includes(entry.platformId)) || !entry.isActive}
                        autoComplete="off"
                      />
                      <TextField
                        label="Likes"
                        type="number"
                        min={0}
                        value={entry.likes}
                        onChange={(val) => updateField(index, "likes", val)}
                        disabled={(["tiktok", "youtube"].includes(entry.platformId)) || !entry.isActive}
                        autoComplete="off"
                      />
                      <TextField
                        label="Video views"
                        type="number"
                        min={0}
                        value={entry.views}
                        onChange={(val) => updateField(index, "views", val)}
                        disabled={(["tiktok", "youtube"].includes(entry.platformId)) || !entry.isActive}
                        autoComplete="off"
                      />
                      {entry.avatar && (["tiktok", "youtube"].includes(entry.platformId)) && (
                        <div style={{ marginTop: 16 }}>
                          <div>Avatar: <img src={entry.avatar} alt={`${platform.name} Avatar`} width={40} /></div>
                        </div>
                      )}
                    </FormLayout>
                  </BlockStack>
                </Box>
              </Card>
            </Layout.Section>
          );
        })}
      </Layout>
    </Page>
  );
}


