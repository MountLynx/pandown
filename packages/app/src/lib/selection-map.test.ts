import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import type { LineMappedElement } from "./preview-scroll-sync.ts";
import {
  buildSelectionRanges,
  docRangeToLineSegments,
  lineRangeToElements,
} from "./selection-map.ts";

function makeDoc(text: string) {
  return EditorState.create({ doc: text }).doc;
}

/** 构造映射数组：行 span 与块元素混合（模拟渲染端输出）。 */
function makeMapped(html: string): { mapped: LineMappedElement[]; root: HTMLElement } {
  const root = document.createElement("div");
  root.innerHTML = html;
  const mapped: LineMappedElement[] = [];
  root.querySelectorAll("[data-line]").forEach((el) => {
    mapped.push({
      line: Number(el.getAttribute("data-line")),
      blockLines: Math.max(1, Number(el.getAttribute("data-lines")) || 1),
      element: el,
    });
  });
  mapped.sort((a, b) => a.line - b.line);
  return { mapped, root };
}

const PARAGRAPH_HTML =
  '<p data-line="1" data-lines="3">' +
  '<span data-line="1" >第一行</span>\n' +
  '<span data-line="2" >第二行</span>\n' +
  '<span data-line="3" >第三行</span></p>' +
  '<p data-line="5" data-lines="1"><span data-line="5" >另一段</span></p>';

describe("docRangeToLineSegments", () => {
  it("returns null for a collapsed selection", () => {
    const doc = makeDoc("aaa\nbbb");
    expect(docRangeToLineSegments(doc, 3, 3)).toBeNull();
  });

  it("splits a single-line selection into one column range", () => {
    const doc = makeDoc("aaa\nbbb\nccc");
    expect(docRangeToLineSegments(doc, 1, 3)).toEqual([
      { line: 1, colFrom: 1, colTo: 3, text: "aaa" },
    ]);
  });

  it("splits a multi-line selection per line", () => {
    const doc = makeDoc("aaa\nbbb\nccc");
    // 行1 列1 到 行3 列1：首行从 1 到行尾、中间行整行、末行到 1
    expect(docRangeToLineSegments(doc, 1, 9)).toEqual([
      { line: 1, colFrom: 1, colTo: 3, text: "aaa" },
      { line: 2, colFrom: 0, colTo: 3, text: "bbb" },
      { line: 3, colFrom: 0, colTo: 1, text: "ccc" },
    ]);
  });

  it("handles a backward selection", () => {
    const doc = makeDoc("aaa\nbbb");
    expect(docRangeToLineSegments(doc, 7, 1)).toEqual([
      { line: 1, colFrom: 1, colTo: 3, text: "aaa" },
      { line: 2, colFrom: 0, colTo: 3, text: "bbb" },
    ]);
  });

  it("excludes the next line when the selection ends at its start", () => {
    const doc = makeDoc("aaa\nbbb\nccc");
    expect(docRangeToLineSegments(doc, 0, 4)).toEqual([
      { line: 1, colFrom: 0, colTo: 3, text: "aaa" },
    ]);
    expect(docRangeToLineSegments(doc, 0, 8)).toEqual([
      { line: 1, colFrom: 0, colTo: 3, text: "aaa" },
      { line: 2, colFrom: 0, colTo: 3, text: "bbb" },
    ]);
  });
});

