import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";

interface ExportProfile {
  id: string;
  label: string;
  format: string;
  extension: string;
  options: string[];
  template?: string;
  csl?: string;
}

interface ExportDialogProps {
  markdown: string;
  open: boolean;
  onClose: () => void;
  bibliography?: string;
  csl?: string;
}

export function ExportDialog({
  markdown,
  open,
  onClose,
  bibliography,
  csl,
}: ExportDialogProps) {
  const [profiles, setProfiles] = useState<ExportProfile[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    invoke<ExportProfile[]>("default_export_profiles").then(setProfiles).catch(
      (error) => {
        console.error("[export] failed to load export profiles", error);
      },
    );
  }, []);

  // Auto-select the first profile when profiles load
  useEffect(() => {
    if (profiles.length > 0 && !selected) {
      setSelected(profiles[0].id);
    }
  }, [profiles, selected]);

  const handleExport = useCallback(async () => {
    if (!selected) return;
    setExporting(true);
    setError(null);
    try {
      const profile = profiles.find((p) => p.id === selected)!;
      const filePath = await save({
        filters: [{ name: profile.label, extensions: [profile.extension.slice(1)] }],
      });
      if (!filePath) {
        setExporting(false);
        return;
      }
      const output = await invoke<string>("export_document", {
        markdown,
        profile,
        outputPath: filePath,
        bibliography: bibliography || null,
        csl: csl || null,
      });
      setResult(output);
    } catch (e) {
      setError(String(e));
    }
    setExporting(false);
  }, [selected, profiles, markdown, bibliography, csl]);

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
      onClick={onClose}
    >
      <div
        style={{
          background: "white",
          borderRadius: "8px",
          padding: "24px",
          minWidth: "360px",
          maxWidth: "480px",
          boxShadow: "0 4px 24px rgba(0,0,0,0.15)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ margin: "0 0 16px", fontSize: "16px", fontWeight: 600 }}>
          Export Document
        </h3>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
          {profiles.map((p) => (
            <label
              key={p.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 12px",
                border: selected === p.id ? "1px solid #1A6FB5" : "1px solid #EEE",
                borderRadius: "4px",
                cursor: "pointer",
                background: selected === p.id ? "#E8F0FE" : "transparent",
              }}
            >
              <input
                type="radio"
                name="export-profile"
                value={p.id}
                checked={selected === p.id}
                onChange={() => setSelected(p.id)}
              />
              <span style={{ fontSize: "14px", fontWeight: 500 }}>{p.label}</span>
              <span style={{ fontSize: "12px", color: "#999", marginLeft: "auto" }}>
                {p.extension}
              </span>
            </label>
          ))}
        </div>

        {error && (
          <div style={{ color: "#D32F2F", fontSize: "13px", marginBottom: "12px" }}>
            {error}
          </div>
        )}
        {result && (
          <div style={{ color: "#2E7D32", fontSize: "13px", marginBottom: "12px" }}>
            Exported to: {result}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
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
            onClick={handleExport}
            disabled={!selected || exporting}
            style={{
              border: "none",
              background: !selected || exporting ? "#CCC" : "#1A6FB5",
              color: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: !selected || exporting ? "default" : "pointer",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
