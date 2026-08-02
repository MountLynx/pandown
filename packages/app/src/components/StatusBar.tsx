import type { Eol } from "../lib/eol.ts";

interface StatusBarProps {
  mode: "wysiwyg" | "split";
  onToggleMode: () => void;
  cursorLine: number;
  cursorCol: number;
  wordCount: number;
  hint?: string | null;
  fileEol?: Eol;
  onToggleEol?: () => void;
}

export function StatusBar({
  mode,
  onToggleMode,
  cursorLine,
  cursorCol,
  wordCount,
  hint,
  fileEol = "lf",
  onToggleEol,
}: StatusBarProps) {
  return (
    <div className="pandown-statusbar">
      <div className="pandown-statusbar-left">
        <span>Ln {cursorLine}, Col {cursorCol}</span>
        <span>{wordCount} words</span>
        {hint && <span style={{ color: "var(--text-secondary)" }}>{hint}</span>}
      </div>
      <div className="pandown-statusbar-right">
        {onToggleEol && (
          <button
            className="pandown-statusbar-btn"
            onClick={onToggleEol}
            title="切换行尾（LF / CRLF）"
          >
            {fileEol === "lf" ? "LF" : "CRLF"}
          </button>
        )}
        <button className="pandown-statusbar-btn" onClick={onToggleMode}>
          {mode === "wysiwyg" ? "编辑" : "分屏"}
        </button>
      </div>
    </div>
  );
}
