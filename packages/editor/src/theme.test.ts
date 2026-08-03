import { describe, expect, it } from "vitest";
import {
  lineSpacingPaddingEm,
  pandownFocusMode,
  pandownLineNumbers,
  pandownLineSpacing,
  PANDOWN_LINE_SPACING_MAX,
  PANDOWN_LINE_SPACING_MIN,
} from "./theme.ts";

describe("lineSpacingPaddingEm", () => {
  it("is zero at the minimum spacing", () => {
    expect(lineSpacingPaddingEm(1)).toBe(0);
  });

  it("applies the ×1.2 formula", () => {
    expect(lineSpacingPaddingEm(1.5)).toBeCloseTo(0.6);
    expect(lineSpacingPaddingEm(2)).toBeCloseTo(1.2);
  });

  it("clamps out-of-range values", () => {
    expect(lineSpacingPaddingEm(0.5)).toBe(0);
    expect(lineSpacingPaddingEm(5)).toBeCloseTo(2.4);
    expect(PANDOWN_LINE_SPACING_MIN).toBe(1);
    expect(PANDOWN_LINE_SPACING_MAX).toBe(3);
  });
});

describe("pandownLineNumbers", () => {
  it("is empty when disabled", () => {
    expect(pandownLineNumbers(false)).toEqual([]);
  });

  it("is non-empty when enabled", () => {
    expect(pandownLineNumbers(true)).not.toEqual([]);
  });
});

describe("pandownLineSpacing", () => {
  it("produces a theme extension for any value", () => {
    // 扩展是主题对象，只验证构造不抛错且非空
    const ext = pandownLineSpacing(1.5);
    expect(ext).toBeTruthy();
    expect(() => pandownLineSpacing(0)).not.toThrow();
    expect(() => pandownLineSpacing(5)).not.toThrow();
  });
});

describe("pandownFocusMode", () => {
  it("is empty when disabled", () => {
    expect(pandownFocusMode(false)).toEqual([]);
  });

  it("is non-empty when enabled", () => {
    expect(pandownFocusMode(true)).not.toEqual([]);
  });
});
