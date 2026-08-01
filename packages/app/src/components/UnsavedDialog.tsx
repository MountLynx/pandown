import type { CSSProperties } from "react";

export type CloseChoice = "save" | "discard" | "cancel";

interface UnsavedDialogProps {
  onChoose: (choice: CloseChoice) => void;
}

const buttonStyle: CSSProperties = {
  padding: "4px 14px",
  border: "1px solid var(--border-default)",
  borderRadius: 4,
  fontSize: 12,
  cursor: "pointer",
  background: "var(--bg-surface)",
};

export function UnsavedDialog({ onChoose }: UnsavedDialogProps) {
  return (
    <div className="pandown-settings-overlay">
      <div className="pandown-settings-panel" style={{ width: 420 }}>
        <div className="pandown-settings-header">
          <span className="pandown-settings-title">未保存的更改</span>
        </div>
        <div
          style={{
            padding: "16px 20px",
            fontSize: 13,
            color: "var(--text-body)",
            lineHeight: 1.6,
          }}
        >
          当前文档有未保存的修改，要保存后再关闭吗？
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            padding: "0 20px 16px",
          }}
        >
          <button style={buttonStyle} onClick={() => onChoose("cancel")}>
            取消
          </button>
          <button style={buttonStyle} onClick={() => onChoose("discard")}>
            不保存
          </button>
          <button
            style={{ ...buttonStyle, color: "var(--danger, #e5484d)" }}
            onClick={() => onChoose("save")}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
