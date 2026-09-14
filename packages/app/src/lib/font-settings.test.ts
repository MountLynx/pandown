import { describe, it, expect } from "vitest";
import {
  applyBodyFont,
  composeFontFamily,
  normalizeBodyFontSettings,
} from "./font-settings.ts";

describe("composeFontFamily", () => {
  it("returns an empty string when both fonts are empty", () => {
    expect(composeFontFamily({ primary: "", fallback: "" })).toBe("");
    expect(composeFontFamily({ primary: "   ", fallback: "\t" })).toBe("");
  });

  it("composes primary + fallback + sans-serif terminal", () => {
    expect(
      composeFontFamily({ primary: "Segoe UI", fallback: "微软雅黑" }),
    ).toBe('"Segoe UI", "微软雅黑", sans-serif');
  });

  it("composes primary alone when fallback is empty", () => {
    expect(composeFontFamily({ primary: "微软雅黑", fallback: "" })).toBe(
      '"微软雅黑", sans-serif',
    );
  });

  it("quotes names containing spaces", () => {
    expect(
      composeFontFamily({ primary: "Source Han Sans SC", fallback: "" }),
    ).toBe('"Source Han Sans SC", sans-serif');
  });

  it("keeps names the user already quoted", () => {
    expect(composeFontFamily({ primary: '"My Font"', fallback: "" })).toBe(
      '"My Font", sans-serif',
    );
    expect(composeFontFamily({ primary: "'My Font'", fallback: "" })).toBe(
      "'My Font', sans-serif",
    );
  });

  it("does not re-quote simple identifiers", () => {
    expect(composeFontFamily({ primary: "SimHei", fallback: "" })).toBe(
      "SimHei, sans-serif",
    );
  });

  it("escapes inner double quotes when wrapping", () => {
    expect(
      composeFontFamily({ primary: 'Weird"Font Name', fallback: "" }),
    ).toBe('"Weird\\"Font Name", sans-serif');
  });
});

describe("normalizeBodyFontSettings", () => {
  it("falls back to empty strings for missing or non-string values", () => {
    expect(normalizeBodyFontSettings(undefined)).toEqual({
      primary: "",
      fallback: "",
    });
    expect(normalizeBodyFontSettings(null)).toEqual({
      primary: "",
      fallback: "",
    });
    expect(normalizeBodyFontSettings({ primary: 42, fallback: true })).toEqual({
      primary: "",
      fallback: "",
    });
  });

  it("trims string values", () => {
    expect(
      normalizeBodyFontSettings({ primary: "  微软雅黑  ", fallback: "SimSun" }),
    ).toEqual({ primary: "微软雅黑", fallback: "SimSun" });
  });
});

describe("applyBodyFont", () => {
  it("sets --font-body on the root element to the composed chain", () => {
    applyBodyFont({ primary: "Segoe UI", fallback: "微软雅黑" });
    expect(
      document.documentElement.style.getPropertyValue("--font-body"),
    ).toBe('"Segoe UI", "微软雅黑", sans-serif');
    document.documentElement.style.removeProperty("--font-body");
  });

  it("removes --font-body when both fonts are empty", () => {
    document.documentElement.style.setProperty("--font-body", "x");
    applyBodyFont({ primary: "", fallback: "" });
    expect(
      document.documentElement.style.getPropertyValue("--font-body"),
    ).toBe("");
  });
});
