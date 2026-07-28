import { describe, it, expect, vi } from "vitest";
import {
  registerRenderer,
  getRenderer,
  getAllRenderers,
  type Renderer,
} from "./renderers.ts";

function fakeRenderer(nodeType: string, scope: "inline" | "block" = "inline"): Renderer {
  return {
    nodeType,
    scope,
    decorate: () => [],
  };
}

describe("renderer registry", () => {
  it("registers and retrieves a renderer", () => {
    const r = fakeRenderer("Heading");
    registerRenderer(r);
    expect(getRenderer("Heading")).toBe(r);
  });

  it("returns undefined for an unregistered node type", () => {
    expect(getRenderer("NonExistent")).toBeUndefined();
  });

  it("overwrites and warns on duplicate registration", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r1 = fakeRenderer("Image");
    const r2 = fakeRenderer("Image");

    registerRenderer(r1);
    registerRenderer(r2);

    expect(getRenderer("Image")).toBe(r2);
    expect(warn).toHaveBeenCalledWith(
      'Renderer for "Image" is being overwritten',
    );
    warn.mockRestore();
  });

  it("getAllRenderers returns all registered renderers", () => {
    const r1 = fakeRenderer("Emphasis");
    const r2 = fakeRenderer("StrongEmphasis");
    registerRenderer(r1);
    registerRenderer(r2);

    const all = getAllRenderers();
    expect(all.get("Emphasis")).toBe(r1);
    expect(all.get("StrongEmphasis")).toBe(r2);
  });

  it("getAllRenderers returns a copy that cannot mutate the internal map", () => {
    const r = fakeRenderer("Code");
    registerRenderer(r);

    const all = getAllRenderers();
    (all as Map<string, Renderer>).clear();

    // Internal map should still have the renderer
    expect(getRenderer("Code")).toBe(r);
  });
});
