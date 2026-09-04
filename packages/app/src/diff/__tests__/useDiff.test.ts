import { describe, it, expect } from 'vitest';
import { ChangeSet } from '@codemirror/state';
import type { DecorationSet } from '@codemirror/view';
import { diffLines } from 'diff';
import { computeDiffDecorations, refineLineChanges } from '../useDiff.ts';
import { processText } from '../textProcessor.ts';

/** 模拟"在文档末尾输入一个字符"的 transaction（真实 changeset，非空）。 */
function mapWithInsertion(decorations: DecorationSet, docLength: number): () => void {
  const changes = ChangeSet.of([{ from: docLength, to: docLength, insert: "x" }], docLength);
  return () => decorations.map(changes);
}

describe('refineLineChanges', () => {
  it('preserves total removed/added length (no phantom newline, no dropped empty lines)', () => {
    const cases: Array<[string, string]> = [
      // 末行无 "\n" 的配对块：旧实现强加 "\n" 使长度 +1
      ['same\nA-line', 'same\nB-line'],
      // 含空行的配对块：旧实现 filter 丢弃空行使长度 -1
      ['same\nA\n\nC-line', 'same\nB\n\nC-line'],
      // 整段替换（单 removed+added 配对块）
      ['alpha0 alpha0 word.', 'zeta0 zeta0 word.\neta1 eta1 word.'],
    ];

    for (const [textA, textB] of cases) {
      const raw = diffLines(textA, textB);
      const refined = refineLineChanges(raw);
      for (const side of ['removed', 'added'] as const) {
        const sumRaw = raw.filter((c) => c[side]).reduce((s, c) => s + c.value.length, 0);
        const sumRefined = refined.filter((c) => c[side]).reduce((s, c) => s + c.value.length, 0);
        expect(
          sumRefined,
          `${side} length drift for ${JSON.stringify(textA)} vs ${JSON.stringify(textB)}`
        ).toBe(sumRaw);
      }
    }
  });
});

describe('computeDiffDecorations', () => {
  it('never produces decoration positions beyond the document end', () => {
    // 左栏与右栏整体构成单个 removed+added 配对块，且右栏末行无结尾换行。
    // 旧实现 refineLineChanges 给配对块强行追加 "\n"（幻影换行），使 diffWords
    // 的 mark 延伸到文档末尾之后；下一次输入/删除（真实 changeset）在
    // diffFieldB.update 里 map 时抛 RangeError: Position ... is out of range。
    const textA = 'alpha0 alpha0 word.';
    const textB = 'zeta0 zeta0 word.\neta1 eta1 word.';

    const { decorationsA, decorationsB } = computeDiffDecorations(textA, textB, 'word');

    expect(mapWithInsertion(decorationsA, textA.length)).not.toThrow();
    expect(mapWithInsertion(decorationsB, textB.length)).not.toThrow();
  });

  it('matches the reported regression: pasted paragraph overflows by exactly 1', () => {
    // 用户报错: RangeError: Position 1037 is out of range for changeset of length 1036
    const pasted = [
      'Granule physicochemical properties improved alongside morphological changes.',
      'Density increased exponentially (R\u00b2 = 0.928) from 16.4 to 33.8 g VSS/L, then stabilized at 32.8 \u00b1 1.7 g VSS/L (Fig. 2b).',
      'The AGS-to-MBGS transformation produced more compact granules.',
      'Mean diameter increased from 0.48 to 1.47 mm (Fig. 2b), driven by outward growth of filamentous cyanobacteria that formed tentacle-like structures (Fig. 2).',
      'Pigment changes supported this outward growth.',
      'Total chlorophyll rose and stabilized at ~8.1 \u00b1 0.5 mg/g VSS (Fig. 2b).',
      'The Chl-a/b ratio increased (Fig. 2b) and phycobilin content rose (Fig. 2c), indicating cyanobacteria outcompeted other phototrophs.',
      'Thus, cyanobacterial proliferation and colonization drove the morphological evolution of the three MBGS types.',
      'Total EPS increased from 108.06 to 148.25 mg/g VSS (Fig. 2c), while the PN/PS ratio shifted from 2.0 to 3.5.',
      'This protein-dominated EPS enhances hydrophobicity and reduces the aggregation energy barrier, improving structural stability (Zhang et al. 2022).',
    ].join(' ');

    const textA = [
      'This functional maturation was reflected in the evolution of the DO plateau, which resulted from a dynamic balance between photosynthetic oxygen production and heterotrophic oxygen consumption (Fig. S3b); the plateau rose from an initial 0.39 \u00b1 0.07 mg/L to a stable 2.00 \u00b1 0.02 mg/L.',
      'Collectively, these metrics demonstrate that a mature and functionally stable granular consortium was rapidly established, sustaining an efficient photosynthetic oxygen supply and a robust structure without the prolonged lag phase typical of de-novo granulation.',
    ].join('\n');
    const textB = processText(pasted);

    expect(textB.length).toBe(1036);
    const { decorationsB } = computeDiffDecorations(textA, textB, 'word');
    expect(mapWithInsertion(decorationsB, textB.length)).not.toThrow();
  });
});
