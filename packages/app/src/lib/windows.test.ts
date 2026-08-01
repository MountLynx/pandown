import { describe, expect, it } from "vitest";
import { buildDocumentWindowUrl, parseLaunchAction } from "./windows.ts";

describe("buildDocumentWindowUrl", () => {
  it("builds an open URL with an encoded path", () => {
    const base = window.location.href.split("?")[0];
    const path = "C:\\我的 文档\\a.md";
    expect(buildDocumentWindowUrl("open", path)).toBe(
      `${base}?action=open&path=${encodeURIComponent(path)}`,
    );
  });

  it("builds a new-document URL without a path", () => {
    const base = window.location.href.split("?")[0];
    expect(buildDocumentWindowUrl("new")).toBe(`${base}?action=new`);
  });
});

describe("parseLaunchAction", () => {
  it("parses action=open with a path", () => {
    expect(parseLaunchAction("?action=open&path=abc.md")).toEqual({
      action: "open",
      path: "abc.md",
    });
  });

  it("parses action=new", () => {
    expect(parseLaunchAction("?action=new")).toEqual({
      action: "new",
      path: null,
    });
  });

  it("returns nulls for an empty query", () => {
    expect(parseLaunchAction("")).toEqual({ action: null, path: null });
  });

  it("returns nulls for an unknown action", () => {
    expect(parseLaunchAction("?action=bogus")).toEqual({
      action: null,
      path: null,
    });
  });
});
