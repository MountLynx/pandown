import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GitPanel } from "./GitPanel.tsx";
import type { GitCommit } from "../lib/use-git.ts";
import type { GitStatus } from "../lib/use-git.ts";

const baseStatus: GitStatus = {
  gitAvailable: true,
  repo: "C:\\repo",
  hasCommits: true,
  tracked: false,
  staged: false,
  modified: false,
  ignored: false,
};

function renderPanel(props: Partial<Parameters<typeof GitPanel>[0]> = {}) {
  const onInitRepo = vi.fn();
  const onStage = vi.fn();
  const onCommit = vi.fn();
  const onRefresh = vi.fn();
  render(
    <GitPanel
      filePath="C:\\docs\\note.md"
      status={baseStatus}
      busy={false}
      error={null}
      success={null}
      onInitRepo={onInitRepo}
      onStage={onStage}
      onCommit={onCommit}
      onRefresh={onRefresh}
      commits={[]}
      {...props}
    />,
  );
  return { onInitRepo, onStage, onCommit, onRefresh };
}

const repoCommits: GitCommit[] = [
  { hash: "abc1234", author: "Mount", date: "2 hours ago", subject: "second commit" },
  { hash: "def5678", author: "Mount", date: "2 days ago", subject: "first commit" },
];

describe("GitPanel", () => {
  afterEach(cleanup);

  it("prompts to save when there is no file path", () => {
    renderPanel({ filePath: null });
    expect(screen.getByText("请先保存文件")).toBeInTheDocument();
  });

  it("shows a hint when git is unavailable", () => {
    renderPanel({
      status: { ...baseStatus, gitAvailable: false, repo: null },
    });
    expect(screen.getByText("未检测到 git 命令")).toBeInTheDocument();
  });

  it("offers repo creation when no repo is found", () => {
    const { onInitRepo } = renderPanel({ status: { ...baseStatus, repo: null } });
    fireEvent.click(screen.getByRole("button", { name: "在此目录创建仓库" }));
    expect(onInitRepo).toHaveBeenCalled();
  });

  it("shows a detecting hint while status is null", () => {
    renderPanel({ status: null, error: null });
    expect(screen.getByText("检测中…")).toBeInTheDocument();
  });

  it("shows an ignore hint with no actions for ignored files", () => {
    renderPanel({ status: { ...baseStatus, ignored: true } });
    expect(screen.getByText(/忽略/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "跟踪文件" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "提交" })).not.toBeInTheDocument();
  });

  it("shows track + commit for untracked files and prefills 'Add <name>'", () => {
    const { onStage, onCommit } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "跟踪文件" }));
    expect(onStage).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    const input = screen.getByLabelText("提交信息") as HTMLInputElement;
    expect(input.value).toBe("Add note.md");
    fireEvent.click(screen.getByRole("button", { name: "确认提交" }));
    expect(onCommit).toHaveBeenCalledWith("Add note.md");
  });

  it("shows nothing to commit for tracked clean files", () => {
    renderPanel({
      status: { ...baseStatus, tracked: true },
    });
    expect(screen.getByText("无待提交更改")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "暂存" })).not.toBeInTheDocument();
  });

  it("shows stage + commit for tracked modified files and prefills 'Update <name>'", () => {
    const { onStage, onCommit } = renderPanel({
      status: { ...baseStatus, tracked: true, modified: true },
    });
    fireEvent.click(screen.getByRole("button", { name: "暂存" }));
    expect(onStage).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    const input = screen.getByLabelText("提交信息") as HTMLInputElement;
    expect(input.value).toBe("Update note.md");
    fireEvent.click(screen.getByRole("button", { name: "确认提交" }));
    expect(onCommit).toHaveBeenCalledWith("Update note.md");
  });

  it("shows staged-only change text", () => {
    renderPanel({
      status: { ...baseStatus, tracked: true, staged: true },
    });
    expect(screen.getByText("已暂存")).toBeInTheDocument();
  });

  it("hides stage for staged-only files but keeps commit", () => {
    renderPanel({ status: { ...baseStatus, tracked: true, staged: true } });
    expect(screen.queryByRole("button", { name: "暂存" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "提交" })).toBeInTheDocument();
  });

  it("shows staged + modified change text", () => {
    renderPanel({
      status: { ...baseStatus, tracked: true, staged: true, modified: true },
    });
    expect(screen.getByText("已暂存，有未暂存修改")).toBeInTheDocument();
  });

  it("displays error and success messages", () => {
    renderPanel({ error: "commit failed", success: "已暂存" });
    expect(screen.getByText("commit failed")).toBeInTheDocument();
    expect(screen.getByText("已暂存")).toBeInTheDocument();
  });

  it("cancel in the commit form does not commit", () => {
    const { onCommit } = renderPanel({ status: { ...baseStatus, tracked: true, modified: true } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("disables the confirm button while the commit message is empty", () => {
    renderPanel({ status: { ...baseStatus, tracked: true, modified: true } });
    fireEvent.click(screen.getByRole("button", { name: "提交" }));
    const input = screen.getByLabelText("提交信息") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "" } });
    expect(
      (screen.getByRole("button", { name: "确认提交" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("disables action buttons while busy", () => {
    renderPanel({ status: { ...baseStatus, repo: null }, busy: true });
    expect(
      (screen.getByRole("button", { name: "在此目录创建仓库" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("disables stage and commit buttons while busy", () => {
    renderPanel({
      status: { ...baseStatus, tracked: true, modified: true },
      busy: true,
    });
    expect(
      (screen.getByRole("button", { name: "暂存" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "提交" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("calls onRefresh when the refresh button is clicked", () => {
    const { onRefresh } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    expect(onRefresh).toHaveBeenCalled();
  });

  it("renders commit history list when a repo exists", () => {
    renderPanel({ commits: repoCommits });
    expect(screen.getByText("历史")).toBeInTheDocument();
    expect(screen.getByText("second commit")).toBeInTheDocument();
    expect(screen.getByText("first commit")).toBeInTheDocument();
    expect(screen.getByText("abc1234")).toBeInTheDocument();
    expect(screen.getByText("2 hours ago")).toBeInTheDocument();
  });

  it("shows an empty hint when the repo has no commits for the file", () => {
    renderPanel({ commits: [] });
    expect(screen.getByText("历史")).toBeInTheDocument();
    expect(screen.getByText("暂无提交记录")).toBeInTheDocument();
  });

  it("hides the history section when no repo is found", () => {
    renderPanel({ status: { ...baseStatus, repo: null }, commits: repoCommits });
    expect(screen.queryByText("历史")).not.toBeInTheDocument();
  });
});
