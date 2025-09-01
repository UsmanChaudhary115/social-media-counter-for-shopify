import type { LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";
import { Form, useLoaderData } from "@remix-run/react";

import styles from "./styles.module.css"; 
import InputToggle from "../../components/InputToggle";
import { useState } from "react";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: true }; // login-Funktion ist immer vorhanden
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();
  const [inputMode, setInputMode] = useState("manual"); 
  const [showError, setShowError] = useState(false);

  const handleToggle = (mode: "manual" | "api") => {
    setInputMode(mode);
    if (mode === "api" ) {
      setShowError(true);
    } else {
      setShowError(false);
    }
    // TODO: Save to DB via API/mutation
  };

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>
          Social Media Counter – Live Proof Bar for Follower & Metrics
        </h1>
        <p className={styles.text}>
          Boost trust & conversions with a dynamic bar that shows your social reach.
          Display total followers, likes, and video views across your channels – all in one smart, animated banner.
        </p>

        <InputToggle value={inputMode} onChange={handleToggle} disabled={inputMode === "api"} />
        {showError && (
          <div style={{ color: "red", marginBottom: 16 }}>
            API Mode requires a connected account. Please connect or switch back to Manual.
          </div>
        )}

        {/* Example metric inputs */}
        <form>
          <div>
            <label>Followers</label>
            <input type="number" disabled={inputMode === "api"} placeholder="Followers" />
          </div>
          <div>
            <label>Likes</label>
            <input type="number" disabled={inputMode === "api"} placeholder="Likes" />
          </div>
          <div>
            <label>Posts</label>
            <input type="number" disabled={inputMode === "api"} placeholder="Posts" />
          </div>
          <div>
            <label>Views</label>
            <input type="number" disabled={inputMode === "api"} placeholder="Views" />
          </div>
          {/* Other editable fields go here */}
        </form>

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
      </div>
    </div>
  );
}
