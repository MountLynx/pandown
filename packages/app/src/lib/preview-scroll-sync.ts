import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { EditorView } from "@codemirror/view";

/**
 * 专注模式/选区联动的高亮色：引用 app 侧 editor.css 的 `--focus-highlight`
 * 变量（与内置 diff 工具的 `.cursor-highlight-line` 统一）。自定义属性可穿透
 * shadow DOM，内联样式在宿主文档继承 :root 变量。
 */
export const FOCUS_HIGHLIGHT = "var(--focus-highlight)";

/**
 * 编辑区 ↔ 实时预览滚动同步（基于 renderPreview 的 includeLineData 注入）。
 *
 * 预览 HTML 中每个块级元素带有 `data-line`（1 基源行号）与 `data-lines`
 * （源行数）。渲染完成后收集一次映射数组；滚动事件里做二分查找（O(log n)）
 * 与块内按源行比例插值，避免每次滚动/按键的 O(n) 全量扫描。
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
 * 回退到第一个块。专注模式高亮与预览定位用。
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
 * 编辑区视口顶行 → 预览滚动目标。
 *
 * 找到最后一个起始行 ≤ 源行的块，块内按 (源行 - 块起始) / 块行数 插值到
 * 元素高度上。目标行在首块之前返回 0（顶部）；超出末块返回末块底部。
 *
 * @param getTop / @param getHeight 返回元素在滚动容器内容流中的偏移/高度
 * （注入回调以便 jsdom 单测与真实布局解耦）。
 */
export function lineToPreviewScrollTop(
  mapped: LineMappedElement[],
  line: number,
  getTop: (el: Element) => number,
  getHeight: (el: Element) => number,
): number | null {
  if (mapped.length === 0) return null;
  const idx = lastIndexAtOrBefore(mapped, line);
  if (idx === -1) return 0;
  const el = mapped[idx];
  if (idx === mapped.length - 1 && line > el.line + el.blockLines - 1) {
    return getTop(el.element) + getHeight(el.element);
  }
  const fraction =
    el.blockLines > 1 ? (line - el.line) / (el.blockLines - 1) : 0;
  const clamped = Math.min(1, Math.max(0, fraction));
  return getTop(el.element) + clamped * getHeight(el.element);
}

/**
 * 预览滚动位置 → 目标源行（编辑区把该行滚到视口顶）。
 *
 * 找内容偏移 ≤ scrollTop 的最后一个块，块内按滚动位置占元素高度的比例
 * 反插值出行号（钳制在块内）。
 */
export function previewScrollTopToLine(
  mapped: LineMappedElement[],
  scrollTop: number,
  getTop: (el: Element) => number,
  getHeight: (el: Element) => number,
): number | null {
  if (mapped.length === 0) return null;
  let lo = 0;
  let hi = mapped.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (getTop(mapped[mid].element) <= scrollTop) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx === -1) return mapped[0].line;
  const el = mapped[idx];
  const top = getTop(el.element);
  const height = getHeight(el.element);
  if (height <= 0) return el.line;
  const fraction = (scrollTop - top) / height;
  const offset = Math.round(fraction * (el.blockLines - 1));
  return el.line + Math.min(el.blockLines - 1, Math.max(0, offset));
}

/** 元素在滚动容器内容流中的偏移（跨 shadow DOM 边界可用）。 */
function contentOffset(container: Element, el: Element): number {
  const cRect = container.getBoundingClientRect();
  const eRect = el.getBoundingClientRect();
  return eRect.top - cRect.top + container.scrollTop;
}

/** 编辑区视口顶部的源行号。 */
function viewportTopLine(view: EditorView): number {
  const block = view.elementAtHeight(view.scrollDOM.scrollTop);
  return view.state.doc.lineAt(block.from).number;
}

export interface PreviewScrollSyncOptions {
  view: EditorView | null;
  /** 是否启用（实时模式 + 用户开关）。专注模式只负责高亮（useFocusModeSync），
   * 不参与滚动，因此无需在此让位——位置始终由同步滚动维护。 */
  enabled: boolean;
  /** 预览滚动容器（shadow host）。 */
  containerRef: RefObject<HTMLElement | null>;
  /** 每次渲染后由调用方更新的映射数组。 */
  mappedRef: RefObject<LineMappedElement[]>;
}

/**
 * 映射是否属于当前渲染：innerHTML 重建后旧元素全部脱离 DOM，因此只需检查
 * 末元素的连接状态（O(1)）。防抖窗口内滚动时旧映射会给出全 0 的几何信息。
 */
export function isMappingFresh(mapped: LineMappedElement[]): boolean {
  return mapped.length > 0 && mapped[mapped.length - 1].element.isConnected;
}

