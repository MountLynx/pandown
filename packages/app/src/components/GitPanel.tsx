import { useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";
import type { GitCommit, GitStatus } from "../lib/use-git.ts";

interface GitPanelProps {
  filePath: string | null;
  status: GitStatus | null;
  /** 当前文件的 commit 历史（最近 20 条）；无 repo 或未传入时为 []。 */
  commits?: GitCommit[];
  busy: boolean;
  error: string | null;
  success: string | null;
  onInitRepo: () => void;
  onStage: () => void;
  onCommit: (message: string) => void;
  onRefresh: () => void;
}

function basename(path: string): string {
  return path.split(/[/\\]/).pop() || path;
}

/**
 * 侧边栏 Git 面板：显示单文件 git 状态，按状态提供动作按钮
 * （创建仓库 / 跟踪 / 暂存 / 提交），提交信息预填可修改。
 */
export function GitPanel({
  filePath,
  status,
  commits = [],
  busy,
  error,
  success,
  onInitRepo,
  onStage,
  onCommit,
  onRefresh,
}: GitPanelProps) {
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState("");

  const name = filePath ? basename(filePath) : "";
  const openCommit = () => {
    // 预填代理：未跟踪 → "Add"（文件首次提交）；已跟踪 → "Update"。
    // 边界：新建仓库先跟踪再提交时 tracked 已为 true → 预填 "Update"
    // （spec 的「首次提交 Add」在此时有歧义，接受该行为）。
    const prefix = status?.tracked ? "Update" : "Add";
    setMessage(`${prefix} ${name}`);
    setComposing(true);
  };

  const confirmCommit = () => {
    onCommit(message.trim());
    setComposing(false);
  };

  const changeText =
    status && status.staged && status.modified
      ? "已暂存，有未暂存修改"
      : status && status.staged
        ? "已暂存"
        : "有未暂存修改";

  return (
    <aside className="pandown-git-panel" role="complementary" aria-label="Git">
      <header className="pandown-git-header">
        <span className="pandown-git-title">
          <GitBranch size={14} />
          Git
        </span>
        <button
          type="button"
          className="pandown-git-refresh"
          title="刷新"
          aria-label="刷新"
          disabled={busy}
          onClick={onRefresh}
        >
          <RefreshCw size={14} />
        </button>
      </header>

      {success && <div className="pandown-git-success">{success}</div>}
      {error && <div className="pandown-git-error">{error}</div>}

      <div className="pandown-git-body">
        {!filePath ? (
          <p className="pandown-git-hint">请先保存文件</p>
        ) : !status ? (
          !error ? (
            <p className="pandown-git-hint">检测中…</p>
          ) : null
        ) : !status.gitAvailable ? (
          <p className="pandown-git-hint">未检测到 git 命令</p>
        ) : !status.repo ? (
          <>
            <p className="pandown-git-hint">上级目录无 git 仓库</p>
            <button
              type="button"
              className="pandown-git-action"
              disabled={busy}
              onClick={onInitRepo}
            >
              在此目录创建仓库
            </button>
          </>
        ) : (
          <>
            <p className="pandown-git-repo" title={status.repo}>
              仓库：{basename(status.repo)}
            </p>
            {status.ignored ? (
              <p className="pandown-git-hint">
                文件被 .gitignore 忽略，需先修改 .gitignore
              </p>
            ) : !status.tracked ? (
              <>
                <p className="pandown-git-hint">未跟踪</p>
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={onStage}
                >
                  跟踪文件
                </button>
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={openCommit}
                >
                  提交
                </button>
              </>
            ) : !status.staged && !status.modified ? (
              <p className="pandown-git-hint">无待提交更改</p>
            ) : (
              <>
                <p className="pandown-git-hint">{changeText}</p>
                {status.modified && (
                  <button
                    type="button"
                    className="pandown-git-action"
                    disabled={busy}
                    onClick={onStage}
                  >
                    暂存
                  </button>
                )}
                <button
                  type="button"
                  className="pandown-git-action"
                  disabled={busy}
                  onClick={openCommit}
                >
                  提交
                </button>
              </>
            )}
            {composing && (
              <div className="pandown-git-commit-form">
                <input
                  className="pandown-git-commit-input"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="提交信息"
                  aria-label="提交信息"
                />
                <div className="pandown-git-commit-actions">
                  <button
                    type="button"
                    className="pandown-git-action"
                    disabled={busy || !message.trim()}
                    onClick={confirmCommit}
                  >
                    确认提交
                  </button>
                  <button
                    type="button"
                    className="pandown-git-action"
                    disabled={busy}
                    onClick={() => setComposing(false)}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            <div className="pandown-git-history">
              <p className="pandown-git-history-title">历史</p>
              {commits.length === 0 ? (
                <p className="pandown-git-hint">暂无提交记录</p>
              ) : (
                <ul className="pandown-git-history-list">
                  {commits.map((commit, index) => (
                    <li
                      key={`${commit.hash}-${index}`}
                      className="pandown-git-history-item"
                    >
                      <span className="pandown-git-history-subject">
                        {commit.subject}
                      </span>
                      <span className="pandown-git-history-meta">
                        <code className="pandown-git-history-hash">
                          {commit.hash}
                        </code>
                        <span>{commit.date}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
