import { useEffect, useState } from "react";
import { authenticate } from "../shopify.server";
import "../dashboard.css";
import "../home.css";
import { useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";

import prisma from "../db.server";
import { Link } from "react-router";
import { getProductLimit } from "../plan.server";

export const loader = async ({ request }) => {
  const { session, admin } = await authenticate.admin(request);

  const products = await prisma.customizableProduct.findMany({
    where: { shop: session.shop },
  });

  const settings = await prisma.appSettings.findUnique({
    where: {
      shop: session.shop,
    },
  });

  const { plan, limit } = await getProductLimit(admin);

  const storeHandle = session.shop.replace(".myshopify.com", "");
  const appHandle = process.env.SHOPIFY_APP_HANDLE;
  const upgradeUrl = `https://admin.shopify.com/store/${storeHandle}/charges/${appHandle}/pricing_plans`;

  return {
    totalProducts: products.length,
    appEnabled: settings?.appEnabled ?? true,
    plan,
    limit,
    upgradeUrl,
  };
};

export default function Index() {
  const { totalProducts, appEnabled, plan, limit, upgradeUrl } =
    useLoaderData();
  const shopify = useAppBridge();

  const [showReview, setShowReview] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);

  useEffect(() => {
    try {
      if (totalProducts >= 3 && !localStorage.getItem("designify_review_done")) {
        setShowReview(true);
      }
    } catch (e) {}
  }, [totalProducts]);

  const markDone = () => {
    try {
      localStorage.setItem("designify_review_done", "1");
    } catch (e) {}
  };

  const handleLike = async () => {
    setShowReview(false);
    try {
      const result = await shopify.reviews.request();
      if (result?.success) markDone();
    } catch (e) {
      console.log("Review request failed", e);
    }
  };

  const handleDislike = () => {
    markDone();
    setShowReview(false);
    setShowFeedback(true);
  };

  const percent = limit > 0 ? Math.min(100, Math.round((totalProducts / limit) * 100)) : 0;
  const barClass =
    percent >= 100 ? "hm-bar-fill hm-bar-full" : percent >= 80 ? "hm-bar-fill hm-bar-warn" : "hm-bar-fill";

  return (
    <div className="hm">
      <div className="hm-header">
        <div>
          <h1 className="hm-title">Designify</h1>
          <p className="hm-sub">
            Let your customers personalize products right on your store.
          </p>
        </div>
        <div className="hm-header-actions">
          <Link to="/app/settings" className="hm-btn">
            Settings
          </Link>
          <Link to="/app/products" className="hm-btn hm-btn-primary">
            Manage products
          </Link>
        </div>
      </div>

      <div className="hm-grid">
        <div className="hm-card">
          <p className="hm-label">Your plan</p>
          <div className="hm-plan-row">
            <span className="hm-plan-name">{plan}</span>
            {totalProducts >= limit && (
              <a href={upgradeUrl} target="_top" className="hm-btn hm-btn-primary">
                Upgrade plan
              </a>
            )}
          </div>
          <div className="hm-bar">
            <div className={barClass} style={{ width: `${percent}%` }} />
          </div>
          <p className="hm-usage">
            {totalProducts} of {limit} customizable products used
            {totalProducts < limit && percent >= 80 && (
              <>
                {" "}
                ·{" "}
                <a href={upgradeUrl} target="_top" className="hm-link">
                  See plans
                </a>
              </>
            )}
          </p>
        </div>

        <div className="hm-card">
          <p className="hm-label">App status</p>
          <p className="hm-status">{appEnabled ? "Active" : "Disabled"}</p>
          <span className={appEnabled ? "hm-pill hm-pill-green" : "hm-pill hm-pill-gray"}>
            {appEnabled ? "Customizer is on" : "Customizer is off"}
          </span>
        </div>
      </div>

      {showReview && (
        <div className="hm-card hm-review" style={{ marginTop: "16px" }}>
          <p>Enjoying Designify? Your feedback helps other merchants.</p>
          <div className="hm-review-actions">
            <button className="hm-btn hm-btn-primary" onClick={handleLike}>
              Yes, I like it
            </button>
            <button className="hm-btn" onClick={handleDislike}>
              Not really
            </button>
          </div>
        </div>
      )}

      {showFeedback && (
        <div className="hm-card hm-review" style={{ marginTop: "16px" }}>
          <p style={{ margin: 0 }}>
            Sorry to hear that. Please tell us what went wrong using the
            Contact support link below, and we'll fix it.
          </p>
        </div>
      )}

      <div className="hm-card" style={{ marginTop: "16px" }}>
        <h2>Get started in 3 steps</h2>
        <div className="hm-steps">
          <div className="hm-step">
            <div className="hm-step-num">1</div>
            <div>
              <h3>Add the Customize button to your theme</h3>
              <p>Do this once. It shows the button on your product pages.</p>
              <details className="hm-details">
                <summary>Show steps</summary>
                <ol>
                  <li>
                    Go to <strong>Online Store → Themes</strong> in your Shopify
                    admin.
                  </li>
                  <li>
                    Click <strong>Customize</strong> on your live theme.
                  </li>
                  <li>
                    Open a <strong>Product page</strong> in the theme editor.
                  </li>
                  <li>
                    Click <strong>Add block</strong> inside the product
                    information section.
                  </li>
                  <li>
                    Select <strong>Product Customizer</strong> from the app
                    blocks list.
                  </li>
                  <li>
                    Click <strong>Save</strong> in the top right corner.
                  </li>
                </ol>
              </details>
            </div>
          </div>

          <div className="hm-step">
            <div className="hm-step-num">2</div>
            <div>
              <h3>Choose which products can be customized</h3>
              <p>Pick the products your customers can personalize.</p>
              <Link to="/app/products" className="hm-btn">
                Select products
              </Link>
            </div>
          </div>

          <div className="hm-step">
            <div className="hm-step-num">3</div>
            <div>
              <h3>Set up design areas and images</h3>
              <p>
                On the Products page, click <strong>Edit</strong> on a product
                to configure its colors, images and print areas (front, back,
                sleeves). The Customize button appears on your storefront only
                for products you've added.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="hm-card">
        <h2>What your customers can do</h2>
        <div className="hm-tiles">
          <span className="hm-tile">Add custom text</span>
          <span className="hm-tile">Upload images</span>
          <span className="hm-tile">Design the front</span>
          <span className="hm-tile">Design the back</span>
          <span className="hm-tile">Customize sleeves</span>
        </div>
      </div>
    </div>
  );
}