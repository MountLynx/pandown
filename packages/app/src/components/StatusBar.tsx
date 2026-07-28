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
    <div className="pandown-statusbar">
      <div className="pandown-statusbar-left">
        <span>Ln {cursorLine}, Col {cursorCol}</span>
        <span>{wordCount} words</span>
      </div>
      <div className="pandown-statusbar-right">
        <button className="pandown-statusbar-btn" onClick={onToggleMode}>
          {mode === "wysiwyg" ? "WYSIWYG" : "分屏预览"}
        </button>
      </div>
    </div>
  );
}
