import { describe, expect, it } from "vitest";
import {
  AUTOSAVE_INTERVALS_SEC,
  START_DOC,
  defaultFileSettings,
  normalizeFileSettings,
} from "./file-settings.ts";

describe("normalizeFileSettings", () => {
  it("returns defaults for nullish input", () => {
    expect(normalizeFileSettings(null)).toEqual(defaultFileSettings);
    expect(normalizeFileSettings(undefined)).toEqual(defaultFileSettings);
  });

  it("normalizes a partial settings object", () => {
    const settings = normalizeFileSettings({ autosaveEnabled: false });
    expect(settings.autosaveEnabled).toBe(false);
    expect(settings.autosaveIntervalSec).toBe(60);
  });

  it("coerces non-boolean autosaveEnabled to default", () => {
    const settings = normalizeFileSettings({ autosaveEnabled: "yes" });
    expect(settings.autosaveEnabled).toBe(true);
  });

  it("rejects an interval not in the allowed list", () => {
    const settings = normalizeFileSettings({ autosaveIntervalSec: 45 });
    expect(settings.autosaveIntervalSec).toBe(60);
    const ok = normalizeFileSettings({ autosaveIntervalSec: 30 });
    expect(ok.autosaveIntervalSec).toBe(30);
  });

  it("defaults showLineNumbers to false and lineSpacing to 1.5", () => {
    const settings = normalizeFileSettings({});
    expect(settings.showLineNumbers).toBe(false);
    expect(settings.lineSpacing).toBe(1.5);
  });

  it("normalizes showLineNumbers from a partial object", () => {
    expect(normalizeFileSettings({ showLineNumbers: true }).showLineNumbers).toBe(true);
    expect(normalizeFileSettings({ showLineNumbers: "yes" }).showLineNumbers).toBe(false);
  });

  it("accepts lineSpacing within [1, 3] and rejects out-of-range", () => {
    expect(normalizeFileSettings({ lineSpacing: 2 }).lineSpacing).toBe(2);
    expect(normalizeFileSettings({ lineSpacing: 0.5 }).lineSpacing).toBe(1.5);
    expect(normalizeFileSettings({ lineSpacing: 4 }).lineSpacing).toBe(1.5);
  });

  it("defaults focusMode to false and normalizes it", () => {
    expect(normalizeFileSettings({}).focusMode).toBe(false);
    expect(normalizeFileSettings({ focusMode: true }).focusMode).toBe(true);
    expect(normalizeFileSettings({ focusMode: "yes" }).focusMode).toBe(false);
  });

  it("defaults selectionHighlight to true and normalizes it", () => {
    expect(normalizeFileSettings({}).selectionHighlight).toBe(true);
    expect(normalizeFileSettings({ selectionHighlight: false }).selectionHighlight).toBe(false);
    expect(normalizeFileSettings({ selectionHighlight: 0 }).selectionHighlight).toBe(true);
  });

  it("exports the shared start-doc constant", () => {
    expect(START_DOC).toBe("# Untitled\n\nStart writing…\n");
  });

  it("default interval 60 is in the allowed list", () => {
    expect(AUTOSAVE_INTERVALS_SEC).toContain(
      defaultFileSettings.autosaveIntervalSec,
    );
  });
});

describe("normalizeFileSettings body fonts", () => {
  it("defaults body font fields to empty strings", () => {
    expect(normalizeFileSettings({}).bodyFontPrimary).toBe("");
    expect(normalizeFileSettings({}).bodyFontFallback).toBe("");
    expect(defaultFileSettings.bodyFontPrimary).toBe("");
    expect(defaultFileSettings.bodyFontFallback).toBe("");
  });

  it("keeps string values (trimmed) and rejects non-strings", () => {
    expect(
      normalizeFileSettings({ bodyFontPrimary: " Segoe UI ", bodyFontFallback: 42 }),
    ).toMatchObject({ bodyFontPrimary: "Segoe UI", bodyFontFallback: "" });
  });
});
