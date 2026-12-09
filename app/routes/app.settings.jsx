import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { useEffect, useRef, useState } from "react";
import "../dashboard.css";
import "../home.css";
import "../settings.css";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);

  const settings = await prisma.appSettings.findUnique({
    where: {
      shop: session.shop,
    },
  });

  return {
    enabled: settings?.appEnabled ?? true,
  };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);

  const formData = await request.formData();

  await prisma.appSettings.upsert({
    where: {
      shop: session.shop,
    },
    update: {
      appEnabled: formData.get("enabled") === "true",
    },
    create: {
      shop: session.shop,
      appEnabled: formData.get("enabled") === "true",
    },
  });

   return { saved: true };
};

const CART_SNIPPET = `{% for property in item.properties %}

{% if property.first == 'Front'
   or property.first == 'Back'
   or property.first == 'Left'
   or property.first == 'Right' %}

<p>
  <strong>{{ property.first }}:</strong>
  <a href="{{ property.last }}" target="_blank">
    View Design
  </a>
</p>

{% else %}

<p>
  <strong>{{ property.first }}:</strong>
  {{ property.last }}
</p>

{% endif %}

{% endfor %}`;

export default function Settings() {
  const { enabled } = useLoaderData();
  const navigation = useNavigation();
  const saving = navigation.state === "submitting";
    const actionData = useActionData();
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (actionData?.saved) setDirty(false);
  }, [actionData]);

  const [copied, setCopied] = useState(false);
  const snippetRef = useRef(null);

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(CART_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      snippetRef.current?.select();
    }
  };

  return (
    <div className="hm">
      <div className="hm-header">
        <div>
          <h1 className="hm-title">Settings</h1>
          <p className="hm-sub">Control how Designify works on your store.</p>
        </div>
      </div>

      <div className="hm-card">
        <div className="hm-plan-row">
          <h2 style={{ margin: 0 }}>App status</h2>
          <span
            className={
              enabled ? "hm-pill hm-pill-green" : "hm-pill hm-pill-gray"
            }
          >
            {enabled ? "Enabled" : "Disabled"}
          </span>
        </div>
        <p className="st-note">Turn the customizer on or off for your store.</p>

                <Form method="post" onChange={() => setDirty(true)}>
          <div className="st-options">
            <label className="st-option">
              <input
                type="radio"
                name="enabled"
                value="true"
                defaultChecked={enabled}
              />
              <span>
                <strong>Enabled</strong>
                <small>Customizer is on</small>
              </span>
            </label>

            <label className="st-option">
              <input
                type="radio"
                name="enabled"
                value="false"
                defaultChecked={!enabled}
              />
              <span>
                <strong>Disabled</strong>
                <small>Customizer is off</small>
              </span>
            </label>
          </div>

                   <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <button
              type="submit"
              className="hm-btn hm-btn-primary"
              disabled={saving}
            >
              {saving ? "Saving..." : "Save settings"}
            </button>

            <span style={{ fontSize: "14px", color: "#666" }}>
              {saving ? (
                "Saving..."
              ) : dirty ? (
                "You have unsaved changes."
              ) : actionData?.saved ? (
                <span style={{ color: "#067647" }}>✓ Settings saved</span>
              ) : null}
            </span>
          </div>
        </Form>
      </div>

      <div className="hm-card">
        <h2>Clickable design links in cart (optional)</h2>
        <p className="st-note">
          By default, Shopify shows design image URLs in the cart. This snippet
          shows clean <strong>"View Design"</strong> links instead.
        </p>

        <div className="st-tip">
          💡 <strong>Optional:</strong> your app works perfectly without this
          change.
        </div>

        <textarea
          ref={snippetRef}
          readOnly
          rows={14}
          className="st-code"
          value={CART_SNIPPET}
        />

        <button type="button" className="hm-btn" onClick={copySnippet}>
          {copied ? "Copied!" : "Copy code"}
        </button>

        <details className="hm-details" style={{ marginTop: "16px" }}>
          <summary>Show installation steps</summary>
          <ol>
            <li>
              Go to <b>Online Store → Themes → Edit Code</b>.
            </li>
            <li>
              Open your cart template (cart-item.liquid or
              main-cart-items.liquid).
            </li>
            <li>
              Find this line:
              <code className="st-pre">
                {"{% for property in item.properties %}"}
              </code>
            </li>
            <li>Replace that entire properties loop with the copied snippet.</li>
            <li>Save the file.</li>
          </ol>
        </details>
      </div>

      <p className="st-footer">Designify · Version 1.0.0</p>
    </div>
  );
}