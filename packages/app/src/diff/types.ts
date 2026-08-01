/** 差异计算粒度 */
export type DiffLevel = "line" | "word" | "char";

/** 编辑器面板标识 */
export type EditorSide = "left" | "right";

/** jsdiff 返回的单条变更记录 */
export interface DiffChange {
  value: string;
  added?: boolean;
  removed?: boolean;
  count?: number;
}

/** 转换后的差异区间（已映射到行号） */
export interface LineDiffRange {
  fromLine: number;
  toLine: number;
  type: "added" | "removed";
}

/** 行内差异区间（单词/字符级，已映射到文档位置） */
export interface MarkDiffRange {
  from: number;
  to: number;
  type: "added" | "removed";
}

/** useDiff 返回值 */
export interface DiffResult {
  lineChangesA: LineDiffRange[];
  lineChangesB: LineDiffRange[];
  markChangesA: MarkDiffRange[];
  markChangesB: MarkDiffRange[];
}
