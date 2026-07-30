import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { renderPreview } from "./render.ts";

function render(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderPreview(state);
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
    expect(html).toContain("<pre><code>");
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
});