/**
 * 双向绑定编辑区与预览的滚动；返回 alignFromEditor，供渲染完成/开关打开时
 * 把预览对齐到编辑区当前视口。isSyncing 防回环（rAF 释放）。
 */
export function usePreviewScrollSync({
  view,
  enabled,
  containerRef,
  mappedRef,
}: PreviewScrollSyncOptions): { alignFromEditor: () => void } {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const alignFromEditor = useCallback(() => {
    const container = containerRef.current;
    if (!view || !container || !enabledRef.current) return;
    const mapped = mappedRef.current;
    if (!isMappingFresh(mapped)) return;
    const target = lineToPreviewScrollTop(
      mapped,
      viewportTopLine(view),
      (el) => contentOffset(container, el),
      (el) => el.getBoundingClientRect().height,
    );
    if (target != null) container.scrollTop = target;
  }, [view, containerRef, mappedRef]);

  useEffect(() => {
    if (!enabled || !view) return;
    const container = containerRef.current;
    if (!container) return;

    let isSyncing = false;
    const release = () => {
      requestAnimationFrame(() => {
        isSyncing = false;
      });
    };
    const getTop = (el: Element) => contentOffset(container, el);
    const getHeight = (el: Element) => el.getBoundingClientRect().height;

    const onEditorScroll = () => {
      if (isSyncing) return;
      const mapped = mappedRef.current;
      if (!isMappingFresh(mapped)) return;
      const target = lineToPreviewScrollTop(
        mapped,
        viewportTopLine(view),
        getTop,
        getHeight,
      );
      if (target == null) return;
      isSyncing = true;
      container.scrollTop = target;
      release();
    };

    const onPreviewScroll = () => {
      if (isSyncing) return;
      const mapped = mappedRef.current;
      if (!isMappingFresh(mapped)) return;
      const line = previewScrollTopToLine(
        mapped,
        container.scrollTop,
        getTop,
        getHeight,
      );
      if (line == null) return;
      const doc = view.state.doc;
      if (line < 1 || line > doc.lines) return;
      const target = view.lineBlockAt(doc.line(line).from).top;
      isSyncing = true;
      view.scrollDOM.scrollTop = target;
      release();
    };

    view.scrollDOM.addEventListener("scroll", onEditorScroll, {
      passive: true,
    });
    container.addEventListener("scroll", onPreviewScroll, { passive: true });
    return () => {
      view.scrollDOM.removeEventListener("scroll", onEditorScroll);
      container.removeEventListener("scroll", onPreviewScroll);
    };
    // 映射数组与 ref 均稳定；仅在启用状态或视图变化时重建监听
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, view, containerRef]);

  return { alignFromEditor };
}

export interface FocusModeSyncOptions {
  /** 是否启用（专注模式开关 + 实时预览）。 */
  enabled: boolean;
  /** 编辑区光标所在行（1 基）。 */
  cursorLine: number;
  mappedRef: RefObject<LineMappedElement[]>;
}

/**
 * 专注模式：光标行变化（或开启）时高亮预览中对应的块（段落级强调）。
 * 只改样式、不滚动——预览滚动位置完全由同步滚动负责，避免两套锚点争夺
 * 同一 scrollTop。返回 alignToCursor 供渲染完成后重新应用高亮（innerHTML
 * 重建会抹掉内联样式）。关闭时清除高亮。
 */
export function useFocusModeSync({
  enabled,
  cursorLine,
  mappedRef,
}: FocusModeSyncOptions): { alignToCursor: () => void } {
  const highlightedRef = useRef<HTMLElement | null>(null);

  const alignToCursor = useCallback(() => {
    if (!enabled) {
      if (highlightedRef.current) {
        highlightedRef.current.style.backgroundColor = "";
        highlightedRef.current = null;
      }
      return;
    }
    const mapped = mappedRef.current;
    if (!isMappingFresh(mapped)) return;

    // 段落级高亮：清除旧的，高亮光标行所在块
    const block = findMappedElement(mapped, cursorLine);
    const nextEl = (block ? block.element : null) as HTMLElement | null;
    if (highlightedRef.current !== nextEl) {
      if (highlightedRef.current) {
        highlightedRef.current.style.backgroundColor = "";
      }
      if (nextEl) nextEl.style.backgroundColor = FOCUS_HIGHLIGHT;
      highlightedRef.current = nextEl;
    }
  }, [enabled, cursorLine, mappedRef]);

  // 光标行变化 / 开启 / 关闭时对齐或清除
  useEffect(() => {
    alignToCursor();
  }, [alignToCursor]);

  return { alignToCursor };
}
