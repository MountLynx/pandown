import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGit, type GitCommit, type GitStatus } from "./use-git.ts";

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

const repoCommits: GitCommit[] = [
  { hash: "abc1234", author: "Mount", date: "2 hours ago", subject: "second commit" },
  { hash: "def5678", author: "Mount", date: "2 days ago", subject: "first commit" },
];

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
    expect(result.current.commits).toBeNull();
  });

  it("with path → fetches status, diff and commits", async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("@@ -1,1 +1,1 @@\n");
      if (cmd === "git_log") return Promise.resolve(repoCommits);
      return Promise.resolve(undefined);
    });
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    expect(result.current.diffText).toBe("@@ -1,1 +1,1 @@\n");
    expect(result.current.commits).toEqual(repoCommits);
    expect(mockInvoke).toHaveBeenCalledWith("git_log", {
      filePath: "C:\\docs\\a.md",
      limit: 20,
    });
  });

  it("shows error when git_status rejects", async () => {
    mockInvoke.mockRejectedValue("File not found: C:\\docs\\a.md");
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() =>
      expect(result.current.error).toBe("File not found: C:\\docs\\a.md"),
    );
    expect(result.current.status).toBeNull();
    expect(result.current.commits).toBeNull();
  });

  it("re-fetches when refreshSignal changes", async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("");
      if (cmd === "git_log") return Promise.resolve(repoCommits);
      return Promise.resolve(undefined);
    });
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

  it("stageFile invokes git_add and shows success while busy", async () => {
    let resolveAdd!: () => void;
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_add") {
        return new Promise<void>((res) => {
          resolveAdd = res;
        });
      }
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("");
      return Promise.resolve(undefined);
    });
    const { result } = renderHook(() => useGit("C:\\docs\\a.md", 0));
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    act(() => {
      void result.current.stageFile();
    });
    await waitFor(() => expect(result.current.busy).toBe(true));
    await act(async () => {
      resolveAdd();
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.success).toBe("已暂存");
    expect(mockInvoke).toHaveBeenCalledWith("git_add", {
      filePath: "C:\\docs\\a.md",
    });
  });

  it("clears status/diff/error when path becomes null", async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") return Promise.resolve(repoStatus);
      if (cmd === "git_diff") return Promise.resolve("@@ -1,1 +1,1 @@\n");
      if (cmd === "git_log") return Promise.resolve(repoCommits);
      return Promise.resolve(undefined);
    });
    const { result, rerender } = renderHook(
      ({ path }: { path: string | null }) => useGit(path, 0),
      { initialProps: { path: "C:\\docs\\a.md" } as { path: string | null } },
    );
    await waitFor(() => expect(result.current.status).toEqual(repoStatus));
    expect(result.current.diffText).toBe("@@ -1,1 +1,1 @@\n");
    rerender({ path: null });
    await waitFor(() => expect(result.current.status).toBeNull());
    expect(result.current.diffText).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.commits).toBeNull();
  });

  it("discards stale responses when path changes mid-refresh", async () => {
    const statusB: GitStatus = { ...repoStatus, repo: "C:\\repoB" };
    let resolveA!: (value: GitStatus) => void;
    let statusCalls = 0;
    let logCalls = 0;
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === "git_status") {
        statusCalls += 1;
        if (statusCalls === 1) {
          return new Promise<GitStatus>((res) => {
            resolveA = res;
          });
        }
        return Promise.resolve(statusB);
      }
      if (cmd === "git_diff") return Promise.resolve("diffB");
      if (cmd === "git_log") {
        logCalls += 1;
        if (logCalls === 1) {
          // A 的 git_log 返回不同数组：若竞态防护失效，commits 会被污染
          return Promise.resolve([{ ...repoCommits[0], hash: "AAAAA" }]);
        }
        return Promise.resolve(repoCommits);
      }
      return Promise.resolve(undefined);
    });
    const { result, rerender } = renderHook(
      ({ path }: { path: string | null }) => useGit(path, 0),
      { initialProps: { path: "C:\\a.md" } },
    );
    // A 的刷新在途（git_status 挂起），切换到 B，B 先完成
    rerender({ path: "C:\\b.md" });
    await waitFor(() => expect(result.current.status).toEqual(statusB));
    // 迟到的 A 响应必须被丢弃
    await act(async () => {
      resolveA(repoStatus);
    });
    expect(result.current.status).toEqual(statusB);
    expect(result.current.diffText).toBe("diffB");
    // commits 保持 B 的结果，未被 A 的 git_log（"AAAAA"）覆盖
    expect(result.current.commits).toEqual(repoCommits);
    expect(result.current.commits?.some((c) => c.hash === "AAAAA")).toBe(false);
  });
});
