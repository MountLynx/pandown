import { useEffect, useRef, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";

interface PreviewPaneProps {
  markdown: string;
  customCss?: string;
}

export function PreviewPane({ markdown, customCss }: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const render = useCallback(async () => {
    if (!markdown.trim()) {
      setHtml("<html><body><p style='color:#999'>Empty document</p></body></html>");
      return;
    }
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown,
        css: customCss ?? null,
      });
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [markdown, customCss]);

  // Debounced render
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(render, 500);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [render]);

  if (error) {
    return (
      <div
        style={{
          padding: "24px",
          color: "#D32F2F",
          fontSize: "14px",
          fontFamily: "monospace",
          whiteSpace: "pre-wrap",
        }}
      >
        Pandoc Error:
        {error}
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      srcDoc={html}
      style={{ width: "100%", height: "100%", border: "none" }}
      sandbox="allow-scripts"
    />
  );
}
