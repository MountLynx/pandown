import type { Text as DocText } from "@codemirror/state";
import { renderLineText, type CitationRenderer } from "@pandown/editor";
import type { LineMappedElement } from "./preview-scroll-sync.ts";

/**
 * 选区联动强调的映射纯函数：编辑区选区 ↔ 源行列范围 ↔ 预览文字 Range。
 * 列映射用"渲染验证"：对每个选中行，把源行文本交给与预览同一个 markdown-it
 * 实例渲染成纯文本，与预览行 span 的 textContent 对齐——渲染长度即渲染偏移。
 * 边界截断在行内结构内部（未闭合强调/代码等）或单行渲染与文档不一致（跨行
 * 结构）时验证失败，该行退化为整行高亮。
 */

/** 一个源行上的列区间（col 是 0 基字符偏移，相对该行行首）。 */
export interface SourceSelectionSegment {
  line: number;
  colFrom: number;
  colTo: number;
  /** 该源行的完整文本（渲染验证用）。 */
  text: string;
}

/** 文档位置范围 → 逐行的列区间；折叠选区返回 null。 */
export function docRangeToLineSegments(
  doc: DocText,
  from: number,
  to: number,
): SourceSelectionSegment[] | null {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  if (start === end) return null;
  const startLine = doc.lineAt(start);
  const endLine = doc.lineAt(end);
  // 终点恰好落在行首（下一行第一个字符）时不包含该行
  let lastLine = endLine;
  if (end === endLine.from && endLine.number > startLine.number) {
    lastLine = doc.line(endLine.number - 1);
  }
  const segments: SourceSelectionSegment[] = [];
  for (let n = startLine.number; n <= lastLine.number; n++) {
    const line = doc.line(n);
    const colFrom = n === startLine.number ? start - line.from : 0;
    const colTo =
      n === lastLine.number
        ? Math.min(end, line.to) - line.from
        : line.length;
    segments.push({ line: n, colFrom, colTo, text: line.text });
  }
  return segments;
}

/** 行范围 → 预览中该范围内的行级 span（高亮目标）。 */
export function lineRangeToElements(
  mapped: LineMappedElement[],
  fromLine: number,
  toLine: number,
): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (const entry of mapped) {
    if (entry.line < fromLine) continue;
    if (entry.line > toLine) break; // 按行升序，超出即止
    // 只收集行级 span：渲染端生成 `<span data-line>`，块级元素（p/li 等）
    // 也带 data-line 但不是行粒度
    const el = entry.element;
    if (el.tagName === "SPAN" && el.hasAttribute("data-line")) {
      result.push(el as HTMLElement);
    }
  }
  return result;
}

/** 在映射中找某源行对应的行 span；无则 null。 */
function findLineSpan(
  mapped: LineMappedElement[],
  line: number,
): HTMLElement | null {
  for (const entry of mapped) {
    if (entry.line > line) break;
    if (entry.line === line) {
      const el = entry.element;
      if (el.tagName === "SPAN" && el.hasAttribute("data-line")) {
        return el as HTMLElement;
      }
    }
  }
  return null;
}

/**
 * 行首到截断点的渲染前缀。截断处追加哨兵字符再渲染：markdown-it 会把
 * "行尾"的空格吞掉（CommonMark 行尾空格处理），哨兵使截断点不再是行尾，
 * 渲染后按哨兵定位前缀长度，保证空格列偏移精确。用私有区字符（PUA）做
 * 哨兵——\u0000 会被 markdown-it 替换为 U+FFFD，PUA 字符原样通过。
 * 返回 null 表示哨兵丢失（截断在行内结构内部时渲染文本含字面标记，前缀
 * 验证会在调用方失败）。
 */
const SENTINEL = "\uE000";
function renderedPrefix(
  text: string,
  cut: number,
  citationRenderer?: CitationRenderer | null,
): { len: number; prefix: string } | null {
  const rendered = renderLineText(text.slice(0, cut) + SENTINEL, citationRenderer);
  const idx = rendered.indexOf(SENTINEL);
  if (idx === -1) return null;
  return { len: idx, prefix: rendered.slice(0, idx) };
}

/**
 * 列区间 → 预览文字 Range（渲染验证版）：
 * - 整行渲染文本必须与行 span 的 textContent 一致（不一致 = 跨行结构，
 *   如 `**a\nb**`，单行渲染与文档不同）→ 整行；
 * - 行首到边界的渲染前缀必须是行文本的前缀（失败 = 截断在行内结构内部，
 *   如选中 `**bo|ld**` 的 `bo`）→ 整行；
 * - 通过则用渲染前缀长度作为预览字符偏移，精确到字符。
 * 行内文本分散在多个节点时按累计字符偏移定位。
 */
export function buildSelectionRanges(
  mapped: LineMappedElement[],
  segments: SourceSelectionSegment[],
  citationRenderer?: CitationRenderer | null,
): Range[] {
  const ranges: Range[] = [];
  for (const seg of segments) {
    const span = findLineSpan(mapped, seg.line);
    if (!span) continue;
    const rendered = renderLineText(seg.text, citationRenderer);
    const spanText = span.textContent ?? "";
    if (rendered !== spanText) {
      ranges.push(wholeLineRange(span));
      continue;
    }
    const pre = renderedPrefix(seg.text, seg.colFrom, citationRenderer);
    if (!pre || !spanText.startsWith(pre.prefix)) {
      ranges.push(wholeLineRange(span));
      continue;
    }
    const post = renderedPrefix(seg.text, seg.colTo, citationRenderer);
    if (!post || !spanText.startsWith(post.prefix)) {
      ranges.push(wholeLineRange(span));
      continue;
    }
    const start = locateOffset(span, pre.len);
    const end = locateOffset(span, post.len);
    if (!start || !end) {
      ranges.push(wholeLineRange(span));
      continue;
    }
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    ranges.push(range);
  }
  return ranges;
}

/** 整行 Range（跨节点文本自动包含）。 */
function wholeLineRange(span: HTMLElement): Range {
  const range = document.createRange();
  range.selectNodeContents(span);
  return range;
}

/** 元素内按累计字符偏移定位到具体文本节点（行内结构分散时）。 */
function locateOffset(
  span: HTMLElement,
  offset: number,
): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  let acc = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    if (acc + text.length >= offset) {
      return { node: text, offset: Math.max(0, offset - acc) };
    }
    acc += text.length;
  }
  return null;
}
