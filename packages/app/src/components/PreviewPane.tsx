import { useEffect, useRef, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";

export type PreviewRefreshMode = "manual" | "debounced";

/** Module-level refresh mode (set from SettingsPanel). */
let _refreshMode: PreviewRefreshMode = "debounced";

export function setPreviewRefreshMode(mode: PreviewRefreshMode): void {
  _refreshMode = mode;
}

export function getPreviewRefreshMode(): PreviewRefreshMode {
  return _refreshMode;
}

interface PreviewPaneProps {
  markdown: string;
  customCss?: string;
  /** Override module-level setting for this instance. */
  refreshMode?: PreviewRefreshMode;
}

export function PreviewPane({ markdown, customCss, refreshMode }: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latestMdRef = useRef(markdown);

  const mode = refreshMode ?? _refreshMode;
  latestMdRef.current = markdown;

  const doRender = useCallback(async (md: string) => {
    if (!md.trim()) {
      setHtml("<html><body><p style='color:#999'>Empty document</p></body></html>");
      setError(null);
      return;
    }
    setLoading(true);
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown: md,
        css: customCss ?? null,
      });
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, [customCss]);

  // Debounced auto-refresh when in debounced mode
  const prevMdRef = useRef(markdown);
  if (mode === "debounced" && markdown !== prevMdRef.current) {
    prevMdRef.current = markdown;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => doRender(markdown), 800);
  }

  // Initial render on mount
  useEffect(() => {
    doRender(markdown);
  }, []); // only on mount

  const handleRefresh = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    doRender(latestMdRef.current);
  }, [doRender]);

  const hasContent = html && !error;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Toolbar row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "4px 8px",
          borderBottom: "1px solid var(--border-default)",
          fontSize: "11px",
          color: "var(--text-secondary)",
          flexShrink: 0,
          background: "var(--bg-surface-muted)",
        }}
      >
        <span>
          {loading ? "转换中…" : mode === "manual" ? "手动刷新" : "自动刷新"}
        </span>
        <button
          onClick={handleRefresh}
          disabled={loading}
          style={{
            border: "1px solid var(--border-default)",
            background: "var(--bg-surface)",
            borderRadius: "4px",
            padding: "2px 10px",
            cursor: "pointer",
            fontSize: "11px",
            color: loading ? "var(--text-muted)" : "var(--text-secondary)",
            display: "flex",
            alignItems: "center",
            gap: "4px",
          }}
          title="刷新预览"
        >
          {loading ? "⟳" : "↻"} 刷新
        </button>
      </div>

      {/* Preview area */}
      <div style={{ flex: 1, overflow: "auto", position: "relative" }}>
        {error ? (
          <div
            style={{
              padding: "16px",
              color: "#D32F2F",
              fontSize: "13px",
              fontFamily: "var(--font-mono)",
              whiteSpace: "pre-wrap",
            }}
          >
            Pandoc Error:
            {error}
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            srcDoc={html}
            style={{ width: "100%", height: "100%", border: "none" }}
            sandbox="allow-scripts"
          />
        )}
      </div>
    </div>
  );
}
