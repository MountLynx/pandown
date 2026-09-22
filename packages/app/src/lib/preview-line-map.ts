import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * 专注模式的高亮色：引用 app 侧 editor.css 的 `--focus-highlight` 变量
 * （与内置 diff 工具的 `.cursor-highlight-line` 统一）。自定义属性可穿透
 * shadow DOM，内联样式在宿主文档继承 :root 变量。
 */
export const FOCUS_HIGHLIGHT = "var(--focus-highlight)";

/**
 * 默认光标行标记：块左缘 3px accent 竖条。用 box-shadow 而非 background，
 * 与选区联动强调的 `backgroundColor` 属性正交，互不覆盖；inset 阴影不参与
 * 布局，不会引起回流或位移。
 */
export const CURSOR_MARKER = "inset 3px 0 0 0 var(--cursor-marker)";

/**
 * 预览 ↔ 源码行映射（基于 renderPreview 的 includeLineData 注入）。
 *
 * 预览 HTML 中每个块级元素带有 `data-line`（1 基源行号）与 `data-lines`
 * （源行数）。渲染完成后收集一次映射数组，供光标行标记 / 专注模式 /
 * 选区联动强调定位（二分查找，O(log n)）。
 */

export interface LineMappedElement {
  /** 块在源码中的起始行（1 基）。 */
  line: number;
  /** 块占用的源行数（data-lines）。 */
  blockLines: number;
  /** 预览中的块级元素。 */
  element: Element;
}

/** 渲染完成后收集一次 `[data-line]` 元素，按行号升序返回。 */
export function collectMappedElements(root: ParentNode): LineMappedElement[] {
  const result: LineMappedElement[] = [];
  root.querySelectorAll("[data-line]").forEach((element) => {
    const line = Number(element.getAttribute("data-line"));
    if (!Number.isFinite(line)) return;
    const blockLines =
      Number(element.getAttribute("data-lines")) > 0
        ? Number(element.getAttribute("data-lines"))
        : 1;
    result.push({ line, blockLines, element });
  });
  result.sort((a, b) => a.line - b.line);
  return result;
}

/** 返回映射数组中最后一个 `line <= target` 的索引；无则 -1。 */
function lastIndexAtOrBefore(mapped: LineMappedElement[], line: number): number {
  let lo = 0;
  let hi = mapped.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (mapped[mid].line <= line) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

/**
 * 返回光标行所在块（最后一个起始行 ≤ line 的块）；行号在首块之前时
 * 回退到第一个块。光标行标记、专注模式高亮与选区联动定位共用。
 */
export function findMappedElement(
  mapped: LineMappedElement[],
  line: number,
): LineMappedElement | null {
  if (mapped.length === 0) return null;
  const idx = lastIndexAtOrBefore(mapped, line);
  return idx === -1 ? mapped[0] : mapped[idx];
}

/**
 * 映射是否属于当前渲染：innerHTML 重建后旧元素全部脱离 DOM，因此只需检查
 * 末元素的连接状态（O(1)）。防抖窗口内定位时旧映射会给出脱离的元素。
 */
export function isMappingFresh(mapped: LineMappedElement[]): boolean {
  return mapped.length > 0 && mapped[mapped.length - 1].element.isConnected;
}

export interface CursorMarkerSyncOptions {
  /** 实时预览（pandoc 预览无行映射，关闭并清除标记）。 */
  live: boolean;
  /** 专注模式：整块背景高亮替代默认竖条（高亮本身已携带位置信息）。 */
  focusMode: boolean;
  /** 编辑区光标所在行（1 基）。 */
  cursorLine: number;
  mappedRef: RefObject<LineMappedElement[]>;
}

function clearMarker(element: HTMLElement | null): void {
  if (!element) return;
  element.style.backgroundColor = "";
  element.style.boxShadow = "";
}

/**
 * 预览侧光标行标记（编辑区 → 预览单向，只改样式、绝不滚动——预览滚动位置
 * 完全由用户掌控）：光标行变化时在预览对应块上标记位置——默认左缘竖条，
 * 专注模式下整块背景高亮。返回 apply 供渲染完成后重应用（innerHTML 重建
 * 会抹掉内联样式）。离开实时模式时清除标记。
 */
export function useCursorMarkerSync({
  live,
  focusMode,
  cursorLine,
  mappedRef,
}: CursorMarkerSyncOptions): { apply: () => void } {
  const markedRef = useRef<HTMLElement | null>(null);

  const apply = useCallback(() => {
    if (!live) {
      clearMarker(markedRef.current);
      markedRef.current = null;
      return;
    }
    const mapped = mappedRef.current;
    if (!isMappingFresh(mapped)) return;

    const block = findMappedElement(mapped, cursorLine);
    const nextEl = (block ? block.element : null) as HTMLElement | null;
    if (markedRef.current !== nextEl) {
      clearMarker(markedRef.current);
      markedRef.current = nextEl;
    }
    const el = markedRef.current;
    if (!el) return;
    // 两种样式都显式赋值：同一元素在专注开关切换时原地换样式
    el.style.backgroundColor = focusMode ? FOCUS_HIGHLIGHT : "";
    el.style.boxShadow = focusMode ? "" : CURSOR_MARKER;
  }, [live, focusMode, cursorLine, mappedRef]);

  // 光标行变化 / 模式切换时应用或清除
  useEffect(() => {
    apply();
  }, [apply]);

  // 卸载时清掉最后一个标记（innerHTML 重建由 apply 重应用负责）
  useEffect(() => {
    return () => {
      clearMarker(markedRef.current);
      markedRef.current = null;
    };
  }, []);

  return { apply };
}
