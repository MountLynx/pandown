import { describe, expect, it } from "vitest";
import { extractCitekeys } from "./citation.ts";

describe("extractCitekeys", () => {
  it("extracts a bracketed citation", () => {
    expect(extractCitekeys("See [@smith2020].")).toEqual(["smith2020"]);
  });

  it("extracts citation clusters", () => {
    expect(extractCitekeys("[@smith2020; @jones2019]")).toEqual([
      "smith2020",
      "jones2019",
    ]);
  });

  it("extracts locator citations", () => {
    expect(extractCitekeys("[@smith2020, p. 12]")).toEqual(["smith2020"]);
  });

  it("extracts suppress-author citations", () => {
    expect(extractCitekeys("[-@smith2020]")).toEqual(["smith2020"]);
  });

  it("extracts bare in-text citations", () => {
    expect(extractCitekeys("as @smith2020 shows")).toEqual(["smith2020"]);
  });

  it("deduplicates repeated keys", () => {
    expect(extractCitekeys("[@smith2020] and @smith2020")).toEqual([
      "smith2020",
    ]);
  });

  it("does not treat @ inside a word as a citation", () => {
    expect(extractCitekeys("contact user@example.com")).toEqual([]);
  });

  it("still extracts bare citations after a non-word character", () => {
    expect(extractCitekeys("see (@smith2020) and -@jones2019")).toEqual([
      "smith2020",
      "jones2019",
    ]);
  });
});
