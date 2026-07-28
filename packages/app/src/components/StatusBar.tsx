interface StatusBarProps {
  mode: "wysiwyg" | "split";
  onToggleMode: () => void;
  cursorLine: number;
  cursorCol: number;
  wordCount: number;
}

export function StatusBar({
  mode,
  onToggleMode,
  cursorLine,
  cursorCol,
  wordCount,
}: StatusBarProps) {
  return (
    <div
      style={{
        height: "var(--pandown-statusbar-height)",
        borderTop: "1px solid var(--pandown-border)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 12px",
        fontSize: "12px",
        color: "var(--pandown-text-muted)",
        background: "var(--pandown-surface)",
        userSelect: "none",
      }}
    >
      <div style={{ display: "flex", gap: "16px" }}>
        <span>Ln {cursorLine}, Col {cursorCol}</span>
        <span>{wordCount} words</span>
      </div>
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <button
          onClick={onToggleMode}
          style={{
            border: "1px solid var(--pandown-border)",
            background: "transparent",
            borderRadius: "3px",
            padding: "1px 8px",
            cursor: "pointer",
            fontSize: "12px",
            color: "var(--pandown-text-muted)",
          }}
        >
          {mode === "wysiwyg" ? "WYSIWYG" : "Split Preview"}
        </button>
      </div>
    </div>
  );
}
