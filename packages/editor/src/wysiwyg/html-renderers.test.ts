import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { htmlRenderer } from "./html-renderers.ts";

function build(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  const tree = ensureSyntaxTree(state, doc.length);
  const nodes: { from: number; to: number; name: string }[] = [];
  tree?.iterate({
    enter: (n) => {
      nodes.push({ from: n.from, to: n.to, name: n.name });
    },
  });
  const tags = nodes.filter((n) => n.name === "HTMLTag");
  return { state, nodes, tags };
}

describe("htmlRenderer", () => {
  it("fades the tags and colors the inner text of a color span", () => {
    const { state, nodes, tags } = build(
      '<span style="color: red">red text</span>',
    );
    // opener 0-25, "red text" 25-33, closer 33-40；引擎按节点分别调用：
    // 开标签 → [淡显 + 内部样式]，闭标签 → [淡显]
    const openerDecos = htmlRenderer.decorate(tags[0], state, nodes);
    expect(openerDecos).toHaveLength(2);
    expect(openerDecos[0].from).toBe(0);
    expect(openerDecos[0].to).toBe(25);
    expect(openerDecos[0].value.spec.class).toContain("cm-pandown-marker");
    expect(openerDecos[1].from).toBe(25);
    expect(openerDecos[1].to).toBe(33);
    expect(openerDecos[1].value.spec.attributes?.style).toBe("color: red");

    const closerDecos = htmlRenderer.decorate(tags[1], state, nodes);
    expect(closerDecos).toHaveLength(1);
    expect(closerDecos[0].from).toBe(33);
    expect(closerDecos[0].to).toBe(40);
    expect(closerDecos[0].value.spec.class).toContain("cm-pandown-marker");
  });

  it("underlines u content and highlights mark content", () => {
    const u = build("<u>下划线</u>");
    const uDecos = htmlRenderer.decorate(u.tags[0], u.state, u.nodes);
    expect(uDecos[1]).toMatchObject({ from: 3, to: 6 });
    expect(uDecos[1].value.spec.class).toContain("cm-pandown-underline");

    const m = build("<mark>高亮</mark>");
    const mDecos = htmlRenderer.decorate(m.tags[0], m.state, m.nodes);
    expect(mDecos[1]).toMatchObject({ from: 6, to: 8 });
    expect(mDecos[1].value.spec.class).toContain("cm-pandown-mark");
  });

  it("pairs nested spans with depth counting", () => {
    const doc =
      '<span style="color:red">A<span style="color:blue">B</span>C</span>';
    const { state, nodes, tags } = build(doc);
    // opener0 0-24, A 24-25, opener1 25-50, B 50-51, closer1 51-58, C 58-59, closer0 59-66
    const outer = htmlRenderer.decorate(tags[0], state, nodes);
    expect(outer).toHaveLength(2);
    expect(outer[1].from).toBe(24);
    expect(outer[1].to).toBe(59);
    expect(outer[1].value.spec.attributes?.style).toBe("color: red");

    const inner = htmlRenderer.decorate(tags[1], state, nodes);
    expect(inner[1]).toMatchObject({ from: 50, to: 51 });
    expect(inner[1].value.spec.attributes?.style).toBe("color: blue");
  });

  it("degrades to fade-only when the closer is missing", () => {
    const { state, nodes, tags } = build('<span style="color:red">no close');
    const decos = htmlRenderer.decorate(tags[0], state, nodes);
    expect(decos).toHaveLength(1);
    expect(decos[0].value.spec.class).toContain("cm-pandown-marker");
  });

  it("fades non-whitelisted tags without styling content", () => {
    const { state, nodes, tags } = build('<font color="red">x</font>');
    const decos = htmlRenderer.decorate(tags[0], state, nodes);
    expect(decos).toHaveLength(1);
    expect(decos[0].value.spec.class).toContain("cm-pandown-marker");
  });

  it("fades a bare closer tag (inline context)", () => {
    const { state, nodes, tags } = build("text</span>more");
    expect(tags.length).toBeGreaterThan(0);
    const closer = tags.find((t) => t.to - t.from === 7);
    const decos = htmlRenderer.decorate(closer!, state, nodes);
    expect(decos).toHaveLength(1);
  });
});
