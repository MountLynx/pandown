import {
  EditorView,
  lineNumbers,
  highlightActiveLine,
} from "@codemirror/view";
import type { Extension } from "@codemirror/state";

const baseStyles = EditorView.theme(
  {
    "&": {
      height: "100%",
      fontSize: "16px",
      lineHeight: "1.65",
      color: "#333333",
      backgroundColor: "#FFFFFF",
    },
    ".cm-scroller": {
      // 正文字体必须写在 scroller 上：基础主题在 .cm-scroller 写死了
      // font-family: monospace，直接规则会压掉根元素上的 font-family。
      // --font-body 由 app 设置页合成（lib/font-settings.ts）；未设置时落内置栈
      fontFamily:
        'var(--font-body, "Noto Sans SC Variable", "Noto Sans SC", sans-serif)',
    },
    ".cm-content": {
      // 无最大宽度：内容随编辑栏宽度自适应，行号 gutter 与正文贴齐
      padding: "24px 0",
      caretColor: "#1A1C1E",
    },
    ".cm-cursor": {
      borderLeftColor: "#1A1C1E",
    },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: "#D4E2F5 !important",
    },
    ".cm-foldPlaceholder": {
      color: "#999999",
      border: "none",
      backgroundColor: "#F5F5F5",
      borderRadius: "4px",
      padding: "0 6px",
    },
    // Markdown syntax tokens (muted when idle)
    ".cm-pandown-syntax": {
      color: "#9E9E9E",
    },
  },
  { dark: false },
);

export const pandownTheme: import("@codemirror/state").Extension = [
  baseStyles,
];

export const PANDOWN_LINE_SPACING_MIN = 1;
export const PANDOWN_LINE_SPACING_MAX = 3;

/** 行距值 → 逻辑行底部补白（em）。textdiff 同款公式：×1.2，并钳制到 [1, 3]。 */
export function lineSpacingPaddingEm(value: number): number {
  const clamped = Math.min(PANDOWN_LINE_SPACING_MAX, Math.max(PANDOWN_LINE_SPACING_MIN, value));
  return (clamped - 1) * 1.2;
}

/**
 * 行号扩展：启用时显示 gutter。基主题不再隐藏 `.cm-gutters`——没有 gutter
 * 扩展时 DOM 中本就不存在 gutter 元素，用 Compartment 包住即可运行期开关
 * （行号随文档换行自动增长）。
 */
export function pandownLineNumbers(enabled: boolean): Extension {
  return enabled ? lineNumbers() : [];
}

/**
 * 行间距扩展（textdiff 同款语义）：行号不同的行（逻辑行）之间增加间距，
 * 同一行的软换行段保持紧凑 line-height 1.0——间距只出现在逻辑行边界。
 * `.cm-line` 与 `.cm-gutterElement` 加相同 padding-bottom，行号与行首对齐。
 */
export function pandownLineSpacing(value: number): Extension {
  const paddingBottom = `${lineSpacingPaddingEm(value)}em`;
  return EditorView.theme({
    ".cm-line": {
      lineHeight: "1.0",
      paddingBottom,
    },
    ".cm-gutters": {
      lineHeight: "1.0",
    },
    ".cm-gutterElement": {
      lineHeight: "1.0",
      paddingBottom,
    },
  });
}

/**
 * 专注模式：高亮光标所在行（CM 内置 highlightActiveLine + 主题规则）。
 * 颜色引用 app 侧 editor.css 的 `--focus-highlight` 变量（与内置 diff 工具的
 * `.cursor-highlight-line` 统一）；基主题不再写 `.cm-activeLine`，故无需
 * `!important`——整份配置只有这一条活动行规则。
 */
export function pandownFocusMode(enabled: boolean): Extension {
  return enabled
    ? [
        highlightActiveLine(),
        EditorView.theme({
          ".cm-activeLine": {
            backgroundColor: "var(--focus-highlight)",
          },
        }),
      ]
    : [];
}
