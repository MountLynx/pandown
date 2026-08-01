interface StatusBarProps {
  mode: "wysiwyg" | "split";
  onToggleMode: () => void;
  cursorLine: number;
  cursorCol: number;
  wordCount: number;
  hint?: string | null;
}

export function StatusBar({
  mode,
  onToggleMode,
  cursorLine,
  cursorCol,
  wordCount,
  hint,
}: StatusBarProps) {
  return (
    <div className="pandown-statusbar">
      <div className="pandown-statusbar-left">
        <span>Ln {cursorLine}, Col {cursorCol}</span>
        <span>{wordCount} words</span>
        {hint && <span style={{ color: "var(--text-secondary)" }}>{hint}</span>}
      </div>
      <div className="pandown-statusbar-right">
        <button className="pandown-statusbar-btn" onClick={onToggleMode}>
          {mode === "wysiwyg" ? "编辑" : "分屏"}
        </button>
      </div>
    </div>
  );
}
