import { useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getProductLimit } from "../plan.server";
import { useAppBridge } from "@shopify/app-bridge-react";
import { useNavigate } from "react-router";
import "../dashboard.css";
import "../home.css";
import "../products.css";

export async function loader({ request }) {
  const { session, admin } = await authenticate.admin(request);

  const products = await prisma.customizableProduct.findMany({
    where: { shop: session.shop },
    orderBy: { createdAt: "desc" },
  });

  const { plan, limit } = await getProductLimit(admin);

  const storeHandle = session.shop.replace(".myshopify.com", "");
  const appHandle = process.env.SHOPIFY_APP_HANDLE;
  const upgradeUrl = `https://admin.shopify.com/store/${storeHandle}/charges/${appHandle}/pricing_plans`;

  return {
    products,
    plan,
    limit,
    upgradeUrl,
  };
}
export async function action({ request }) {
  const { session, admin } = await authenticate.admin(request);
  const shop = session.shop;

  const formData = await request.formData();

  const productsData = formData.get("products");
  const settingsData = formData.get("settings");
  const deleteProductId = formData.get("deleteProductId");

    // --- plan limit check ---

    if (productsData) {
    const products = JSON.parse(productsData);

    const existingRows = await prisma.customizableProduct.findMany({
      where: { shop },
      select: { productId: true },
    });
    const existingIds = new Set(existingRows.map((r) => r.productId));

    const { plan, limit } = await getProductLimit(admin);
    let slotsLeft = Math.max(limit - existingIds.size, 0);
    let skipped = 0;
    let added = 0;

    for (const product of products) {
      const isExisting = existingIds.has(product.id);

      // naya product aur slot nahi bacha -> skip
      if (!isExisting) {
        if (slotsLeft <= 0) {
          skipped++;
          continue;
        }
        slotsLeft--;
        added++;
      }

      const existing = await prisma.customizableProduct.findUnique({
        where: { productId: product.id },
      });
      if (existing && existing.shop && existing.shop !== shop) continue;

      await prisma.customizableProduct.upsert({
        where: { productId: product.id },
        update: {
          shop,
          title: product.title,
          image: product.images?.[0]?.originalSrc || "",
          price: product.variants?.[0]?.price || "",
          variantData: JSON.stringify(product.variants),
        },
        create: {
          shop,
          productId: product.id,
          title: product.title,
          image: product.images?.[0]?.originalSrc || "",
          price: product.variants?.[0]?.price || "",
          variantData: JSON.stringify(product.variants),
        },
      });
    }

    if (skipped > 0) {
      const storeHandle = shop.replace(".myshopify.com", "");
      const appHandle = process.env.SHOPIFY_APP_HANDLE;
      return {
        limitReached: true,
        limit,
        plan,
        added,
        skipped,
        upgradeUrl: `https://admin.shopify.com/store/${storeHandle}/charges/${appHandle}/pricing_plans`,
      };
    }
  }
  

  if (settingsData) {
    const settings = JSON.parse(settingsData);

    for (const productId in settings) {
      await prisma.customizableProduct.updateMany({
        where: { productId, shop },
        data: { enabled: settings[productId]?.enabled },
      });
    }
  }

  if (deleteProductId) {
    await prisma.productColor.deleteMany({
      where: { productId: deleteProductId, shop },
    });

    await prisma.customizableProduct.deleteMany({
      where: { productId: deleteProductId, shop },
    });

    return { deleted: true };
  }

  return { saved: true };
}

export default function Products() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const navigate = useNavigate();

  const { products, plan, limit, upgradeUrl } = useLoaderData();

  const submitting = fetcher.state === "submitting";

  const percent =
    limit > 0 ? Math.min(100, Math.round((products.length / limit) * 100)) : 0;
  const barClass =
    percent >= 100
      ? "hm-bar-fill hm-bar-full"
      : percent >= 80
        ? "hm-bar-fill hm-bar-warn"
        : "hm-bar-fill";

  const openProductPicker = async () => {
    const picked = await shopify.resourcePicker({
      type: "product",
      multiple: true,
    });

    if (picked && picked.length > 0) {
      fetcher.submit(
        { products: JSON.stringify(picked) },
        { method: "POST" }
      );
    }
  };

  return (
    <div className="hm">
      <div className="hm-header">
        <div>
          <h1 className="hm-title">Products</h1>
          <p className="hm-sub">
            Choose which products your customers can customize.
          </p>
        </div>
        <div className="hm-header-actions">
          <button
            className="hm-btn hm-btn-primary"
            onClick={openProductPicker}
            disabled={submitting}
          >
            {submitting ? "Saving..." : "Select products"}
          </button>
        </div>
      </div>

      <div className="hm-card pr-usage">
        <div className="hm-plan-row">
          <span>
            <span className="hm-label" style={{ display: "inline" }}>
              Plan:{" "}
            </span>
            <b style={{ textTransform: "capitalize" }}>{plan}</b>
          </span>
          {products.length >= limit && (
            <a href={upgradeUrl} target="_top" className="hm-btn hm-btn-primary">
              Upgrade plan
            </a>
          )}
        </div>
        <div className="hm-bar">
          <div className={barClass} style={{ width: `${percent}%` }} />
        </div>
        <p className="hm-usage">
          {products.length} of {limit} customizable products used
        </p>
      </div>

      {fetcher.data?.limitReached && (
        <div className="pr-alert pr-alert-warn">
          <p>
            Your <b>{fetcher.data.plan}</b> plan allows up to{" "}
            <b>{fetcher.data.limit}</b> customizable products.{" "}
            {fetcher.data.added} added, {fetcher.data.skipped} not added
            because the limit was reached.
          </p>
          <a href={fetcher.data.upgradeUrl} target="_top">
            View plans and upgrade
          </a>
        </div>
      )}

      {fetcher.data?.saved && (
        <div className="pr-alert pr-alert-ok">
          <p>Product saved successfully.</p>
        </div>
      )}

      {fetcher.data?.deleted && (
        <div className="pr-alert pr-alert-info">
          <p>Product removed.</p>
        </div>
      )}

      {products.length === 0 ? (
        <div className="hm-card pr-empty">
          <h2>No products yet</h2>
          <p>Select products from your store to start customization.</p>
          <button
            className="hm-btn hm-btn-primary"
            onClick={openProductPicker}
            disabled={submitting}
          >
            Select products
          </button>
        </div>
      ) : (
        <div className="hm-card pr-list">
          <div className="pr-list-head">
            Customizable products ({products.length})
          </div>
          {products.map((product) => (
            <div className="pr-row" key={product.id}>
              {product.image ? (
                <img className="pr-img" src={product.image} alt={product.title} />
              ) : (
                <div className="pr-img" />
              )}

              <div className="pr-info">
                <p className="pr-name">{product.title}</p>
                <p className="pr-price">{product.price}</p>
              </div>

              <div className="pr-actions">
                <button
                  className="hm-btn"
                  onClick={() =>
                    navigate(
                      `/app/product/${product.productId.split("/").pop()}`
                    )
                  }
                >
                  Edit
                </button>
                <button
                  className="hm-btn hm-btn-danger"
                  disabled={submitting}
                  onClick={() =>
                    fetcher.submit(
                      { deleteProductId: product.productId },
                      { method: "POST" }
                    )
                  }
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}