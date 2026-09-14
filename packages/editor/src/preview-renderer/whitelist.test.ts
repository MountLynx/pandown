import { describe, it, expect } from "vitest";
import {
  htmlWhitelist,
  inlineHtmlStyle,
  isWhitelistedHtml,
} from "./whitelist.ts";

describe("isWhitelistedHtml", () => {
  it("accepts <br> variants", () => {
    expect(isWhitelistedHtml("<br>")).toBe(true);
    expect(isWhitelistedHtml("<br/>")).toBe(true);
    expect(isWhitelistedHtml("<br />")).toBe(true);
    expect(isWhitelistedHtml("<BR>")).toBe(true);
  });

  it("accepts <u> open and close tags", () => {
    expect(isWhitelistedHtml("<u>")).toBe(true);
    expect(isWhitelistedHtml("</u>")).toBe(true);
    expect(isWhitelistedHtml("<U>")).toBe(true);
    expect(isWhitelistedHtml("</U>")).toBe(true);
  });

  it("accepts <mark> open and close tags", () => {
    expect(isWhitelistedHtml("<mark>")).toBe(true);
    expect(isWhitelistedHtml("</mark>")).toBe(true);
  });

  it("accepts span with a color style declaration", () => {
    expect(isWhitelistedHtml('<span style="color:red">')).toBe(true);
    expect(isWhitelistedHtml('<span style="color: red">')).toBe(true);
    expect(isWhitelistedHtml("<span style='color:red'>")).toBe(true);
    expect(isWhitelistedHtml('<span style = "color : red" >')).toBe(true);
    expect(isWhitelistedHtml('<SPAN STYLE="COLOR:RED">')).toBe(true);
  });

  it("accepts span color values in hex / rgb / hsl notation", () => {
    expect(isWhitelistedHtml('<span style="color:#ff0000">')).toBe(true);
    expect(isWhitelistedHtml('<span style="color: rgb(255, 0, 0)">')).toBe(true);
    expect(isWhitelistedHtml('<span style="color: rgba(255,0,0,0.5)">')).toBe(true);
    expect(isWhitelistedHtml('<span style="color: hsl(0, 100%, 50%)">')).toBe(true);
    expect(isWhitelistedHtml('<span style="color: currentColor">')).toBe(true);
  });

  it("rejects multiple style declarations (semicolon)", () => {
    expect(isWhitelistedHtml('<span style="color:red;font-size:40px">')).toBe(false);
  });

  it("rejects span without a style attribute or with an empty color value", () => {
    expect(isWhitelistedHtml("<span>")).toBe(false);
    expect(isWhitelistedHtml('<span style="">')).toBe(false);
    expect(isWhitelistedHtml('<span style="color:">')).toBe(false);
    expect(isWhitelistedHtml('<span class="x">')).toBe(false);
  });

  it("rejects non-whitelisted tags and dangerous content", () => {
    expect(isWhitelistedHtml("<div>")).toBe(false);
    expect(isWhitelistedHtml("<font color=\"red\">")).toBe(false);
    expect(isWhitelistedHtml("<script>")).toBe(false);
    expect(isWhitelistedHtml("</script>")).toBe(false);
    expect(isWhitelistedHtml('<img onerror="alert(1)">')).toBe(false);
    expect(isWhitelistedHtml('<a href="javascript:alert(1)">')).toBe(false);
  });

  it("rejects attributes on whitelisted inline tags", () => {
    expect(isWhitelistedHtml('<u class="x">')).toBe(false);
    expect(isWhitelistedHtml('<mark id="y">')).toBe(false);
    expect(isWhitelistedHtml('<br class="x">')).toBe(false);
  });

  it("rejects stray text around a tag", () => {
    expect(isWhitelistedHtml('<span style="color:red">text')).toBe(false);
    expect(isWhitelistedHtml("color:red</span>")).toBe(false);
  });

  it("exports the whitelist as data for documentation and extension", () => {
    const names = htmlWhitelist.map((entry) => entry.name);
    expect(names).toContain("br");
    expect(names).toContain("u");
    expect(names).toContain("mark");
    expect(names).toContain("span-color");
  });
});

describe("isWhitelistedHtml: trailing semicolons", () => {
  // 用户习惯写 style="color: blue;"——尾随分号应放行
  it("accepts a single color declaration with trailing semicolon", () => {
    expect(isWhitelistedHtml('<span style="color: blue;">')).toBe(true);
    expect(isWhitelistedHtml("<span style='color:red;'>")).toBe(true);
    expect(isWhitelistedHtml('<span style="color:#ff0000; ">')).toBe(true);
  });

  it("still rejects extra declarations after the semicolon", () => {
    expect(
      isWhitelistedHtml('<span style="color:red;font-size:40px">'),
    ).toBe(false);
    expect(
      isWhitelistedHtml('<span style="color: red; font-weight: bold">'),
    ).toBe(false);
  });
});

describe("inlineHtmlStyle", () => {
  it("extracts the color from a whitelisted span opener", () => {
    expect(inlineHtmlStyle('<span style="color: blue;">')).toEqual({
      kind: "span-color",
      color: "blue",
    });
    expect(inlineHtmlStyle('<span style="color:#ff0000">')).toEqual({
      kind: "span-color",
      color: "#ff0000",
    });
    expect(inlineHtmlStyle("<span style='color: rgb(1, 2, 3)'>")).toEqual({
      kind: "span-color",
      color: "rgb(1, 2, 3)",
    });
  });

  it("recognizes u and mark openers", () => {
    expect(inlineHtmlStyle("<u>")).toEqual({ kind: "u" });
    expect(inlineHtmlStyle("<mark>")).toEqual({ kind: "mark" });
  });

  it("returns null for closers and non-styled tags", () => {
    expect(inlineHtmlStyle("</span>")).toBeNull();
    expect(inlineHtmlStyle("</u>")).toBeNull();
    expect(inlineHtmlStyle("<br>")).toBeNull();
    expect(inlineHtmlStyle('<span style="color:red;font-size:40px">')).toBeNull();
    expect(inlineHtmlStyle('<div class="x">')).toBeNull();
  });
});
