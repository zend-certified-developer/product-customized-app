// app/plan.server.js
const PLAN_LIMITS = { free: 3, lite: 10, basic: 15, professional: 50 };
const FREE = { plan: "free", limit: PLAN_LIMITS.free };

const SUBSCRIPTION_QUERY = `
  query ActiveSub($appId: ID!, $shopId: ID!) {
    activeSubscription(appId: $appId, shopId: $shopId) {
      items { handle }
    }
  }
`;

export async function getProductLimit(admin) {
  try {
    const {
      PARTNER_API_TOKEN,
      PARTNER_ID,
      SHOPIFY_APP_ID,
      PARTNER_API_VERSION,
    } = process.env;

    if (!PARTNER_API_TOKEN || !PARTNER_ID || !SHOPIFY_APP_ID || !PARTNER_API_VERSION) {
      console.error("PLAN: missing Partner API env vars, treating as free");
      return FREE;
    }

    // 1) shop GID
    const shopRes = await admin.graphql(`{ shop { id } }`);
    const shopJson = await shopRes.json();
    const shopId = shopJson?.data?.shop?.id;
    if (!shopId) {
      console.error("PLAN: could not read shop id", JSON.stringify(shopJson));
      return FREE;
    }

    // 2) Partner API
    const res = await fetch(
      `https://partners.shopify.com/${PARTNER_ID}/api/${PARTNER_API_VERSION}/graphql.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": PARTNER_API_TOKEN,
        },
        body: JSON.stringify({
          query: SUBSCRIPTION_QUERY,
          variables: {
            appId: `gid://shopify/App/${SHOPIFY_APP_ID}`,
            shopId,
          },
        }),
      },
    );

    const json = await res.json();
    if (!res.ok || json.errors) {
      console.error("PLAN: Partner API error", res.status, JSON.stringify(json.errors || json));
      return FREE;
    }

    const handle = json?.data?.activeSubscription?.items?.[0]?.handle;
    console.log("PLAN HANDLE =", handle ?? "(none -> free)", "shop =", shopId);

    if (!handle) return FREE; // no subscription = free
    const limit = PLAN_LIMITS[handle];
    if (limit === undefined) {
      console.error("PLAN: unknown handle", handle, "-> treating as free");
      return FREE;
    }
    return { plan: handle, limit };
  } catch (err) {
    console.error("PLAN: unexpected error", err);
    return FREE; // never block the merchant
  }
}