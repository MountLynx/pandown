import { useCallback, useEffect, useRef, type RefObject } from "react";
import { isMappingFresh, type LineMappedElement } from "./preview-scroll-sync.ts";
import {
  buildSelectionRanges,
  lineRangeToElements,
  type SourceSelectionSegment,
} from "./selection-map.ts";
import type { CitationRenderer } from "@pandown/editor";

/** CSS.highlights 注册名；preview-css.ts 里的 ::highlight 规则对应。 */
export const SELECTION_HIGHLIGHT_NAME = "pandown-selection-map";

/** 降级路径的整行高亮色：比专注模式的 `--focus-highlight` 更深，与编辑器
 *  `.cm-selectionBackground`（#D4E2F5）一致，两者同时开启时可区分。 */
const SELECTION_HIGHLIGHT = "var(--selection-highlight)";

export interface SelectionHighlightSyncOptions {
  /** 是否启用（设置开关 + 实时预览）。 */
  enabled: boolean;
  /** 编辑区选区的逐行列区间；null = 折叠选区或未启用。 */
  selection: SourceSelectionSegment[] | null;
  mappedRef: RefObject<LineMappedElement[]>;
  /** 引用渲染器（与预览一致，缺省时引用按原样输出）。 */
  citationRenderer?: CitationRenderer | null;
}

/**
 * 选区联动强调（预览侧，仅编辑区 → 预览方向）：编辑区选中文字 → 预览对应
 * 文字高亮（纯文本行精确到字符，复杂行整行）。预览侧只是视觉强调，不产生
 * 真实选区。返回 apply 供渲染完成后重应用高亮（innerHTML 重建会重置
 * CSS.highlights 引用的文本节点）。
 */
export function useSelectionHighlightSync({
  enabled,
  selection,
  mappedRef,
  citationRenderer,
}: SelectionHighlightSyncOptions): { apply: () => void } {
  const highlightedRef = useRef<HTMLElement[]>([]);

  const apply = useCallback(() => {
    // 清除上一轮：降级路径的行内样式 + CSS.highlights 注册
    for (const el of highlightedRef.current) {
      el.style.backgroundColor = "";
    }
    highlightedRef.current = [];
    clearCustomHighlights();
    if (!enabled || !selection) return;
    const mapped = mappedRef.current;
    if (!isMappingFresh(mapped)) return;
    if (typeof CSS !== "undefined" && CSS.highlights) {
      // 字符级：渲染验证精确到列区间，验证失败的行整行；不改 DOM
      const ranges = buildSelectionRanges(mapped, selection, citationRenderer);
      if (ranges.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (CSS.highlights as any).set(
          SELECTION_HIGHLIGHT_NAME,
          new Highlight(...(ranges as unknown as AbstractRange[])),
        );
      }
    } else {
      // 降级（无 Custom Highlight API）：整行行内样式
      const fromLine = Math.min(...selection.map((s) => s.line));
      const toLine = Math.max(...selection.map((s) => s.line));
      const els = lineRangeToElements(mapped, fromLine, toLine);
      for (const el of els) el.style.backgroundColor = SELECTION_HIGHLIGHT;
      highlightedRef.current = els;
    }
  }, [enabled, selection, mappedRef, citationRenderer]);

  // 编辑区选区变化 / 开关变化时应用或清除
  useEffect(() => {
    apply();
  }, [apply]);

  // 卸载时清掉全局注册的高亮
  useEffect(() => {
    return () => {
      clearCustomHighlights();
    };
  }, []);

  return { apply };
}

/** 清除 CSS.highlights 注册（API 不可用时为空操作）。 */
function clearCustomHighlights(): void {
  if (typeof CSS !== "undefined" && CSS.highlights) {
    try {
      CSS.highlights.delete(SELECTION_HIGHLIGHT_NAME);
    } catch {
      // 忽略：删除不存在的注册名
    }
  }
}
