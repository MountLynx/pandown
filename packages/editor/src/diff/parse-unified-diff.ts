export type DiffLineType = "added" | "modified" | "deleted";

/** 当前文件中的行号（1-based）+ 标记类型。 */
export interface DiffRange {
  line: number;
  type: DiffLineType;
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/**
 * 解析 `git diff --no-color --unified=0` 输出为行级标记。
 *
 * `--unified=0` 保证 hunk 内只有 `-`/`+` 行、无上下文行。逐 hunk 逐行扫描，
 * 维护 newPos（当前文件行号，hunk 起始为 `@@` 头的 `+c`）：
 * - `-` 行累积 pendingDeletions；其后的 `+` 行先消费 pending（→ 修改），
 *   剩余 `+` 行 → 新增；
 * - hunk 结束时残留的 `-` 行 → 删除标记，位置 = 当前 newPos（该删除块在
 *   新文件中的起始行），超出文件末尾钳到末行。
 */
export function parseUnifiedDiff(text: string, totalLines: number): DiffRange[] {
  const ranges: DiffRange[] = [];
  let inHunk = false;
  let newPos = 1;
  let pendingDeletions = 0;

  const flushDeletions = () => {
    if (pendingDeletions > 0) {
      const line = Math.min(Math.max(newPos, 1), Math.max(totalLines, 1));
      ranges.push({ line, type: "deleted" });
      pendingDeletions = 0;
    }
  };

  for (const rawLine of text.split("\n")) {
    const header = HUNK_RE.exec(rawLine);
    if (header) {
      flushDeletions();
      inHunk = true;
      newPos = Number(header[3]);
      continue;
    }
    if (!inHunk) continue; // diff 头部行（diff --git / index / --- / +++）
    if (rawLine.startsWith("+")) {
      if (pendingDeletions > 0) {
        ranges.push({ line: newPos, type: "modified" });
        pendingDeletions--;
      } else {
        ranges.push({ line: newPos, type: "added" });
      }
      newPos++;
    } else if (rawLine.startsWith("-")) {
      pendingDeletions++;
    } else if (rawLine.startsWith("\\")) {
      // "\ No newline at end of file" — 忽略
    } else {
      // 上下文行（--unified=0 下不应出现）：推进位置
      newPos++;
    }
  }
  flushDeletions();
  return ranges;
}
