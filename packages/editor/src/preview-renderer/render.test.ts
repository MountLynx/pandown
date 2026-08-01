import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import {
  renderPreview,
  type CitationRenderer,
  type CitationRequest,
} from "./render.ts";

function render(doc: string, citationRenderer?: CitationRenderer) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderPreview(state, undefined, citationRenderer);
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