describe("buildSelectionRanges", () => {
  it("maps pure-text lines to exact character ranges", () => {
    const { mapped } = makeMapped(PARAGRAPH_HTML);
    const ranges = buildSelectionRanges(mapped, [
      { line: 1, colFrom: 1, colTo: 3, text: "第一行" },
    ]);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].startContainer.nodeType).toBe(Node.TEXT_NODE);
    expect(ranges[0].startOffset).toBe(1);
    expect(ranges[0].endOffset).toBe(3);
    expect(ranges[0].toString()).toBe("一行");
  });

  it("maps complex lines exactly when bounds fall on structure boundaries", () => {
    // 源行 "**加粗** 和 `code` 行" → 渲染 "加粗 和 code 行"
    const { mapped } = makeMapped(
      '<p data-line="1" data-lines="1"><span data-line="1"><strong>加粗</strong> 和 <code>code</code> 行</span></p>',
    );
    // 选中整个 [0,6]（**加粗** 结构）：边界在结构外 → 精确到字符
    const ranges = buildSelectionRanges(mapped, [
      { line: 1, colFrom: 0, colTo: 6, text: "**加粗** 和 `code` 行" },
    ]);
    expect(ranges[0].toString()).toBe("加粗");
    // 选中整个 `` `code` `` 结构（列 9..15 含反引号）：边界在结构外 → 精确
    const ranges2 = buildSelectionRanges(mapped, [
      { line: 1, colFrom: 9, colTo: 15, text: "**加粗** 和 `code` 行" },
    ]);
    expect(ranges2[0].toString()).toBe("code");
  });

  it("falls back to the whole line when a bound cuts inside inline markup", () => {
    const { mapped } = makeMapped(
      '<p data-line="1" data-lines="1"><span data-line="1"><strong>加粗</strong> 和 <code>code</code> 行</span></p>',
    );
    // 选中 "粗"（列 3..4 在强调内容内部）：前缀渲染 "**加" 未闭合 → 整行
    const ranges = buildSelectionRanges(mapped, [
      { line: 1, colFrom: 3, colTo: 4, text: "**加粗** 和 `code` 行" },
    ]);
    expect(ranges[0].toString()).toBe("加粗 和 code 行");
  });

  it("falls back to the whole line for cross-line structures", () => {
    // 源行 "**第一行"（强调跨行到下一行）：单行渲染与文档行 span 文本不一致
    const { mapped } = makeMapped(
      '<p data-line="1" data-lines="2"><span data-line="1"><strong>第一行\n第二行</strong></span></p>',
    );
    const ranges = buildSelectionRanges(mapped, [
      { line: 1, colFrom: 0, colTo: 4, text: "**第一行" },
    ]);
    expect(ranges[0].toString()).toBe("第一行\n第二行");
  });

  it("maps citation lines exactly when the renderer matches the preview", () => {
    // 预览：citation 渲染成 (smith2020, p. 5)
    const { mapped } = makeMapped(
      '<p data-line="1" data-lines="1"><span data-line="1">参见 (smith2020, p. 5) 的结论</span></p>',
    );
    const renderer = {
      renderCitation: (items: { id: string; locator?: string }[]) =>
        items.map((i) => `(${i.id}${i.locator ? ", " + i.locator : ""})`).join("; "),
    };
    // 选中 "的结论"（列 22..25，citation 结构之外）→ 精确
    const ranges = buildSelectionRanges(
      mapped,
      [{ line: 1, colFrom: 22, colTo: 25, text: "参见 [@smith2020, p. 5] 的结论" }],
      renderer,
    );
    expect(ranges[0].toString()).toBe("的结论");
    // 不传 renderer（与无渲染器预览一致时 citation 是原样文本）→ 也精确
    const { mapped: raw } = makeMapped(
      '<p data-line="1" data-lines="1"><span data-line="1">参见 [@smith2020, p. 5] 的结论</span></p>',
    );
    const rawRanges = buildSelectionRanges(raw, [
      { line: 1, colFrom: 3, colTo: 14, text: "参见 [@smith2020, p. 5] 的结论" },
    ]);
    expect(rawRanges[0].toString()).toBe("[@smith2020");
  });

  it("clamps column offsets to the line length", () => {
    const { mapped } = makeMapped(PARAGRAPH_HTML);
    const ranges = buildSelectionRanges(mapped, [
      { line: 1, colFrom: 0, colTo: 999, text: "第一行" },
    ]);
    expect(ranges[0].toString()).toBe("第一行");
  });

  it("skips lines with no mapped span", () => {
    const { mapped } = makeMapped(PARAGRAPH_HTML);
    expect(buildSelectionRanges(mapped, [{ line: 99, colFrom: 0, colTo: 1, text: "x" }])).toEqual([]);
  });
});

describe("lineRangeToElements", () => {
  it("collects only line spans within the range", () => {
    const { mapped } = makeMapped(PARAGRAPH_HTML);
    const els = lineRangeToElements(mapped, 2, 2);
    expect(els).toHaveLength(1);
    expect(els[0].textContent).toBe("第二行");
  });

  it("collects multiple lines and spans blocks in between", () => {
    const { mapped } = makeMapped(PARAGRAPH_HTML);
    const els = lineRangeToElements(mapped, 2, 5);
    // 行2、行3 的行 span + 行5 段落（无跨块行 span，只收集行 span）
    expect(els.map((e) => e.textContent)).toEqual(["第二行", "第三行", "另一段"]);
  });

  it("returns empty when the range is out of the document", () => {
    const { mapped } = makeMapped(PARAGRAPH_HTML);
    expect(lineRangeToElements(mapped, 99, 100)).toEqual([]);
  });
});
