import { describe, it, expect } from "vitest";
import {
  UNICODE_GROUPS,
  LATEX_GROUPS,
  resolveSymbol,
} from "./symbols.ts";

const DASH_CODEPOINTS = [0x002d, 0x2012, 0x2013, 0x2014, 0x2212];

describe("symbol catalog", () => {
  it("has 4 unicode groups and 4 latex groups", () => {
    expect(UNICODE_GROUPS).toHaveLength(4);
    expect(LATEX_GROUPS).toHaveLength(4);
  });

  it("contains the five required dash codepoints", () => {
    const chars = UNICODE_GROUPS.flatMap((g) => g.items.map((i) => i.char));
    const codes = new Set(chars.flatMap((c) => [...c].map((ch) => ch.codePointAt(0))));
    for (const cp of DASH_CODEPOINTS) {
      expect(codes.has(cp), `missing U+${cp.toString(16).toUpperCase()}`).toBe(true);
    }
  });

  it("every item has non-empty name and insert", () => {
    for (const g of UNICODE_GROUPS) {
      for (const item of g.items) {
        expect(item.name.length).toBeGreaterThan(0);
        expect((item.insert ?? item.char).length).toBeGreaterThan(0);
      }
    }
    for (const g of LATEX_GROUPS) {
      for (const item of g.items) {
        expect(item.name.length).toBeGreaterThan(0);
        expect((item.insert ?? item.latex).length).toBeGreaterThan(0);
      }
    }
  });

  it("group labels are unique within each category", () => {
    expect(new Set(UNICODE_GROUPS.map((g) => g.label)).size).toBe(UNICODE_GROUPS.length);
    expect(new Set(LATEX_GROUPS.map((g) => g.label)).size).toBe(LATEX_GROUPS.length);
  });

  it("insert strings are globally unique (MRU keys on them)", () => {
    const inserts = [
      ...UNICODE_GROUPS.flatMap((g) => g.items.map((i) => i.insert ?? i.char)),
      ...LATEX_GROUPS.flatMap((g) => g.items.map((i) => i.insert ?? i.latex)),
    ];
    expect(new Set(inserts).size).toBe(inserts.length);
  });
});

describe("resolveSymbol", () => {
  it("resolves a unicode char with codepoint title", () => {
    const r = resolveSymbol("—");
    expect(r).not.toBeNull();
    expect(r?.name).toBe("破折号");
    expect(r?.title).toBe("破折号（U+2014）");
    expect(r?.char).toBe("—");
    expect(r?.html).toBeUndefined();
  });

  it("respects an explicit insert override", () => {
    const found = UNICODE_GROUPS.flatMap((g) => g.items).find((i) => i.insert);
    if (!found) return; // no overrides in catalog — nothing to assert
    const r = resolveSymbol(found.insert!);
    expect(r?.insert).toBe(found.insert);
  });

  it("resolves a latex entry with katex html and source-code title", () => {
    const r = resolveSymbol("\\frac{a}{b}");
    expect(r).not.toBeNull();
    expect(r?.name).toBe("分式");
    expect(r?.title).toBe("分式 \\frac{a}{b}");
    expect(r?.html).toContain("katex");
    expect(r?.char).toBeUndefined();
  });

  it("returns null for unknown inserts", () => {
    expect(resolveSymbol("no-such-symbol")).toBeNull();
  });
});
