import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface ContextMenuState {
  x: number;
  y: number;
  hasSelection: boolean;
}

export interface EditorContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
  onEnterDiffEdit: () => void;
  onConvertToLineSentences: () => void;
  onConvertToParagraphs: () => void;
}

/**
 * 编辑器右键菜单。提供"进入diff编辑"入口与选区格式转换
 * （转化为行句 / 转化为段落，与内置 diff 编辑器同一转换函数）。
 * 深色样式与顶部菜单一致（.pd-ctxmenu-*）。
 */
export function EditorContextMenu({
  menu,
  onClose,
  onEnterDiffEdit,
  onConvertToLineSentences,
  onConvertToParagraphs,
}: EditorContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  // 将菜单钳制在视口内
  useLayoutEffect(() => {
    if (!menu) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos({
      left: Math.max(4, Math.min(menu.x, window.innerWidth - rect.width - 4)),
      top: Math.max(4, Math.min(menu.y, window.innerHeight - rect.height - 4)),
    });
  }, [menu]);

  // 点击外部 / Escape 关闭
  useEffect(() => {
    if (!menu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return (
    <div
      ref={ref}
      className="pd-ctxmenu"
      style={{ left: pos.left, top: pos.top }}
    >
      <button
        className={`pd-ctxmenu-item${menu.hasSelection ? "" : " disabled"}`}
        disabled={!menu.hasSelection}
        onClick={() => {
          onEnterDiffEdit();
          onClose();
        }}
      >
        进入diff编辑
      </button>
      <button
        className={`pd-ctxmenu-item${menu.hasSelection ? "" : " disabled"}`}
        disabled={!menu.hasSelection}
        onClick={() => {
          onConvertToLineSentences();
          onClose();
        }}
      >
        转化为行句
      </button>
      <button
        className={`pd-ctxmenu-item${menu.hasSelection ? "" : " disabled"}`}
        disabled={!menu.hasSelection}
        onClick={() => {
          onConvertToParagraphs();
          onClose();
        }}
      >
        转化为段落
      </button>
    </div>
  );
}
