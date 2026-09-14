import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import {
  renderLineText,
  renderPreview,
  type CitationRenderer,
  type CitationRequest,
  type RenderPreviewOptions,
} from "./render.ts";

function render(
  doc: string,
  citationRenderer?: CitationRenderer,
  opts?: RenderPreviewOptions,
) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderPreview(state, undefined, citationRenderer, opts);
}

describe("renderPreview", () => {
  it("renders a heading", () => {
    const html = render("# Title");
    expect(html).toContain("<h1>");
    expect(html).toContain("Title");
    expect(html).toContain("</h1>");
  });

  it("renders bold and italic", () => {
    const html = render("**bold** and *italic*");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
  });

  it("renders a code block", () => {
    const html = render("```js\nconst x = 1\n```");
    expect(html).toContain("<pre><code");
    expect(html).toContain("language-js");
    expect(html).toContain("const x = 1");
  });

  it("renders a table", () => {
    const html = render("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(html).toContain("<table>");
    expect(html).toContain("<th>a</th>");
    expect(html).toContain("<td>1</td>");
  });

  it("includes doctype and structure", () => {
    const html = render("hello");
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain("<body>");
    expect(html).toContain("</body>");
  });

  it("renders ^superscript^", () => {
    const html = render("x^2^ + y^2^");
    expect(html).toContain("<sup>2</sup>");
  });

  it("renders ~subscript~", () => {
    const html = render("H~2~O");
    expect(html).toContain("<sub>2</sub>");
  });

  it("renders [@citation]", () => {
    const html = render("see [@smith2020]");
    expect(html).toContain('<span class="citation">');
    expect(html).toContain("[@smith2020]");
  });

  it("renders $inline math$", () => {
    const html = render("$E = mc^2$");
    expect(html).toContain('class="math inline"');
  });

  it("renders $$display math$$", () => {
    const html = render("$$\\int x^2 dx$$");
    expect(html).toContain('class="math display"');
  });
});

describe("renderPreview with includeLineData", () => {
  const DOC = [
    "# 标题一", // 行 1
    "", // 2
    "第一段内容", // 3
    "第二行继续", // 4
    "", // 5
    "- 列表项", // 6
    "", // 7
    "> 引用", // 8
    "", // 9
    "```js", // 10
    "const x = 1", // 11
    "```", // 12
    "", // 13
    "| a | b |", // 14
    "|---|---|", // 15
    "| 1 | 2 |", // 16
    "", // 17
    "---", // 18
    "", // 19
    "最后一段", // 20
  ].join("\n");

  it("annotates block elements with 1-based data-line and data-lines", () => {
    const html = render(DOC, undefined, { includeLineData: true });
    expect(html).toContain('<h1 data-line="1" data-lines="1">');
    expect(html).toContain('<p data-line="3" data-lines="2">');
    // markdown-it 的列表项 map 含尾部空行：单行条目 data-lines 为 2
    expect(html).toContain('<li data-line="6" data-lines="2">');
    expect(html).toContain('<blockquote data-line="8" data-lines="1">');
    // fence 规则把属性放在 <code> 上
    expect(html).toContain('<pre><code data-line="10" data-lines="3"');
    expect(html).toContain('<table data-line="14" data-lines="3">');
    expect(html).toContain('<hr data-line="18" data-lines="1"');
    expect(html).toContain('<p data-line="20" data-lines="1">');
  });

  it("does not annotate when includeLineData is off (default)", () => {
    const html = render(DOC);
    expect(html).not.toContain("data-line");
    expect(html).not.toContain("data-lines");
  });

  it("wraps each source line of a paragraph in a data-line span", () => {
    const html = render(DOC, undefined, { includeLineData: true });
    expect(html).toContain(
      '<p data-line="3" data-lines="2"><span data-line="3">第一段内容</span>\n<span data-line="4">第二行继续</span></p>',
    );
    expect(html).toContain(
      '<h1 data-line="1" data-lines="1"><span data-line="1">标题一</span></h1>',
    );
  });

  it("wraps inline structure without breaking it", () => {
    const html = render(
      ["", "", "**加粗** 和 `code` 与 *斜体*", ""].join("\n"),
      undefined,
      { includeLineData: true },
    );
    expect(html).toContain(
      '<p data-line="3" data-lines="1"><span data-line="3"><strong>加粗</strong> 和 <code>code</code> 与 <em>斜体</em></span></p>',
    );
  });

  it("does not split a span across nested inline markup", () => {
    // 软换行在 strong 内部（深度 > 0）：不切分行 span，避免破坏嵌套结构；
    // 整段保持单个行 span（data-line 为段首行），下一行并入同一强调内
    const html = render("**第一行\n第二行**", undefined, { includeLineData: true });
    expect(html).toContain(
      '<p data-line="1" data-lines="2"><span data-line="1"><strong>第一行\n第二行</strong></span></p>',
    );
  });


  it("leaves rendered text and structure unchanged", () => {
    const plain = render(DOC);
    const annotated = render(DOC, undefined, { includeLineData: true });
    // 只允许注入 data-line/data-lines 属性与行 span 包裹；去掉它们后
    // 正文与标签结构与默认输出完全一致（pandoc parity 护栏）
    const strip = (s: string) =>
      s
        .replace(/<span data-line="\d+">/g, "")
        .replace(/<\/span>/g, "")
        .replace(/\sdata-line="[^"]*"/g, "")
        .replace(/\sdata-lines="[^"]*"/g, "");
    expect(strip(annotated)).toBe(plain);
  });
});

describe("renderLineText", () => {
  it("returns the plain text of a pure-text line unchanged", () => {
    expect(renderLineText("第一段内容")).toBe("第一段内容");
    expect(renderLineText("line with spaces")).toBe("line with spaces");
  });

  it("strips inline markup characters", () => {
    expect(renderLineText("**加粗** 和 `code` 与 *斜体*")).toBe(
      "加粗 和 code 与 斜体",
    );
    expect(renderLineText("[链接](url)")).toBe("链接");
  });

  it("handles list items and blockquote prefixes", () => {
    expect(renderLineText("- 项目")).toBe("项目");
    expect(renderLineText("> 引用")).toBe("引用");
  });

  it("decodes escaped characters and entities", () => {
    expect(renderLineText("\\*literal\\*")).toBe("*literal*");
    expect(renderLineText("a & b < c")).toBe("a & b < c");
  });

  it("returns an empty string for an empty line", () => {
    expect(renderLineText("")).toBe("");
  });

  it("renders citations with the given renderer, matching the preview", () => {
    const renderer: CitationRenderer = {
      renderCitation: (items) =>
        items
          .map((item) => `(${item.id}${item.locator ? ", " + item.locator : ""})`)
          .join("; "),
    };
    // 与预览一致：渲染后的作者-年份文本
    expect(renderLineText("参见 [@smith2020, p. 5] 的结论", renderer)).toBe(
      "参见 (smith2020, p. 5) 的结论",
    );
    // 无 renderer 时原样输出（与无渲染器的预览一致）
    expect(renderLineText("参见 [@smith2020]")).toBe("参见 [@smith2020]");
  });
});

describe("renderPreview with citation renderer", () => {
  const renderer: CitationRenderer = {
    renderCitation: (items) =>
      items.map((item) => `(${item.id}${item.locator ? ", " + item.locator : ""})`).join("; "),
  };

  it("replaces [@key] with the rendered citation", () => {
    const html = render("see [@smith2020]", renderer);
    expect(html).toContain('<span class="citation" data-cites="smith2020">(smith2020)</span>');
  });

  it("renders bare @key with the renderer", () => {
    const html = render("as @smith2020 shows", renderer);
    expect(html).toContain('<span class="citation" data-cites="smith2020">(smith2020)</span>');
  });

  it("passes the locator through for [@key, p. 12]", () => {
    const html = render("see [@smith2020, p. 12]", renderer);
    expect(html).toContain('data-cites="smith2020">(smith2020, p. 12)</span>');
  });

  it("does not treat @ inside a word as a citation", () => {
    const html = render("contact user@example.com", renderer);
    expect(html).not.toContain('class="citation"');
  });

  it("falls back to raw text when renderer returns null", () => {
    const fallback: CitationRenderer = { renderCitation: () => null };
    const html = render("see [@smith2020]", fallback);
    expect(html).toContain('<span class="citation">[@smith2020]</span>');
  });

  it("marks bare @key as in-text and -@key as suppress-author", () => {
    const seen: CitationRequest[] = [];
    const spy: CitationRenderer = {
      renderCitation: (items) => {
        seen.push(...items);
        return "X";
      },
    };
    render("as @smith2020 and [-@jones2019] and [@chen2021] show", spy);
    const smith = seen.find((item) => item.id === "smith2020");
    const jones = seen.find((item) => item.id === "jones2019");
    const chen = seen.find((item) => item.id === "chen2021");
    expect(smith).toMatchObject({ id: "smith2020", inText: true });
    expect(jones).toMatchObject({ id: "jones2019", suppressAuthor: true });
    expect(chen).toMatchObject({ id: "chen2021" });
    expect(chen!.inText).toBeUndefined();
    expect(chen!.suppressAuthor).toBeUndefined();
  });

  it("keeps raw output when no renderer is passed", () => {
    const html = render("see [@smith2020]");
    expect(html).toContain('<span class="citation">[@smith2020]</span>');
  });
});

describe("whitelisted HTML in preview", () => {
  it("renders a whitelisted colored span raw", () => {
    const html = render('<span style="color:red">红字</span>');
    expect(html).toContain('<span style="color:red">红字</span>');
    expect(html).not.toContain("&lt;span");
  });

  it("renders <mark>, <u> and <br> raw", () => {
    const html = render("<mark>高亮</mark>、<u>下划线</u>与<br>换行");
    expect(html).toContain("<mark>高亮</mark>");
    expect(html).toContain("<u>下划线</u>");
    expect(html).toContain("<br>换行");
  });

  it("renders whitelisted HTML together with markdown inline syntax", () => {
    const html = render('**加粗** 与 <span style="color: blue">蓝字</span>');
    expect(html).toContain("<strong>加粗</strong>");
    expect(html).toContain('<span style="color: blue">蓝字</span>');
  });

  it("escapes non-whitelisted inline tags to literal text", () => {
    const html = render('<font color="red">红字</font>');
    expect(html).not.toContain("<font");
    expect(html).toContain("&lt;font color=&quot;red&quot;&gt;红字&lt;/font&gt;");
  });

  it("escapes dangerous HTML even in whitelisted tag shape", () => {
    const html = render('<span style="color:red;font-size:40px">大字</span>');
    // 标签未渲染（转义为文字），多声明 style 不会生效
    expect(html).not.toContain('<span style="color:red;font-size:40px">');
    expect(html).toContain("&lt;span");
  });

  it("escapes block-level HTML on its own line", () => {
    const html = render("段落前的文字\n\n<div>块级内容</div>\n\n段落后的文字");
    expect(html).not.toContain("<div>块级内容</div>");
    expect(html).toContain("&lt;div&gt;块级内容&lt;/div&gt;");
  });

  it("keeps whitelisted HTML in the rendered-text column mapping", () => {
    expect(renderLineText('<span style="color:red">红字</span>')).toBe("红字");
    expect(renderLineText("上<br>下")).toBe("上下");
    expect(renderLineText("<u>下划线</u>")).toBe("下划线");
  });

  it("wraps whitelisted HTML inside the line-data span without breaking it", () => {
    const html = render('<span style="color:red">红字</span>', undefined, {
      includeLineData: true,
    });
    expect(html).toContain(
      '<p data-line="1" data-lines="1"><span data-line="1"><span style="color:red">红字</span></span></p>',
    );
  });

  it("leaves annotated output identical to plain when line spans are removed", () => {
    // strip 护栏要求内容里没有真实 </span>，故用 <u>/<mark> 验证等价性
    const doc = "<u>下划线</u>与 <mark>高亮</mark>";
    const plain = render(doc);
    const annotated = render(doc, undefined, { includeLineData: true });
    const strip = (s: string) =>
      s
        .replace(/<span data-line="\d+">/g, "")
        .replace(/<\/span>/g, "")
        .replace(/\sdata-line="[^"]*"/g, "")
        .replace(/\sdata-lines="[^"]*"/g, "");
    expect(strip(annotated)).toBe(plain);
  });
});
