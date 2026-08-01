import { afterEach, describe, expect, it, vi } from "vitest";
import chicagoStyle from "../assets/citation/chicago-author-date.csl?raw";
import enLocale from "../assets/citation/locales-en-US.xml?raw";
import {
  CitationEngine,
  extractDependentParentName,
  resolveDependentStyle,
} from "./citation-engine.ts";

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("CitationEngine", () => {
  it("renders a citation cluster after loading a database", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={The Role of Citation Systems},\n year={2020}}",
    );
    const output = engine.renderCitation([{ id: "smith2020" }]);
    expect(output).toBeTruthy();
    expect(output).toContain("Smith");
  });

  it("renders an in-text citation as author (year)", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={The Role of Citation Systems},\n year={2020}}",
    );
    const output = engine.renderCitation([{ id: "smith2020", inText: true }]);
    expect(output).toBe("Smith (2020)");
  });

  it("renders a suppress-author citation as (year)", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={The Role of Citation Systems},\n year={2020}}",
    );
    const output = engine.renderCitation([
      { id: "smith2020", inText: true, suppressAuthor: true },
    ]);
    expect(output).toBe("(2020)");
  });

  it("returns null when the engine is not initialized", () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    expect(engine.renderCitation([{ id: "smith2020" }])).toBeNull();
    expect(engine.getCitationDetail(["smith2020"])).toBeUndefined();
  });

  it("loads a database and exposes entries", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={T},\n year={2020}}",
    );
    const entries = engine.getEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].key).toBe("smith2020");
    expect(entries[0].authors).toContain("Smith");
    expect(entries[0].year).toBe("2020");
  });

  it("returns bibliography detail for cited keys", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={The Role},\n year={2020}}",
    );
    const detail = engine.getCitationDetail(["smith2020"]);
    expect(detail).toBeTruthy();
    expect(detail).toContain("Smith");
  });

  it("replaces stale keys when the same database path is reloaded", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={T1},\n year={2020}}",
    );
    // Reload the same path with a different entry set (entry removed by the user).
    await engine.loadDatabase(
      "lib.bib",
      "@article{jones2019,\n author={Jones, Kate},\n title={T2},\n year={2019}}",
    );
    // getEntries reflects the current record; the registry must not retain smith2020.
    expect(engine.getEntries().map((entry) => entry.key)).toEqual(["jones2019"]);
    expect(engine.getCitationDetail(["smith2020"])).toBeUndefined();
    expect(engine.renderCitation([{ id: "smith2020" }])).toBeNull();
  });

  it("restores the registry after a detail lookup", async () => {
    const engine = new CitationEngine(chicagoStyle, enLocale);
    await engine.init();
    await engine.loadDatabase(
      "lib.bib",
      "@article{smith2020,\n author={Smith, John},\n title={T1},\n year={2020}}\n\n@article{jones2019,\n author={Jones, Kate},\n title={T2},\n year={2019}}",
    );
    const detail = engine.getCitationDetail(["smith2020"]);
    expect(detail).toBeTruthy();
    // The registry must still know jones2019 after the temporary shrink.
    expect(engine.renderCitation([{ id: "jones2019" }])).not.toBeNull();
  });
});

describe("resolveDependentStyle", () => {
  it("passes through a non-dependent style", async () => {
    const xml = "<style xmlns=\"http://purl.org/net/xbiblio/csl\"><info><title>X</title></info></style>";
    expect(await resolveDependentStyle(xml)).toBe(xml);
  });

  it("fetches the parent style for dependent CSLs", async () => {
    const parentXml =
      '<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0">PARENT_STYLE</style>';
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => parentXml }),
    );
    const dependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/chicago-author-date.csl"/></info></style>';
    const resolved = await resolveDependentStyle(dependent);
    expect(resolved).toContain("PARENT_STYLE");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("uses the cache on subsequent calls", async () => {
    const parentXml =
      '<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0">PARENT_STYLE</style>';
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => parentXml }),
    );
    const dependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/ieee.csl"/></info></style>';
    await resolveDependentStyle(dependent);
    await resolveDependentStyle(dependent);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("falls back to the original xml when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );
    const dependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/nature.csl"/></info></style>';
    expect(await resolveDependentStyle(dependent)).toBe(dependent);
  });
});

describe("extractDependentParentName", () => {
  it("returns the parent name for rel-before-href order", () => {
    const xml =
      '<style><info><link rel="independent-parent" href="styles/elsevier-harvard.csl"/></info></style>';
    expect(extractDependentParentName(xml)).toBe("elsevier-harvard");
  });

  it("returns the parent name for href-before-rel order", () => {
    const xml =
      '<style><info><link href="http://www.zotero.org/styles/apa.csl" rel="independent-parent"/></info></style>';
    expect(extractDependentParentName(xml)).toBe("apa");
  });

  it("returns null for a non-dependent style", () => {
    expect(
      extractDependentParentName(
        '<style xmlns="http://purl.org/net/xbiblio/csl"><info><title>X</title></info></style>',
      ),
    ).toBeNull();
  });
});
