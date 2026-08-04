import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** git_log 拉取的提交条数（与 Rust 侧默认一致）。 */
const GIT_LOG_LIMIT = 20;

export interface GitStatus {
  gitAvailable: boolean;
  repo: string | null;
  hasCommits: boolean;
  tracked: boolean;
  staged: boolean;
  modified: boolean;
  ignored: boolean;
}

export interface GitCommit {
  hash: string;
  author: string;
  date: string;
  subject: string;
}

/**
 * Git 配套功能状态编排：检测（打开/保存后自动刷新）+ 单文件 git 动作。
 * 只针对 filePath 这一个文件操作；无路径（未保存新文档）时状态为 null。
 */
export function useGit(filePath: string | null, refreshSignal: number) {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [diffText, setDiffText] = useState<string | null>(null);
  const [commits, setCommits] = useState<GitCommit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshIdRef = useRef(0);

  const showSuccess = useCallback((message: string) => {
    setSuccess(message);
    if (successTimerRef.current) clearTimeout(successTimerRef.current);
    successTimerRef.current = setTimeout(() => setSuccess(null), 3000);
  }, []);

  const refresh = useCallback(async (path: string | null) => {
    const id = ++refreshIdRef.current;
    if (!path) {
      setStatus(null);
      setDiffText(null);
      setCommits(null);
      setError(null);
      return;
    }
    try {
      const [nextStatus, nextDiff, nextCommits] = await Promise.all([
        invoke<GitStatus>("git_status", { filePath: path }),
        invoke<string>("git_diff", { filePath: path }),
        invoke<GitCommit[]>("git_log", { filePath: path, limit: GIT_LOG_LIMIT }),
      ]);
      if (id !== refreshIdRef.current) return; // 过期请求：丢弃
      setStatus(nextStatus);
      setDiffText(nextDiff);
      setCommits(nextCommits);
      setError(null);
    } catch (e) {
      if (id !== refreshIdRef.current) return;
      setStatus(null);
      setDiffText(null);
      setCommits(null);
      setError(typeof e === "string" ? e : String(e));
    }
  }, []);

  // 文件变化（打开/新建/另存为）与保存后自动刷新
  useEffect(() => {
    void refresh(filePath);
  }, [filePath, refreshSignal, refresh]);

  // 卸载时清理成功提示定时器
  useEffect(
    () => () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    },
    [],
  );

  const runAction = useCallback(
    async (action: () => Promise<unknown>, message: string) => {
      setBusy(true);
      setError(null);
      setSuccess(null);
      try {
        await action();
        await refresh(filePath);
        showSuccess(message);
      } catch (e) {
        setError(typeof e === "string" ? e : String(e));
      } finally {
        setBusy(false);
      }
    },
    [filePath, refresh, showSuccess],
  );

  const initRepo = useCallback(
    () => runAction(() => invoke("git_init", { filePath }), "已创建仓库"),
    [runAction, filePath],
  );

  const stageFile = useCallback(
    () => runAction(() => invoke("git_add", { filePath }), "已暂存"),
    [runAction, filePath],
  );

  const commitFile = useCallback(
    (message: string) =>
      runAction(() => invoke("git_commit", { filePath, message }), "已提交"),
    [runAction, filePath],
  );

  /** 手动刷新（面板刷新按钮）。 */
  const refreshNow = useCallback(() => void refresh(filePath), [refresh, filePath]);

  return {
    status,
    diffText,
    commits,
    error,
    busy,
    success,
    refreshNow,
    initRepo,
    stageFile,
    commitFile,
  };
}
