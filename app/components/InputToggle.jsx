import React from "react";
export default function InputToggle({ value, onChange, disabled }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ marginRight: 16 }}>
        <input
          type="radio"
          name="input_mode"
          value="manual"
          checked={value === "manual"}
          onChange={() => onChange("manual")}
          disabled={disabled}
        />
        Manual Entry
      </label>
      <label>
        <input
          type="radio"
          name="input_mode"
          value="api"
          checked={value === "api"}
          onChange={() => onChange("api")}
          disabled={disabled}
        />
        API Mode
      </label>
    </div>
  );
}
