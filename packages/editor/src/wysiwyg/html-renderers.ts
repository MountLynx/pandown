import { Decoration } from "@codemirror/view";
import type { EditorState, Range } from "@codemirror/state";
import type { Renderer } from "../renderers.ts";
import { inlineHtmlStyle } from "../preview-renderer/whitelist.ts";

/** Faded marker class for syntax delimiters (GhostWrite style) */
const M = "cm-pandown-marker";

function mrk(from: number, to: number) {
  return Decoration.mark({ class: M }).range(from, to);
}

/**
 * 在 node 之后按同名标签做深度计数找配对闭标签。任何同名开/闭标签（不论
 * 是否命中白名单）都参与计数，嵌套 <span>A<span>B</span></span> 不会错配；
 * 找不到闭标签返回 null（标签未写完时降级为只淡显）。
 */
function findCloser(
  node: { from: number; to: number },
  state: EditorState,
  nodes: readonly { from: number; to: number; name: string }[],
  openRe: RegExp,
  closeRe: RegExp,
): number | null {
  let depth = 0;
  for (const n of nodes) {
    if (n.name !== "HTMLTag" || n.from < node.to) continue;
    const text = state.sliceDoc(n.from, n.to);
    if (openRe.test(text)) {
      depth++;
    } else if (closeRe.test(text)) {
      if (depth === 0) return n.from;
      depth--;
    }
  }
  return null;
}

const SPAN_OPEN = /^<span[\s>]/i;
const SPAN_CLOSE = /^<\/span/i;
const U_OPEN = /^<u>$/i;
const U_CLOSE = /^<\/u>$/i;
const MARK_OPEN = /^<mark>$/i;
const MARK_CLOSE = /^<\/mark>$/i;

/**
 * 白名单 HTML 的带样式源码渲染：标签淡显（同 ~~/** 等标记），内部文字
 * 按标签语义着色——span 颜色走内联 style（色值动态），u/mark 走固定类
 * （样式在 app 的 editor.css）。
 */
export const htmlRenderer: Renderer = {
  nodeType: "HTMLTag",
  scope: "inline",
  decorate(node, state, nodes) {
    const text = state.sliceDoc(node.from, node.to);
    const decos: Range<Decoration>[] = [mrk(node.from, node.to)];
    if (SPAN_CLOSE.test(text) || U_CLOSE.test(text) || MARK_CLOSE.test(text)) {
      return decos;
    }

    const style = inlineHtmlStyle(text);
    if (!style) return decos;

    let closer: number | null = null;
    const spec: { class?: string; attributes?: Record<string, string> } = {};
    if (style.kind === "span-color") {
      closer = findCloser(node, state, nodes, SPAN_OPEN, SPAN_CLOSE);
      spec.attributes = { style: `color: ${style.color}` };
    } else if (style.kind === "u") {
      closer = findCloser(node, state, nodes, U_OPEN, U_CLOSE);
      spec.class = "cm-pandown-underline";
    } else {
      closer = findCloser(node, state, nodes, MARK_OPEN, MARK_CLOSE);
      spec.class = "cm-pandown-mark";
    }
    if (closer !== null && closer > node.to) {
      decos.push(Decoration.mark(spec).range(node.to, closer));
    }
    return decos;
  },
};
