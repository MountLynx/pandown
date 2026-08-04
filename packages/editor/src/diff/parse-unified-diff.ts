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
 * - 有新增行的 hunk 结束时残留的 `-` 行 → 删除标记，位置 = 当前 newPos
 *   （该删除块在新文件中的起始行，`+c` 即新文件中变化区间的首行）；
 * - 纯删除 hunk（无 `+` 行）的 `+c` 是删除块之前的行数（如删第 5 行 →
 *   `+4,0`），真实位置 = 锚点 + 1；
 * - 删除位置超出文件末尾时钳到末行。
 */
export function parseUnifiedDiff(text: string, totalLines: number): DiffRange[] {
  const ranges: DiffRange[] = [];
  let inHunk = false;
  let newPos = 1;
  let pendingDeletions = 0;
  let hunkHadAdditions = false;

  const flushDeletions = () => {
    if (pendingDeletions > 0) {
      // git 纯删除 hunk 的 +c 锚点是删除块之前的行数，真实位置 = 锚点 + 1；
      // 有新增行的 hunk 里残留删除的位置 = 当前 newPos。
      const position = hunkHadAdditions ? newPos : newPos + 1;
      const line = Math.min(Math.max(position, 1), Math.max(totalLines, 1));
      ranges.push({ line, type: "deleted" });
      pendingDeletions = 0;
    }
  };

  for (const rawLine of text.split("\n")) {
    if (rawLine === "") continue; // 跳过空行（git diff 输出总以 \n 结尾）
    const header = HUNK_RE.exec(rawLine);
    if (header) {
      flushDeletions();
      inHunk = true;
      newPos = Number(header[3]);
      hunkHadAdditions = false;
      continue;
    }
    if (!inHunk) continue; // diff 头部行（diff --git / index / --- / +++）
    if (rawLine.startsWith("+")) {
      hunkHadAdditions = true;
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
