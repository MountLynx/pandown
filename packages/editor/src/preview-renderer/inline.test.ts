import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { renderInline } from "./inline.ts";

function render(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return renderInline(state, 0, state.doc.length);
}

describe("renderInline", () => {
  it("renders plain text", () => {
    expect(render("hello")).toBe("hello");
  });

  it("renders **bold**", () => {
    expect(render("**bold**")).toBe("<strong>bold</strong>");
  });

  it("renders *italic*", () => {
    expect(render("*italic*")).toBe("<em>italic</em>");
  });

  it("renders `code`", () => {
    expect(render("`code`")).toBe("<code>code</code>");
  });

  it("renders ^superscript^", () => {
    expect(render("^sup^")).toBe("<sup>sup</sup>");
  });

  it("renders ~subscript~", () => {
    expect(render("~sub~")).toBe("<sub>sub</sub>");
  });

  it("escapes HTML in text", () => {
    expect(render("a < b")).toBe("a &lt; b");
  });
});
