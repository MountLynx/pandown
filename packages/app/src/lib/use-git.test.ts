import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGit, type GitStatus } from "./use-git.ts";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

const repoStatus: GitStatus = {
  gitAvailable: true,
  repo: "C:\\repo",
  hasCommits: true,
  tracked: true,
  staged: false,
  modified: true,
  ignored: false,
};

describe("useGit", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("no path → null status and no git calls", async () => {
    const { result } = renderHook(() => useGit(null, 0));
    await waitFor(() => expect(mockInvoke).not.toHaveBeenCalled());
    expect(result.current.status).toBeNull();
    expect(result.current.diffText).toBeNull();
  });

  it("with path → fetches status and diff", async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("@@ -1,1 +1,1 @@\n");
      return Promise.resolve(undefined);
    });
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    expect(result.current.diffText).toBe("@@ -1,1 +1,1 @@\n");
    expect(mockInvoke).toHaveBeenCalledWith("git_status", {
      filePath: "C:\\docs\\a.md",
    });
  });

  it("shows error when git_status rejects", async () => {
    mockInvoke.mockRejectedValue("File not found: C:\\docs\\a.md");
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() =>
      expect(result.current.error).toBe("File not found: C:\\docs\\a.md"),
    );
    expect(result.current.status).toBeNull();
  });

  it("re-fetches when refreshSignal changes", async () => {
    mockInvoke.mockResolvedValue(repoStatus);
    const { result, rerender } = renderHook(
      ({ path, signal }: { path: string | null; signal: number }) =>
        useGit(path, signal),
      { initialProps: { path: "C:\\a.md", signal: 0 } },
    );
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    const callsBefore = mockInvoke.mock.calls.length;
    rerender({ path: "C:\\a.md", signal: 1 });
    await waitFor(() =>
      expect(mockInvoke.mock.calls.length).toBeGreaterThan(callsBefore),
    );
  });
});
