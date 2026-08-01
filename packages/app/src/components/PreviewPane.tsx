import { useEffect, useRef, useState, useCallback } from "react";
import type { EditorState } from "@codemirror/state";
import { invoke } from "@tauri-apps/api/core";
import { renderPreview, type CitationRenderer } from "@pandown/editor";
import { previewCss } from "../styles/preview-css.ts";

export type PreviewMode = "live" | "pandoc";

interface PreviewPaneProps {
  state: EditorState;
  citationRenderer?: CitationRenderer | null;
  bibliographyPath?: string;
  cslPath?: string;
}

export function PreviewPane({
  state,
  citationRenderer,
  bibliographyPath,
  cslPath,
}: PreviewPaneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const shadowRootRef = useRef<ShadowRoot | null>(null);
  const [mode, setMode] = useState<PreviewMode>("live");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Initialise shadow root once. */
  useEffect(() => {
    if (hostRef.current && !shadowRootRef.current) {
      shadowRootRef.current = hostRef.current.attachShadow({ mode: "open" });
    }
  }, []);

  /** Write HTML into the shadow root — no iframe, no flash. */
  const writePreview = useCallback((html: string) => {
    const root = shadowRootRef.current;
    if (!root) return;
    root.innerHTML = html;
  }, []);

  // Live mode: debounced render via markdown-it
  useEffect(() => {
    if (mode !== "live") return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      try {
        writePreview(renderPreview(state, previewCss, citationRenderer));
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    }, 80);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [state, mode, writePreview, citationRenderer]);

  // Pandoc mode: manual only — invoked by button click
  const doPandocRender = useCallback(async () => {
    setLoading(true);
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown: state.doc.toString(),
        css: previewCss,
        bibliography: bibliographyPath || null,
        csl: cslPath || null,
      });
      writePreview(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, [state, writePreview, bibliographyPath, cslPath]);

  const toggleMode = useCallback(() => {
    setMode((m) => (m === "live" ? "pandoc" : "live"));
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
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
        <span>{loading ? "转换中…" : mode === "live" ? "实时预览" : "pandoc预览"}</span>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          {mode === "pandoc" && (
            <button
              onClick={doPandocRender}
              disabled={loading}
              title="刷新 pandoc 预览"
              style={{
                border: "1px solid var(--border-default)",
                background: "var(--bg-surface)",
                borderRadius: "4px",
                padding: "2px 6px",
                cursor: "pointer",
                fontSize: "11px",
                lineHeight: 1,
              }}
            >
              ↻
            </button>
          )}
          <button
            onClick={() => {
              if (mode === "live") {
                setMode("pandoc");
                doPandocRender();
              } else {
                toggleMode();
              }
            }}
            disabled={loading}
            style={{
              border: "1px solid var(--border-default)",
              background: "var(--bg-surface)",
              borderRadius: "4px",
              padding: "2px 10px",
              cursor: "pointer",
              fontSize: "11px",
            }}
          >
            {mode === "live" ? "pandoc预览" : "实时预览"}
          </button>
        </div>
      </div>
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
            {error}
          </div>
        ) : (
          <div
            ref={hostRef}
            style={{ width: "100%", height: "100%", overflow: "auto" }}
          />
        )}
      </div>
    </div>
  );
}
