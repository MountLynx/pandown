import { useEffect, useRef, useState, useCallback } from "react";
import type { EditorState, Text } from "@codemirror/state";
import { invoke } from "@tauri-apps/api/core";
import { renderPreview, type CitationRenderer } from "@pandown/editor";
import { previewCss } from "../styles/preview-css.ts";
import {
  collectMappedElements,
  useCursorMarkerSync,
  type LineMappedElement,
} from "../lib/preview-line-map.ts";
import {
  useSelectionHighlightSync,
} from "../lib/selection-highlight-sync.ts";
import type { SourceSelectionSegment } from "../lib/selection-map.ts";

export type PreviewMode = "live" | "pandoc";

interface PreviewPaneProps {
  state: EditorState;
  focusMode: boolean;
  /** 编辑区光标所在行（1 基），预览侧光标行标记定位用。 */
  cursorLine: number;
  /** 选区联动强调开关（全局设置）。 */
  selectionHighlightEnabled: boolean;
  /** 编辑区选区的逐行列区间；null = 折叠选区或未启用。 */
  editorSelection: SourceSelectionSegment[] | null;
  citationRenderer?: CitationRenderer | null;
  bibliographyPath?: string;
  cslPath?: string;
}

export function PreviewPane({
  state,
  focusMode,
  cursorLine,
  selectionHighlightEnabled,
  editorSelection,
  citationRenderer,
  bibliographyPath,
  cslPath,
}: PreviewPaneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const shadowRootRef = useRef<ShadowRoot | null>(null);
  const [mode, setMode] = useState<PreviewMode>("live");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 行映射：实时渲染后收集，光标行标记 / 专注模式 / 选区联动定位共用
  const mappedRef = useRef<LineMappedElement[]>([]);
  const applyCursorMarkerRef = useRef<() => void>(() => {});
  // 上次写入预览的内容键：实时防抖回调每次写入后更新；pandoc 渲染置空。
  // 实时 effect 用它跳过"纯光标移动"触发的重建（selection-only 时 doc Text
  // 实例共享），避免每次移动光标都整页重写。
  const lastPreviewKeyRef = useRef<{
    doc: Text;
    cr: CitationRenderer | null | undefined;
  } | null>(null);
  // 防抖定时器通过 ref 调用最新 writePreview，不把它放进 effect 依赖——
  // 否则模式切换会重建 writePreview → 重跑 effect → 丢弃排队渲染。
  const writePreviewRef = useRef<(html: string) => void>(() => {});

  /** Initialise shadow root once. 必须在依赖 shadowRoot 的 hooks 之前声明：
   * 同一提交内 effect 按声明顺序执行，writePreview 首次被调用前 root 必须已
   * 就绪，否则会因 `if (!root) return` 跳过且依赖不变永不重挂。 */
  useEffect(() => {
    if (hostRef.current && !shadowRootRef.current) {
      shadowRootRef.current = hostRef.current.attachShadow({ mode: "open" });
    }
  }, []);

  // 光标行标记：实时预览默认标记光标所在行（专注模式下换成整块背景高亮），
  // 只改样式、不滚动——预览滚动完全由用户掌控
  const { apply: applyCursorMarker } = useCursorMarkerSync({
    live: mode === "live",
    focusMode,
    cursorLine,
    mappedRef,
  });
  applyCursorMarkerRef.current = applyCursorMarker;

  // 选区联动强调：编辑区选区 → 预览对应文字高亮（仅此方向）
  const selectionApplyRef = useRef<() => void>(() => {});
  const { apply: applySelectionHighlight } = useSelectionHighlightSync({
    enabled: selectionHighlightEnabled && mode === "live",
    selection: selectionHighlightEnabled ? editorSelection : null,
    mappedRef,
    citationRenderer,
  });
  selectionApplyRef.current = applySelectionHighlight;

  /**
   * Write HTML into the shadow root — no iframe, no flash.
   * innerHTML 会重置滚动位置并抹掉内联样式：先恢复滚动位置（同一帧内，避免
   * 闪一帧空状态），再在 rAF 二次校正（字体/图片加载后布局才稳定），最后
   * 重应用光标行标记与选区高亮（内联样式/CSS.highlights 需重挂）。
   */
  const writePreview = useCallback((html: string) => {
    const root = shadowRootRef.current;
    if (!root) return;
    // innerHTML 重建会把宿主滚动位置重置到顶部：保持原位，避免每次编辑
    // 预览都跳回顶部（无同步滚动，位置完全由用户掌控）。
    const host = hostRef.current;
    const prevScrollTop = host ? host.scrollTop : 0;
    root.innerHTML = html;
    mappedRef.current = collectMappedElements(root);
    if (host) host.scrollTop = prevScrollTop;
    const restore = () => {
      // 光标行标记（内部自行处理 live/专注模式）与选区联动高亮
      applyCursorMarkerRef.current?.();
      if (selectionHighlightEnabled && mode === "live") {
        selectionApplyRef.current?.();
      }
    };
    restore();
    requestAnimationFrame(restore);
  }, [mode]);
  writePreviewRef.current = writePreview;

  // Live mode: debounced render via markdown-it。只有文档文本 / 模式 / 引用
  // 渲染器变化才重建——纯光标移动（selection-only）时 view.state 是新实例但
  // doc Text 共享，直接跳过，避免每次移动光标都整页 parse + innerHTML 重写
  // + 滚动恢复（长文档下尤其明显）。防抖定时器独立管理：跳过时不取消进行中
  // 的渲染；离开 live 模式时取消（pandoc 输出不能被实时渲染覆盖）。
  useEffect(() => {
    if (mode !== "live") {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      return;
    }
    const prev = lastPreviewKeyRef.current;
    if (prev && prev.doc === state.doc && prev.cr === citationRenderer) {
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      lastPreviewKeyRef.current = { doc: state.doc, cr: citationRenderer };
      try {
        writePreviewRef.current(
          renderPreview(state, previewCss, citationRenderer, {
            includeLineData: true,
          }),
        );
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    }, 80);
  }, [state, mode, citationRenderer]);

  // 卸载时清掉进行中的防抖定时器（effect 本体不返回清理函数，避免任何
  // 依赖变化把已排队的渲染清掉）
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, []);

  // Pandoc mode: manual only — invoked by button click
  const doPandocRender = useCallback(async () => {
    setLoading(true);
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown: state.doc.toString(),
        css: previewCss,
        bibliography: bibliographyPath || null,
        csl: cslPath || null,
      });
      // pandoc 输出与实时渲染无关：置空内容键，保证切回实时模式时按当前
      // 文档重建——否则会被实时 effect 的去重守卫跳过（预览里仍是 pandoc
      // 内容，且没有 data-line 映射）
      lastPreviewKeyRef.current = null;
      writePreview(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, [state, writePreview, bibliographyPath, cslPath]);

  const toggleMode = useCallback(() => {
    setMode((m) => (m === "live" ? "pandoc" : "live"));
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "4px 8px",
          borderBottom: "1px solid var(--border-default)",
          fontSize: "11px",
          color: "var(--text-secondary)",
          flexShrink: 0,
          background: "var(--bg-surface-muted)",
        }}
      >
        <span>{loading ? "转换中…" : mode === "live" ? "实时预览" : "pandoc预览"}</span>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          {mode === "pandoc" && (
            <button
              onClick={doPandocRender}
              disabled={loading}
              title="刷新 pandoc 预览"
              style={{
                border: "1px solid var(--border-default)",
                background: "var(--bg-surface)",
                borderRadius: "4px",
                padding: "2px 6px",
                cursor: "pointer",
                fontSize: "11px",
                lineHeight: 1,
              }}
            >
              ↻
            </button>
          )}
          <button
            onClick={() => {
              if (mode === "live") {
                setMode("pandoc");
                doPandocRender();
              } else {
                toggleMode();
              }
            }}
            disabled={loading}
            style={{
              border: "1px solid var(--border-default)",
              background: "var(--bg-surface)",
              borderRadius: "4px",
              padding: "2px 10px",
              cursor: "pointer",
              fontSize: "11px",
            }}
          >
            {mode === "live" ? "pandoc预览" : "实时预览"}
          </button>
        </div>
      </div>
      <div style={{ flex: 1, overflow: "auto", position: "relative" }}>
        {error && (
          <div
            style={{
              padding: "16px",
              color: "#D32F2F",
              fontSize: "13px",
              fontFamily: "var(--font-mono)",
              whiteSpace: "pre-wrap",
            }}
          >
            {error}
          </div>
        )}
        {/* hostRef 保持常驻：错误态只隐藏，避免滚动监听随卸载丢失 */}
        <div
          ref={hostRef}
          style={{
            display: error ? "none" : undefined,
            width: "100%",
            height: "100%",
            overflow: "auto",
          }}
        />
      </div>
    </div>
  );
}
