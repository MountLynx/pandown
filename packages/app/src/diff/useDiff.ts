import { useMemo } from "react";
import { diffLines, diffWords, diffChars } from "diff";
import type { Change } from "diff";
import { Decoration, DecorationSet, EditorView } from "@codemirror/view";
import { RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import type { DiffLevel } from "./types.ts";

function countTextLines(text: string): number {
  if (!text) return 0;
  const parts = text.split("\n");
  return text.endsWith("\n") ? parts.length - 1 : parts.length;
}

/**
 * 判断两行是否"同源"（同一行被修改，而非完全无关）。
 */
function linesSimilar(a: string, b: string): boolean {
  const ta = a.trim();
  const tb = b.trim();
  if (ta === tb) return true;
  if (!ta || !tb) return false;

  const head = Math.min(30, ta.length, tb.length);
  if (ta.slice(0, head) === tb.slice(0, head)) return true;

  const re = /[a-zA-Z]{3,}/g;
  const wa = ta.toLowerCase().match(re) || [];
  const wb = tb.toLowerCase().match(re) || [];
  if (wa.length === 0) return false;

  const setA = new Set(wa);
  let overlap = 0;
  for (const w of wb) if (setA.has(w)) overlap++;
  return overlap / Math.max(wa.length, wb.length) > 0.6;
}

/** 按行拆分并记录每行的起始偏移（保留原始行终止符）。 */
interface LineSplit {
  text: string;
  lines: string[];
  /** lines[i] 在 text 中的起始偏移 */
  offsets: number[];
}

function splitLines(text: string): LineSplit {
  const lines = text.split("\n");
  const offsets: number[] = new Array(lines.length);
  let off = 0;
  for (let i = 0; i < lines.length; i++) {
    offsets[i] = off;
    off += lines[i].length + 1;
  }
  return { text, lines, offsets };
}

/** 取 [start, end) 行区间在原文中的精确切片（末行无 "\n" 时保持原样）。 */
function sliceLines(split: LineSplit, start: number, end: number): string {
  const to = end < split.lines.length ? split.offsets[end] : split.text.length;
  return split.text.slice(split.offsets[start], to);
}

/**
 * 在 removed+added 配对块内按"行相似度"重新交错，让改动行成对出现。
 * 重建的值必须是原文的精确切片：旧实现用 join("\n") + "\n" 拼接，
 * 会给无结尾换行的末行强加幻影 "\n"，并丢弃空行，导致下游按
 * value.length 推进的文档位置漂移（装饰越过文档末尾 → RangeError）。
 */
export function refineLineChanges(changes: Change[]): Change[] {
  const result: Change[] = [];
  for (let i = 0; i < changes.length; i++) {
    const cur = changes[i];
    if (cur.removed) {
      const next = changes[i + 1];
      if (next && next.added) {
        const rSplit = splitLines(cur.value);
        const aSplit = splitLines(next.value);
        const rLines = rSplit.lines;
        const aLines = aSplit.lines;
        // 真实行数（split 末尾的空串只是结尾 "\n" 产生的伪行）
        const rCount = cur.value.endsWith("\n") ? rLines.length - 1 : rLines.length;
        const aCount = next.value.endsWith("\n") ? aLines.length - 1 : aLines.length;
        let ri = 0, ai = 0;
        // 待 flush 的行区间 [start, end)
        let rBufStart = 0, rBufEnd = 0;
        let aBufStart = 0, aBufEnd = 0;
        function pushR(idx: number): void {
          if (rBufStart === rBufEnd) rBufStart = idx;
          rBufEnd = idx + 1;
        }
        function pushA(idx: number): void {
          if (aBufStart === aBufEnd) aBufStart = idx;
          aBufEnd = idx + 1;
        }
        function emitBuf(): void {
          if (rBufStart < rBufEnd) {
            result.push({ value: sliceLines(rSplit, rBufStart, rBufEnd), removed: true, added: false, count: rBufEnd - rBufStart });
            rBufStart = rBufEnd = 0;
          }
          if (aBufStart < aBufEnd) {
            result.push({ value: sliceLines(aSplit, aBufStart, aBufEnd), added: true, removed: false, count: aBufEnd - aBufStart });
            aBufStart = aBufEnd = 0;
          }
        }
        while (ri < rCount && ai < aCount) {
          if (linesSimilar(rLines[ri], aLines[ai])) {
            emitBuf();
            const rStart = ri, aStart = ai;
            while (ri < rCount && ai < aCount && linesSimilar(rLines[ri], aLines[ai])) { ri++; ai++; }
            result.push({ value: sliceLines(rSplit, rStart, ri), removed: true, added: false, count: ri - rStart });
            result.push({ value: sliceLines(aSplit, aStart, ai), added: true, removed: false, count: ai - aStart });
          } else {
            let moved = false;
            if (ri + 1 < rCount && linesSimilar(rLines[ri + 1], aLines[ai])) { pushR(ri); ri++; moved = true; }
            else if (ai + 1 < aCount && linesSimilar(rLines[ri], aLines[ai + 1])) { pushA(ai); ai++; moved = true; }
            if (!moved) { pushR(ri); ri++; }
          }
        }
        while (ri < rCount) { pushR(ri); ri++; }
        while (ai < aCount) { pushA(ai); ai++; }
        emitBuf();
        i++;
      } else { result.push(cur); }
    } else if (cur.added) { result.push(cur); }
    else { result.push(cur); }
  }
  return result;
}

function smartLineDiff(textA: string, textB: string): Change[] {
  return refineLineChanges(diffLines(textA, textB));
}

// ── 字词级标记（无行背景） ──────────────────────────────────────────

interface DecoEntry {
  from: number;
  to: number;
  deco: Decoration;
}

function flushDecos(entries: DecoEntry[], builder: RangeSetBuilder<Decoration>): void {
  entries.sort((a, b) => a.from - b.from);
  for (const e of entries) builder.add(e.from, e.to, e.deco);
  entries.length = 0;
}

function addInlinePairedDecorations(
  removedText: string,
  removedBase: number,
  addedText: string,
  addedBase: number,
  builderA: RangeSetBuilder<Decoration>,
  builderB: RangeSetBuilder<Decoration>,
  diffLevel: DiffLevel
): void {
  const entriesA: DecoEntry[] = [];
  const entriesB: DecoEntry[] = [];

  const diffFn: (a: string, b: string) => Change[] =
    diffLevel === "word" ? diffWords : diffChars;

  const changes = diffFn(removedText, addedText);
  const removedMark = Decoration.mark({ attributes: { class: "diff-mark-removed" } });
  const addedMark = Decoration.mark({ attributes: { class: "diff-mark-added" } });

  let posR = removedBase;
  let posA = addedBase;
  for (const change of changes) {
    const len = change.value.length;
    if (change.removed) {
      if (len > 0) entriesA.push({ from: posR, to: posR + len, deco: removedMark });
      posR += len;
    } else if (change.added) {
      if (len > 0) entriesB.push({ from: posA, to: posA + len, deco: addedMark });
      posA += len;
    } else {
      posR += len;
      posA += len;
    }
  }

  flushDecos(entriesA, builderA);
  flushDecos(entriesB, builderB);
}

function addInlineChunkDecorations(
  text: string,
  baseOffset: number,
  builder: RangeSetBuilder<Decoration>,
  markDeco: Decoration
): void {
  const entries: DecoEntry[] = [];
  const lines = text.split("\n");
  const count = countTextLines(text);
  let offset = baseOffset;
  for (let i = 0; i < count; i++) {
    if (lines[i].trim().length > 0) {
      entries.push({ from: offset, to: offset + lines[i].length, deco: markDeco });
    }
    offset += lines[i].length + 1;
  }
  flushDecos(entries, builder);
}

export const setDiffDecorations = StateEffect.define<{
  decorationsA: DecorationSet;
  decorationsB: DecorationSet;
}>();

export function computeDiffDecorations(
  textA: string,
  textB: string,
  diffLevel: DiffLevel
): { decorationsA: DecorationSet; decorationsB: DecorationSet } {
  if (!textA && !textB) {
    return { decorationsA: Decoration.none, decorationsB: Decoration.none };
  }

  const builderA = new RangeSetBuilder<Decoration>();
  const builderB = new RangeSetBuilder<Decoration>();

  const lineChanges = smartLineDiff(textA, textB);

  const removedInline = Decoration.mark({ attributes: { class: "diff-mark-removed" } });
  const addedInline = Decoration.mark({ attributes: { class: "diff-mark-added" } });

  let posA = 0;
  let posB = 0;

  for (let i = 0; i < lineChanges.length; i++) {
    const change = lineChanges[i];
    const len = change.value.length;

    if (change.removed) {
      const next = lineChanges[i + 1];
      if (diffLevel !== "line" && next && next.added) {
        addInlinePairedDecorations(
          change.value, posA,
          next.value, posB,
          builderA, builderB,
          diffLevel
        );
        i++;
        posA += len;
        posB += next.value.length;
      } else {
        addInlineChunkDecorations(change.value, posA, builderA, removedInline);
        posA += len;
      }
    } else if (change.added) {
      const prev = lineChanges[i - 1];
      if (diffLevel !== "line" && prev && prev.removed) {
        posB += len;
      } else {
        addInlineChunkDecorations(change.value, posB, builderB, addedInline);
        posB += len;
      }
    } else {
      posA += len;
      posB += len;
    }
  }

  return {
    decorationsA: builderA.finish(),
    decorationsB: builderB.finish(),
  };
}

export function useDiff(
  textA: string,
  textB: string,
  diffLevel: DiffLevel
): { decorationsA: DecorationSet; decorationsB: DecorationSet } {
  return useMemo(
    () => computeDiffDecorations(textA, textB, diffLevel),
    [textA, textB, diffLevel]
  );
}

// ── 行对应关系（用于光标联动）──────────────────────────────────────

export interface LineMapping {
  aToB: number[]; // index = A 行号(1-based), value = B 行号(0 = 无对应)
  bToA: number[]; // index = B 行号(1-based), value = A 行号(0 = 无对应)
}

export function computeLineMapping(textA: string, textB: string): LineMapping {
  const linesA = textA ? textA.split("\n") : [];
  const linesB = textB ? textB.split("\n") : [];
  const aLen = textA ? (textA.endsWith("\n") ? linesA.length - 1 : linesA.length) : 0;
  const bLen = textB ? (textB.endsWith("\n") ? linesB.length - 1 : linesB.length) : 0;

  // 初始化为 0（无对应）
  const aToB = new Array(aLen + 1).fill(0);
  const bToA = new Array(bLen + 1).fill(0);

  const changes = smartLineDiff(textA, textB);
  let la = 1; // 当前 A 行号
  let lb = 1; // 当前 B 行号

  for (let i = 0; i < changes.length; i++) {
    const cur = changes[i];

    if (cur.removed) {
      const next = changes[i + 1];
      if (next && next.added) {
        const n = countTextLines(cur.value);
        const m = countTextLines(next.value);

        // 配对块：按比例映射
        for (let j = 0; j < n; j++) {
          const mappedLb = lb + Math.round((j / Math.max(n - 1, 1)) * Math.max(m - 1, 0));
          // 确保不越界
          const safeLb = Math.min(mappedLb, lb + m - 1);
          aToB[la + j] = safeLb;
          bToA[safeLb] = la + j;
        }

        la += n;
        lb += m;
        i++;
      } else {
        // 未配对 removed：无对应
        const n = countTextLines(cur.value);
        la += n;
      }
    } else if (cur.added) {
      // 未配对 added：无对应
      const m = countTextLines(cur.value);
      lb += m;
    } else {
      // unchanged：1:1 映射
      const n = countTextLines(cur.value);
      for (let j = 0; j < n; j++) {
        aToB[la + j] = lb + j;
        bToA[lb + j] = la + j;
      }
      la += n;
      lb += n;
    }
  }

  return { aToB, bToA };
}

// ── StateField：左侧编辑器 ─────────────────────────────────────────

export const diffFieldA = StateField.define<DecorationSet>({
  create() { return Decoration.none; },
  update(decorations, tr) {
    for (const e of tr.effects) {
      if (e.is(setDiffDecorations)) return e.value.decorationsA;
    }
    return decorations.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const diffFieldB = StateField.define<DecorationSet>({
  create() { return Decoration.none; },
  update(decorations, tr) {
    for (const e of tr.effects) {
      if (e.is(setDiffDecorations)) return e.value.decorationsB;
    }
    return decorations.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

// ── 光标行高亮联动 ──────────────────────────────────────────────────

export const setHighlightLine = StateEffect.define<number>();

export const highlightLineField = StateField.define<DecorationSet>({
  create() { return Decoration.none; },
  update(decorations, tr) {
    for (const e of tr.effects) {
      if (e.is(setHighlightLine)) {
        const lineNum = e.value;
        if (lineNum < 1) return Decoration.none;
        const doc = tr.state.doc;
        if (lineNum > doc.lines) return Decoration.none;
        const line = doc.line(lineNum);
        const builder = new RangeSetBuilder<Decoration>();
        builder.add(line.from, line.from, Decoration.line({
          attributes: { class: "cursor-highlight-line" },
        }));
        return builder.finish();
      }
    }
    return decorations.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});
