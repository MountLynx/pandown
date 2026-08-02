import { describe, expect, it } from "vitest";
import { convertEol, detectEol } from "./eol.ts";

describe("detectEol", () => {
  it("returns lf for empty and LF-only text", () => {
    expect(detectEol("")).toBe("lf");
    expect(detectEol("# Title\n\nBody\n")).toBe("lf");
  });

  it("returns crlf when the text contains CRLF", () => {
    expect(detectEol("# Title\r\n\r\nBody\r\n")).toBe("crlf");
  });

  it("treats mixed endings as crlf", () => {
    expect(detectEol("a\r\nb\nc")).toBe("crlf");
  });
});

describe("convertEol", () => {
  it("converts LF to CRLF", () => {
    expect(convertEol("a\nb\nc", "crlf")).toBe("a\r\nb\r\nc");
  });

  it("converts CRLF to LF", () => {
    expect(convertEol("a\r\nb\r\nc", "lf")).toBe("a\nb\nc");
  });

  it("leaves LF-only text unchanged when targeting lf", () => {
    expect(convertEol("a\nb", "lf")).toBe("a\nb");
  });
});
