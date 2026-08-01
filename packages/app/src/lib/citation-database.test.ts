import { describe, expect, it } from "vitest";
import { loadCitationDatabase } from "./citation-database.ts";

const BIB = `@comment{jabref-meta: databaseType:bibtex;}

@article{smith2020,
  author = {Smith, John and Doe, Jane},
  title = {{The Role of Citation Systems}},
  journal = {Nature},
  year = {2020},
  volume = {512},
  pages = {210--215}
}

@book{jones2019,
  author = {Jones, Kate},
  title = {A Book on Writing},
  year = {2019},
  publisher = {Press}
}
`;

describe("loadCitationDatabase", () => {
  it("parses a Better BibTeX style .bib file", async () => {
    const record = await loadCitationDatabase("lib.bib", BIB);
    expect(record.type).toBe("biblatex");
    expect(Object.keys(record.cslData)).toEqual(["smith2020", "jones2019"]);
    expect(record.cslData.smith2020.title).toContain("Citation Systems");
    expect((record.cslData.smith2020 as any).author).toHaveLength(2);
  });

  it("parses CSL JSON arrays", async () => {
    const json = JSON.stringify([
      { id: "a1", type: "article-journal", title: "T1", "container-title": "J" },
      { id: "a2", type: "book", title: "T2" },
    ]);
    const record = await loadCitationDatabase("lib.json", json);
    expect(record.type).toBe("csl");
    expect(Object.keys(record.cslData)).toEqual(["a1", "a2"]);
  });

  it("parses YAML references arrays", async () => {
    const yaml = "references:\n- id: y1\n  type: book\n  title: YT\n";
    const record = await loadCitationDatabase("lib.yaml", yaml);
    expect(record.cslData.y1.title).toBe("YT");
  });

  it("throws on unknown extensions", async () => {
    await expect(loadCitationDatabase("lib.txt", "x")).rejects.toThrow(
      "Unknown extension",
    );
  });
});
