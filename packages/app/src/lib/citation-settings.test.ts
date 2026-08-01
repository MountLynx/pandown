import { describe, expect, it } from "vitest";
import {
  defaultCitationSettings,
  normalizeCitationSettings,
} from "./citation-settings.ts";

describe("normalizeCitationSettings", () => {
  it("returns defaults for nullish input", () => {
    expect(normalizeCitationSettings(null)).toEqual(defaultCitationSettings);
  });

  it("normalizes a partial settings object", () => {
    const settings = normalizeCitationSettings({
      enabled: true,
      bibliographyPath: "  C:\\bib\\lib.bib  ",
    });
    expect(settings.enabled).toBe(true);
    expect(settings.bibliographyPath).toBe("C:\\bib\\lib.bib");
    expect(settings.cslPath).toBe("");
  });

  it("coerces non-boolean enabled to false", () => {
    const settings = normalizeCitationSettings({ enabled: "yes" });
    expect(settings.enabled).toBe(false);
  });
});
