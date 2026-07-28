import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";

interface CssEditorProps {
  css: string;
  onChange: (css: string) => void;
  open: boolean;
  onClose: () => void;
}

export function CssEditor({ css, onChange, open, onClose }: CssEditorProps) {
  const [value, setValue] = useState(css);

  useEffect(() => {
    setValue(css);
  }, [css, open]);

  const handleApply = useCallback(() => {
    onChange(value);
    onClose();
  }, [value, onChange, onClose]);

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.3)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
    >
      <div
        style={{
          background: "white",
          borderRadius: "8px",
          padding: "24px",
          width: "600px",
          height: "500px",
          boxShadow: "0 4px 24px rgba(0,0,0,0.15)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <h3 style={{ margin: "0 0 12px", fontSize: "16px", fontWeight: 600 }}>
          Preview CSS
        </h3>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          style={{
            flex: 1,
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: "13px",
            padding: "12px",
            border: "1px solid #EEE",
            borderRadius: "4px",
            resize: "none",
            outline: "none",
          }}
          spellCheck={false}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: "8px",
            marginTop: "12px",
          }}
        >
          <button
            onClick={onClose}
            style={{
              border: "1px solid #DDD",
              background: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: "pointer",
              fontSize: "13px",
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleApply}
            style={{
              border: "none",
              background: "#1A6FB5",
              color: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
