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

  it("exports the shared start-doc constant", () => {
    expect(START_DOC).toBe("# Untitled\n\nStart writing…\n");
  });

  it("default interval 60 is in the allowed list", () => {
    expect(AUTOSAVE_INTERVALS_SEC).toContain(
      defaultFileSettings.autosaveIntervalSec,
    );
  });
});
