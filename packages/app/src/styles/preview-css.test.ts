import { describe, it, expect } from "vitest";
import { previewCss } from "./preview-css.ts";

describe("previewCss body font", () => {
  // ShadowRoot innerHTML 解析会丢弃 <body> 标签——body 规则在预览里匹配不到
  // 任何元素，字体必须另有 :host 规则借宿主继承进 shadow 内容。
  it("carries a :host font rule so the preview inherits the body font", () => {
    expect(previewCss).toMatch(/:host\s*\{[^}]*var\(--font-body/);
  });

  it("keeps the body font rule for standalone pandoc export", () => {
    expect(previewCss).toMatch(/body\s*\{[^}]*var\(--font-body/);
  });
});
