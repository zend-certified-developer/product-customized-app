import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { Stage, Layer, Rect, Transformer } from "react-konva";
import { useLoaderData, useFetcher, redirect, Link } from "react-router";
import { useState, useEffect, useRef } from "react";
import "../dashboard.css";
import "../home.css";
import "../products.css";
import "../editor.css";
export async function loader({ request, params }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const productId = `gid://shopify/Product/${params.productId}`;

  const product = await prisma.customizableProduct.findFirst({
    where: { productId, shop },
  });
  if (!product) throw redirect("/app/products");

  const productColors = await prisma.productColor.findMany({
    where: { productId, shop },
  });

  const variants = JSON.parse(product.variantData || "[]");

  return { product, productColors, variants };
}

const COLOR_FIELDS = [
  "colorName", "colorCode",
  "frontEnabled", "backEnabled", "leftEnabled", "rightEnabled",
  "frontImage", "backImage", "leftImage", "rightImage",
  "frontX", "frontY", "frontWidth", "frontHeight",
  "backX", "backY", "backWidth", "backHeight",
  "leftX", "leftY", "leftWidth", "leftHeight",
  "rightX", "rightY", "rightWidth", "rightHeight",
];
export async function action({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const formData = await request.formData();
  const colorData = formData.get("colorData");
  if (!colorData) return { saved: true };

  let colors;
  try {
    colors = JSON.parse(colorData);
  } catch {
    return { saved: false, error: "Invalid data." };
  }
  if (!Array.isArray(colors)) {
    return { saved: false, error: "Invalid data." };
  }

  // Sirf is shop ke apne products, aur unke asli variants
  const productIds = [...new Set(colors.map((c) => c?.productId))].filter(Boolean);
  const products = await prisma.customizableProduct.findMany({
    where: { shop, productId: { in: productIds } },
    select: { productId: true, variantData: true },
  });

  const validVariants = new Map();
  for (const p of products) {
    let list = [];
    try {
      list = JSON.parse(p.variantData || "[]");
    } catch {}
    validVariants.set(p.productId, new Set(list.map((v) => v.id)));
  }

  for (const color of colors) {
    if (!color) continue;
    if (!validVariants.get(color.productId)?.has(color.variantId)) continue;

    const existing = await prisma.productColor.findUnique({
      where: { variantId: color.variantId },
      select: { shop: true },
    });
    if (existing && existing.shop && existing.shop !== shop) continue;

    // sirf allowed fields, form ka baaki kuch nahi
    const data = {};
    for (const key of COLOR_FIELDS) {
      if (color[key] !== undefined) data[key] = color[key];
    }

    await prisma.productColor.upsert({
      where: { variantId: color.variantId },
      update: { ...data, shop },
      create: {
        ...data,
        shop,
        productId: color.productId,
        variantId: color.variantId,
      },
    });
  }

  return { saved: true };
}
const SIDES = [
  { key: "front", label: "Front" },
  { key: "back", label: "Back" },
  { key: "left", label: "Left" },
  { key: "right", label: "Right" },
];

export default function ProductEdit() {
  const { product, productColors, variants } = useLoaderData();
  const fetcher = useFetcher();

  const [printAreaModal, setPrintAreaModal] = useState(false);
  const [uploadingSide, setUploadingSide] = useState("");
  const [editingSide, setEditingSide] = useState("front");
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [areaSaved, setAreaSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [printArea, setPrintArea] = useState({
    x: 170,
    y: 140,
    width: 160,
    height: 180,
  });
  const rectRef = useRef();
  const transformerRef = useRef();

  const defaultsFor = (variant) => {
    const base = {
      productId: product.productId,
      variantId: variant.id,
      colorName: variant.title,
      colorCode: "#000000",
      frontEnabled: true,
      backEnabled: true,
      leftEnabled: false,
      rightEnabled: false,
    };
    SIDES.forEach(({ key }) => {
      base[`${key}Image`] = "";
      base[`${key}X`] = 170;
      base[`${key}Y`] = 140;
      base[`${key}Width`] = 160;
      base[`${key}Height`] = 180;
    });
    return base;
  };

  const initialSettings = {};
  productColors.forEach((color) => {
    const entry = {
      productId: color.productId,
      variantId: color.variantId,
      colorName: color.colorName,
      colorCode: color.colorCode,
    };
    SIDES.forEach(({ key }) => {
      entry[`${key}Enabled`] = color[`${key}Enabled`];
      entry[`${key}Image`] = color[`${key}Image`] || "";
      entry[`${key}X`] = color[`${key}X`];
      entry[`${key}Y`] = color[`${key}Y`];
      entry[`${key}Width`] = color[`${key}Width`];
      entry[`${key}Height`] = color[`${key}Height`];
    });
    initialSettings[color.variantId] = entry;
  });

  const [variantSettings, setVariantSettings] = useState(initialSettings);

  useEffect(() => {
    setVariantSettings(initialSettings);
  }, [productColors]);

  useEffect(() => {
    if (!printAreaModal) return;

    const timer = setTimeout(() => {
      if (rectRef.current && transformerRef.current) {
        transformerRef.current.nodes([rectRef.current]);
        transformerRef.current.getLayer().batchDraw();
      }
    }, 100);

    return () => clearTimeout(timer);
  }, [printAreaModal]);

  const updateVariant = (variant, patch) => {
    setDirty(true);
    setVariantSettings((prev) => ({
      ...prev,
      [variant.id]: {
        ...(prev[variant.id] ?? defaultsFor(variant)),
        productId: product.productId,
        variantId: variant.id,
        colorName: variant.title,
        ...patch,
      },
    }));
  };

  const uploadImage = (side, variant) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;

      setUploadingSide(`${variant.id}-${side}`);

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("upload_preset", "designer");

        const response = await fetch(
          "https://api.cloudinary.com/v1_1/fuyksn9p/image/upload",
          {
            method: "POST",
            body: formData,
          }
        );

        const data = await response.json();

        if (!data.secure_url) {
          alert("Image upload failed");
          return;
        }

        updateVariant(variant, { [`${side}Image`]: data.secure_url });
      } catch (e) {
        alert("Image upload failed");
      } finally {
        setUploadingSide("");
      }
    };

    input.click();
  };

  const openPrintArea = (variant) => {
    const colorData = variantSettings[variant.id] ?? defaultsFor(variant);

    setSelectedVariant({
      product,
      variant,
      color: colorData,
    });

    const side = colorData.frontEnabled
      ? "front"
      : colorData.backEnabled
        ? "back"
        : colorData.leftEnabled
          ? "left"
          : "right";

    setEditingSide(side);
    setPrintArea({
      x: colorData[`${side}X`],
      y: colorData[`${side}Y`],
      width: colorData[`${side}Width`],
      height: colorData[`${side}Height`],
    });
    setAreaSaved(false);
    setPrintAreaModal(true);
  };

  const changeSide = (side) => {
    setEditingSide(side);
    setAreaSaved(false);

    const color = selectedVariant?.color;
    if (!color) return;

    setPrintArea({
      x: color[`${side}X`] ?? 170,
      y: color[`${side}Y`] ?? 140,
      width: color[`${side}Width`] ?? 160,
      height: color[`${side}Height`] ?? 180,
    });
  };

  const savePrintArea = () => {
    setDirty(true);
    const variant = selectedVariant.variant;

    setVariantSettings((prev) => ({
      ...prev,
      [variant.id]: {
        ...(prev[variant.id] ?? defaultsFor(variant)),
        [`${editingSide}X`]: printArea.x,
        [`${editingSide}Y`]: printArea.y,
        [`${editingSide}Width`]: printArea.width,
        [`${editingSide}Height`]: printArea.height,
      },
    }));

    setSelectedVariant((prev) => ({
      ...prev,
      color: {
        ...prev.color,
        [`${editingSide}X`]: printArea.x,
        [`${editingSide}Y`]: printArea.y,
        [`${editingSide}Width`]: printArea.width,
        [`${editingSide}Height`]: printArea.height,
      },
    }));

    setAreaSaved(true);
    setTimeout(() => setAreaSaved(false), 2000);
  };

  const saveAll = () => {
    fetcher.submit(
      { colorData: JSON.stringify(Object.values(variantSettings)) },
      { method: "POST" }
    );
  };

  const saving = fetcher.state === "submitting";
    useEffect(() => {
    if (fetcher.data?.saved) setDirty(false);
  }, [fetcher.data]);

  const modalImage = selectedVariant?.color?.[`${editingSide}Image`];

  return (
    <div className="hm">
      <div className="hm-header">
        <div>
          <Link to="/app/products" className="hm-link">
            ← Back to products
          </Link>
          <h1 className="hm-title" style={{ marginTop: "8px" }}>
            {product.title}
          </h1>
          <p className="hm-sub">
            Set colors, images and print areas for each color. Click "Save
            changes" when you're done.
          </p>
        </div>
      </div>

      {fetcher.data?.saved && !dirty && (
        <div className="pr-alert pr-alert-ok">
          <p>Changes saved successfully.</p>
        </div>
      )}
 {fetcher.data?.error && (
        <div className="pr-alert pr-alert-warn">
          <p>{fetcher.data.error}</p>
        </div>
      )}
      <p className="pe-hint">Colors ({variants.length})</p>

      {variants.map((variant) => {
        const data = variantSettings[variant.id] || defaultsFor(variant);

        return (
          <div className="hm-card pe-variant" key={variant.id}>
            <div className="pe-variant-head">
              <div className="pe-variant-title">
                <span
                  className="pe-swatch"
                  style={{ background: data.colorCode }}
                />
                <h2>{variant.title}</h2>
              </div>

              <div className="pe-variant-tools">
                <label className="pe-color">
                  <span>Color</span>
                  <input
                    type="color"
                    value={data.colorCode}
                    onChange={(e) =>
                      updateVariant(variant, { colorCode: e.target.value })
                    }
                  />
                </label>
                <button
                  className="hm-btn"
                  onClick={() => openPrintArea(variant)}
                >
                  Edit print area
                </button>
              </div>
            </div>

            <div className="pe-sides">
              {SIDES.map(({ key, label }) => {
                const enabled = data[`${key}Enabled`];
                const image = data[`${key}Image`];
                const busy = uploadingSide === `${variant.id}-${key}`;

                return (
                  <div className="pe-side" key={key}>
                    <label className="pe-side-head">
                      <input
                        type="checkbox"
                        checked={!!enabled}
                        onChange={(e) =>
                          updateVariant(variant, {
                            [`${key}Enabled`]: e.target.checked,
                          })
                        }
                      />
                      <span>{label}</span>
                    </label>

                    {image ? (
                      <img
                        className="pe-thumb"
                        src={image}
                        alt={`${label} image`}
                      />
                    ) : (
                      <div className="pe-thumb pe-thumb-empty">No image</div>
                    )}

                    <div className="pe-side-actions">
                      <button
                        className="hm-btn"
                        disabled={busy}
                        onClick={() => uploadImage(key, variant)}
                      >
                        {busy
                          ? "Uploading..."
                          : image
                            ? "Replace"
                            : "Upload image"}
                      </button>
                      {image && (
                        <button
                          className="hm-btn hm-btn-danger"
                          onClick={() =>
                            updateVariant(variant, { [`${key}Image`]: "" })
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}

      <div className="pe-savebar">
        <span className="pe-savemsg">
          {saving ? (
            "Saving..."
          ) : dirty ? (
            "You have unsaved changes."
          ) : fetcher.data?.error ? (
            <span style={{ color: "#b42318" }}>{fetcher.data.error}</span>
          ) : fetcher.data?.saved ? (
            <span style={{ color: "#067647" }}>✓ All changes saved</span>
          ) : (
            "Image and print area changes are saved only after you click Save."
          )}
        </span>
        <button
          className="hm-btn hm-btn-primary"
          disabled={saving}
          onClick={saveAll}
        >
          {saving ? "Saving..." : "Save changes"}
        </button>
      </div>

      {printAreaModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 9999,
          }}
        >
          <div
            style={{
              width: "900px",
              maxWidth: "95vw",
              background: "#fff",
              borderRadius: "12px",
              padding: "30px",
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <h2 style={{ margin: "0 0 4px" }}>Edit print area</h2>
            <p className="pe-hint">
              {selectedVariant?.variant.title} · Drag and resize the dashed box
              to set where the design goes. Then click "Save changes" on the
              page.
            </p>

            <div
              style={{
                display: "flex",
                gap: "10px",
                marginBottom: "20px",
                flexWrap: "wrap",
              }}
            >
              {SIDES.map(({ key, label }) =>
                selectedVariant?.color?.[`${key}Enabled`] ? (
                  <button
                    key={key}
                    className={
                      editingSide === key
                        ? "hm-btn hm-btn-primary"
                        : "hm-btn"
                    }
                    onClick={() => changeSide(key)}
                  >
                    {label}
                  </button>
                ) : null
              )}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                marginTop: "20px",
                marginBottom: "20px",
              }}
            >
              <div style={{ position: "relative", width: "450px" }}>
                <img
                  src={modalImage || selectedVariant?.product.image}
                  style={{
                    width: "100%",
                    maxHeight: "550px",
                    objectFit: "contain",
                    display: "block",
                  }}
                />
                <Stage
                  width={450}
                  height={550}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                  }}
                >
                  <Layer>
                    <Rect
                      ref={rectRef}
                      x={printArea.x}
                      y={printArea.y}
                      width={printArea.width}
                      height={printArea.height}
                      stroke="orange"
                      dash={[8, 4]}
                      draggable
                      onDragEnd={(e) => {
                        setPrintArea((prev) => ({
                          ...prev,
                          x: e.target.x(),
                          y: e.target.y(),
                        }));
                      }}
                      onTransformEnd={() => {
                        const node = rectRef.current;

                        const width = node.width() * node.scaleX();
                        const height = node.height() * node.scaleY();

                        node.scaleX(1);
                        node.scaleY(1);

                        setPrintArea({
                          x: node.x(),
                          y: node.y(),
                          width,
                          height,
                        });
                      }}
                    />

                    <Transformer ref={transformerRef} />
                  </Layer>
                </Stage>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                alignItems: "center",
                gap: "10px",
              }}
            >
              {areaSaved && (
                <span style={{ color: "#067647", fontSize: "14px" }}>
                  Print area saved
                </span>
              )}
              <button className="hm-btn hm-btn-primary" onClick={savePrintArea}>
                Save print area
              </button>
              <button
                className="hm-btn"
                onClick={() => setPrintAreaModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}