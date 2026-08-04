import { useEffect, useRef, useState } from "react";
import { DiffEditor } from "./DiffEditorPanel.tsx";
import { mergeToParagraphs, processText } from "./textProcessor.ts";

export type ParagraphStyle = "line" | "paragraph";

export interface DiffEditModalProps {
  /** 主编辑器中被选中的原文 */
  initialText: string;
  open: boolean;
  onCancel: () => void;
  /** 确认：以指定段落样式替换选中区域 */
  onConfirm: (text: string, style: ParagraphStyle) => void;
  /** 行距（与主编辑区一致，透传给双栏编辑器）。 */
  lineSpacing?: number;
}

/**
 * Diff 编辑弹窗：左栏"原文"，右栏"改后"。
 * 右上角提供"段落样式"下拉（行句/段落，默认行句）+ "确认"按钮；
 * 确认后退出弹窗并用右栏文本（按所选样式合并）替换主编辑器选中文字。
 */
export function DiffEditModal({
  initialText,
  open,
  onCancel,
  onConfirm,
  lineSpacing = 1.5,
}: DiffEditModalProps) {
  const [rightText, setRightText] = useState(initialText);
  const [style, setStyle] = useState<ParagraphStyle>("line");
  const rightTextRef = useRef(initialText);
  rightTextRef.current = rightText;

  // 每次打开时重置右栏文本（自动行句化，与左栏原文形成转换差异）与样式
  useEffect(() => {
    if (open) {
      setRightText(processText(initialText));
      setStyle("line");
    }
  }, [open, initialText]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const handleConfirm = () => {
    const text =
      style === "paragraph" ? mergeToParagraphs(rightText) : rightText;
    onConfirm(text, style);
  };

  return (
    <div className="pd-diff-overlay" onMouseDown={onCancel}>
      <div
        className="pd-diff-modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pd-diff-modal-header">
          <span className="pd-diff-modal-title">Diff 编辑</span>
          <div className="pd-diff-modal-actions">
            <label className="pd-diff-style-label">
              段落样式:
              <select
                className="pd-diff-select"
                value={style}
                onChange={(e) => setStyle(e.target.value as ParagraphStyle)}
              >
                <option value="line">行句</option>
                <option value="paragraph">段落</option>
              </select>
            </label>
            <button className="pd-diff-confirm" onClick={handleConfirm}>
              确认
            </button>
            <button className="pd-diff-cancel" onClick={onCancel}>
              ✕
            </button>
          </div>
        </div>

        <div className="pd-diff-modal-body">
          <DiffEditor
            initialText={initialText}
            rightInitialText={processText(initialText)}
            onTextChange={setRightText}
            lineSpacing={lineSpacing}
          />
        </div>
      </div>
    </div>
  );
}
