import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  await authenticate.admin(request);

  // eslint-disable-next-line no-undef
  return {
    apiKey: process.env.SHOPIFY_API_KEY || "",
    supportEmail: process.env.SUPPORT_EMAIL || "",
  };
};

export default function App() {
  const { apiKey, supportEmail } = useLoaderData();

  return (
    <AppProvider embedded apiKey={apiKey}>
      <s-app-nav>
        <s-link href="/app">Home</s-link>
        <s-link href="/app/products">Products</s-link>
        {/* <s-link href="/app/orders">Orders</s-link> */}
        <s-link href="/app/settings">Settings</s-link>
      </s-app-nav>

      <Outlet />

            {supportEmail && (
        <p
          style={{
            textAlign: "center",
            margin: "40px 0 20px",
            color: "#666",
          }}
        >
          Need help? Email us at{" "}
          <a
            href={`mailto:${supportEmail}?subject=Designify%20support`}
            target="_top"
          >
            {supportEmail}
          </a>
        </p>
      )}
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};