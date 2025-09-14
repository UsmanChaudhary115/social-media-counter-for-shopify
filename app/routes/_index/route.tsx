import type { LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";

import styles from "./styles.module.css";
import { useState } from "react";
import AdminSocialsAutomated from "../admin.social.automated";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: true }; // login-Funktion ist immer vorhanden
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();
  const [showAutomated, setShowAutomated] = useState(false);

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 24 }}>
          <button
            style={{
              padding: "10px 20px",
              fontWeight: "bold",
              background: showAutomated ? "#45C081" : "#eee",
              color: showAutomated ? "#fff" : "#333",
              border: "none",
              borderRadius: 6,
              cursor: "pointer",
              boxShadow: showAutomated ? "0 2px 8px rgba(69,192,129,0.15)" : "none"
            }}
            onClick={() => setShowAutomated((v) => !v)}
            aria-label="Toggle dashboard mode"
          >
            {showAutomated ? "Switch to Manual Dashboard" : "Switch to Automated Dashboard"}
          </button>
        </div>
        {showAutomated ? (
          <div>
            <div style={{ marginBottom: 16, fontWeight: "bold", color: "#45C081" }}>
              <span>Automated Dashboard (Beta)</span>
            </div>
            <AdminSocialsAutomated />
          </div>
        ) : (
          <>
            <h1 className={styles.heading}>
              Social Media Counter – Live Proof Bar for Follower & Metrics
            </h1>
            <p className={styles.text}>
              Boost trust & conversions with a dynamic bar that shows your social reach.
              Display total followers, likes, and video views across your channels – all in one smart, animated banner.
            </p>

            {showForm && (
              <Form className={styles.form} method="post" action="/auth/login">
                <label className={styles.label}>
                  <span>Enter your Shopify store domain</span>
                  <input
                    className={styles.input}
                    type="text"
                    name="shop"
                    placeholder="your-shop.myshopify.com"
                  />
                </label>
                <button className={styles.button} type="submit">
                  Connect your store
                </button>
              </Form>
            )}

            <ul className={styles.list}>
              <li>
                <strong>Animated Social Proof</strong>. Watch your numbers climb as customers visit – completely automated or manually controlled.
              </li>
              <li>
                <strong>Fully Customizable</strong>. Choose platforms, upload icons, and set how fast followers count up.
              </li>
              <li>
                <strong>Privacy Friendly</strong>. Stats update once daily – no trackers, no external scripts on the storefront.
              </li>
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
