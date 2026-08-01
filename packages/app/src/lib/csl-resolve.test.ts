import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { resolveCsl } from "./csl-resolve.ts";

const mockedInvoke = vi.mocked(invoke);

const DEPENDENT_XML =
  '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/elsevier-harvard.csl"/></info></style>';
const PARENT_XML =
  '<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0">FULL_PARENT</style>';

afterEach(() => {
  mockedInvoke.mockReset();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("resolveCsl", () => {
  it("passes through a non-dependent style", async () => {
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return PARENT_XML;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out).toEqual({ path: "raw.csl", content: PARENT_XML });
    expect(mockedInvoke).not.toHaveBeenCalledWith("locate_csl", expect.anything());
  });

  it("uses the styles dir when it contains the parent", async () => {
    mockedInvoke.mockImplementation(async (cmd, args: any) => {
      if (cmd === "read_file" && args.path === "raw.csl") return DEPENDENT_XML;
      if (cmd === "locate_csl") return "C:/zotero/styles/elsevier-harvard.csl";
      if (cmd === "read_file" && args.path === "C:/zotero/styles/elsevier-harvard.csl")
        return PARENT_XML;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", "C:/zotero/styles");
    expect(out.path).toBe("C:/zotero/styles/elsevier-harvard.csl");
    expect(out.content).toContain("FULL_PARENT");
  });

  it("uses the appData cache when the styles dir is unset", async () => {
    mockedInvoke.mockImplementation(async (cmd, args: any) => {
      if (cmd === "read_file" && args.path === "raw.csl") return DEPENDENT_XML;
      if (cmd === "locate_csl") return "C:/cache/elsevier-harvard.csl";
      if (cmd === "read_file" && args.path === "C:/cache/elsevier-harvard.csl")
        return PARENT_XML;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out.path).toBe("C:/cache/elsevier-harvard.csl");
  });

  it("fetches over the network and writes the cache on a miss", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => PARENT_XML }),
    );
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return DEPENDENT_XML;
      if (cmd === "locate_csl") return null;
      if (cmd === "write_csl_cache") return "C:/cache/elsevier-harvard.csl";
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out.path).toBe("C:/cache/elsevier-harvard.csl");
    expect(out.content).toContain("FULL_PARENT");
    expect(mockedInvoke).toHaveBeenCalledWith("write_csl_cache", {
      styleName: "elsevier-harvard",
      content: PARENT_XML,
    });
  });

  it("keeps the resolved content when the cache write fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => PARENT_XML }),
    );
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return DEPENDENT_XML;
      if (cmd === "locate_csl") return null;
      if (cmd === "write_csl_cache") throw new Error("disk full");
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out).toEqual({ path: "raw.csl", content: PARENT_XML });
  });

  it("falls back to the stub when the fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );
    // Use a style name not populated in the module-level memCache by earlier tests,
    // so this exercises the fetch-failure path rather than a cache hit.
    const uncachedDependent =
      '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/nature.csl"/></info></style>';
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return uncachedDependent;
      if (cmd === "locate_csl") return null;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out).toEqual({ path: "raw.csl", content: uncachedDependent });
  });
});
