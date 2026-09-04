import { cleanup, renderHook, act } from "@testing-library/react";
import { afterEach, describe, expect, it, beforeEach } from "vitest";
import { MRU_KEY, MRU_LIMIT, useSymbolMru } from "./use-symbol-mru.ts";

function stored(): unknown {
  return JSON.parse(localStorage.getItem(MRU_KEY) ?? "null");
}

describe("useSymbolMru", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(cleanup);

  it("starts empty when nothing is stored", () => {
    const { result } = renderHook(() => useSymbolMru());
    expect(result.current.mru).toEqual([]);
  });

  it("recordInsert prepends and persists", () => {
    const { result } = renderHook(() => useSymbolMru());
    act(() => result.current.recordInsert("—"));
    act(() => result.current.recordInsert("α"));
    expect(result.current.mru).toEqual(["α", "—"]);
    expect(stored()).toEqual(["α", "—"]);
  });

  it("moves a duplicate to the front instead of duplicating", () => {
    const { result } = renderHook(() => useSymbolMru());
    act(() => result.current.recordInsert("—"));
    act(() => result.current.recordInsert("α"));
    act(() => result.current.recordInsert("—"));
    expect(result.current.mru).toEqual(["—", "α"]);
  });

  it("caps the list at 10, dropping the oldest", () => {
    const { result } = renderHook(() => useSymbolMru());
    for (let i = 0; i < MRU_LIMIT + 2; i++) {
      act(() => result.current.recordInsert(`sym-${i}`));
    }
    expect(result.current.mru).toHaveLength(MRU_LIMIT);
    expect(result.current.mru[0]).toBe(`sym-${MRU_LIMIT + 1}`);
    expect(result.current.mru).not.toContain("sym-0");
  });

  it("loads the persisted list on mount", () => {
    localStorage.setItem(MRU_KEY, JSON.stringify(["—", "α"]));
    const { result } = renderHook(() => useSymbolMru());
    expect(result.current.mru).toEqual(["—", "α"]);
  });

  it("treats corrupt or non-array storage as empty", () => {
    localStorage.setItem(MRU_KEY, "{not json");
    const first = renderHook(() => useSymbolMru());
    expect(first.result.current.mru).toEqual([]);
    cleanup();
    localStorage.setItem(MRU_KEY, JSON.stringify("not-an-array"));
    const second = renderHook(() => useSymbolMru());
    expect(second.result.current.mru).toEqual([]);
  });
});
