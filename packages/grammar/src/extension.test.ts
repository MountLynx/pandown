import { describe, it, expect } from "vitest";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "./extension.ts";

function parse(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return syntaxTree(state);
}

function nodeNames(tree: ReturnType<typeof syntaxTree>, doc: string) {
  const names: string[] = [];
  tree.iterate({
    enter: (node) => {
      names.push(node.name);
    },
  });
  return names;
}

describe("pandownExtensions", () => {
  it("parses superscript ^text^", () => {
    const tree = parse("H^2^O");
    const names = nodeNames(tree, "H^2^O");
    expect(names).toContain("Superscript");
  });

  it("parses subscript ~text~", () => {
    const tree = parse("H~2~O");
    const names = nodeNames(tree, "H~2~O");
    expect(names).toContain("Subscript");
  });

  it("does not parse ^^ as superscript", () => {
    const tree = parse("^^test");
    const names = nodeNames(tree, "^^test");
    expect(names).not.toContain("Superscript");
  });

  it("does not parse ~~ as subscript (strikethrough)", () => {
    const tree = parse("~~strike~~");
    const names = nodeNames(tree, "~~strike~~");
    expect(names).not.toContain("Subscript");
  });

  it("parses standard bold/italic via GFM", () => {
    const tree = parse("**bold** *italic*");
    const names = nodeNames(tree, "**bold** *italic*");
    expect(names).toContain("StrongEmphasis");
    expect(names).toContain("Emphasis");
  });
});
