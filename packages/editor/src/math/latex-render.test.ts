import { describe, it, expect } from "vitest";
import { renderMathToHtml } from "./latex-render.ts";

describe("renderMathToHtml", () => {
  it("renders inline latex to katex html", () => {
    const html = renderMathToHtml("\\frac{a}{b}", false);
    expect(html).toContain("katex");
    expect(html).toContain("frac");
  });

  it("renders display mode with katex-display class", () => {
    const html = renderMathToHtml("x^2", true);
    expect(html).toContain("katex-display");
  });

  it("does not throw on unknown commands (throwOnError: false)", () => {
    const html = renderMathToHtml("\\notARealCommand", false);
    expect(html).toContain("katex");
    expect(html).toContain("notARealCommand");
  });

  it("falls back to escaped source text when katex throws", () => {
    const hostile = { toString: () => "<b>x</b>" } as unknown as string;
    const html = renderMathToHtml(hostile, false);
    expect(html).toBe("&lt;b&gt;x&lt;/b&gt;");
  });
});
