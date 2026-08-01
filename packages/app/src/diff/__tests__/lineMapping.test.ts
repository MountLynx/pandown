import { describe, it, expect } from 'vitest';
import { computeLineMapping } from '../useDiff.ts';
import { processText } from '../textProcessor.ts';

describe('computeLineMapping', () => {
  it('maps identical texts 1:1', () => {
    const { aToB } = computeLineMapping('A\nB\nC', 'A\nB\nC');
    expect(aToB[1]).toBe(1);
    expect(aToB[2]).toBe(2);
    expect(aToB[3]).toBe(3);
  });

  it('maps lines when B has insertions', () => {
    // A: 3 lines, B: 5 lines (2 inserted in middle)
    const { aToB, bToA } = computeLineMapping('A\nB\nC', 'A\nB\nX\nY\nC');
    // Line 3 in A (C) should map to line 5 in B (C)
    expect(aToB[3]).toBe(5);
    // Inserted lines X, Y have no mapping
    expect(bToA[3]).toBe(0);
    expect(bToA[4]).toBe(0);
  });

  it('maps lines when A has deletions', () => {
    // A: 5 lines (C, D are deleted), B: 3 lines
    const { aToB } = computeLineMapping('A\nB\nC\nD\nE', 'A\nB\nE');
    // Line 1-2 unchanged, 3-4 deleted (no mapping), 5 (E) -> 3 (E)
    expect(aToB[1]).toBe(1);
    expect(aToB[2]).toBe(2);
    expect(aToB[3]).toBe(0); // deleted, no mapping
    expect(aToB[4]).toBe(0); // deleted, no mapping
    expect(aToB[5]).toBe(3); // E in A -> E in B line 3
  });

  it('maps lines with replacement (1:1)', () => {
    const { aToB } = computeLineMapping('A\nB\nC', 'A\nX\nC');
    expect(aToB[1]).toBe(1);
    expect(aToB[2]).toBe(2); // B and X in corresponding positions
    expect(aToB[3]).toBe(3);
  });

  it('maps lines with replacement (multi-line)', () => {
    const { aToB } = computeLineMapping('A\nB\nC\nD\nE', 'A\nB\nX\nY\nZ\nD\nE');
    // C,D (A lines 3-4) replaced by X,Y,Z (B lines 3-5), E (A line 5) -> E (B line 7)
    expect(aToB[1]).toBe(1); // A
    expect(aToB[2]).toBe(2); // B
    expect(aToB[3]).toBe(3); // C -> X (proportional)
    expect(aToB[5]).toBe(7); // E -> E
  });

  it('maps paragraph-style text on raw text (matching editor content)', () => {
    const rawA = 'Hello world. This is a test.\nGoodbye.';
    const rawB = 'Hello world. This is a test.\nFarewell.';
    const { aToB } = computeLineMapping(rawA, rawB);
    // Cursor on rawA line 2 ("Goodbye.") -> maps to rawB line 2 ("Farewell.")
    expect(aToB[2]).toBe(2);
    expect(aToB[1]).toBe(1);
  });

  it('handles proportional mapping in unequal paired blocks', () => {
    // 5 removed + 3 added -> proportional mapping assigns each removed line a B counterpart
    const textA = 'A\nB\nC\nD\nE\nF\nG';
    const textB = 'A\nB\nX\nY\nZ';
    const { aToB } = computeLineMapping(textA, textB);
    expect(aToB[1]).toBe(1);
    expect(aToB[2]).toBe(2);
    // All 5 removed lines get a proportional mapping to 3 added lines
    expect(aToB[3]).toBeGreaterThan(0);
    expect(aToB[7]).toBeGreaterThan(0);
  });

  it('maps user-provided academic text correctly', () => {
    const textA = [
      'As the morphology of the granules changed, the physicochemical properties of the sludge are also continuously evolved.',
      'The physicochemical properties of the granules further reflected the rapid establishment and subsequent stability achieved by the pre-granulated co-inoculation strategy.',
      'As shown in Fig. 2b, the granule density in the MBGS system exhibited an exponential increase (R\u00b2 = 0.928) during photogranulation, rising from 16.4 to 33.8 g VSS/L, and subsequently stabilized at 32.8 \u00b1 1.7 g VSS/L, suggesting that the transformation from AGS to MBGS can produce more compact granules (van den Berg et al., 2023).',
      'Particle size analysis (Fig. 2b) indicated that the mean diameter continuously increased from 480 \u00b5m to 1465 \u00b5m.',
      'This enlargement may be attributed to the outward growth of filamentous cyanobacteria, which formed \u201ctentacle\u201d-like structures after MBGS maturation.',
      'The proliferation of filamentous cyanobacteria was evidenced by the rise in phycobilin content, which reached 72.15 mg/g VSS (Fig. 2d).',
      'The total EPS content increased continuously from 108.06 to 148.25 mg/g VSS (Fig. 2c), accompanied by a marked shift in the PN/PS ratio from 2.0 to 3.5.',
      'This protein-dominated EPS profile is known to enhance hydrophobicity and reduce the energy barrier for aggregation, thereby promoting granular structural stability (Zhang et al., 2022).',
      'Photosynthetic indicators also improved and then stabilized: the specific oxygen production rate (SOPR) settled at 20.9 \u00b1 1.2 mg O2/(L\u00b7g VSS\u00b7h), and the maximum quantum yield of PSII (Fv/Fm) and the electron transport rate (ETR) remained steady around 0.49 and 145, respectively (Fig. S3).',
      'This functional maturation was reflected in the evolution of the DO plateau, which resulted from a dynamic balance between photosynthetic oxygen production and heterotrophic oxygen consumption (Fig. S3b); the plateau rose from an initial 0.39 \u00b1 0.07 mg/L to a stable 2.00 \u00b1 0.02 mg/L.',
      'Collectively, these metrics demonstrate that a mature and functionally stable granular consortium was rapidly established, sustaining an efficient photosynthetic oxygen supply and a robust structure without the prolonged lag phase typical of de-novo granulation.',
    ].join('\n');

    const textB = [
      'Accompanying the morphology evolution, the overall physicochemical properties of the granules within the reactor gradually improved.',
      'As shown in Fig. 2b, the granule density initially exhibited an exponential increase (R2 = 0.928) during AGS photogranulation, rising from 16.4 to 33.8 g VSS/L, and subsequently stabilized at 32.8 \u00b1 1.7 g VSS/L, suggesting that the transformation from AGS to MBGS produced more compact granules (van den Berg et al., 2023).',
      'Granule size analysis indicated that the mean diameter continuously increased from 0.48 to 1.47 mm (Fig. 2b).',
      'This enlargement could be attributed to the outward growth of filamentous cyanobacteria, which formed \u201ctentacle\u201d-like structures after MBGS maturation.',
      'The total EPS content increased continuously from 108.06 to 148.25 mg/g VSS (Fig. 2c), accompanied by a marked shift in the PN/PS ratio from 2.0 to 3.5.',
      'This PN-dominated EPS profile is known to enhance hydrophobicity and reduce the energy barrier for aggregation, thereby promoting granular structural stability (Zhang et al., 2022).',
      'Photosynthetic indicators also improved and then stabilized: the specific oxygen production rate (SOPR) settled at 20.9 \u00b1 1.2 mg O2/(g VSS\u00b7L\u00b7h), while the maximum quantum yield of PSII (Fv/Fm) and the electron transport rate (ETR) remained steady around 0.49 and 145, respectively (Fig. S3).',
      'This functional maturation was reflected in the evolution of the DO plateau from an initial 0.39 \u00b1 0.07 mg/L to a stable 2.00 \u00b1 0.02 mg/L, which resulted from a dynamic balance between photosynthetic oxygen production and microbial oxygen consumption (Fig. S3).',
      'Collectively, these metrics demonstrate that a mature and functionally stable granular consortium was rapidly established after co-inoculating MBGS and AGS, sustaining an efficient photosynthetic oxygen supply and a robust structure without the prolonged lag phase typical of de novo granulation.',
    ].join('\n');

    const { aToB, bToA } = computeLineMapping(textA, textB);

    // Verify key correspondences
    // A3 (Fig 2b granule density) -> B2 (Fig 2b granule density)
    expect(aToB[3]).toBe(2);
    // A4 (particle size) -> B3 (granule size analysis)
    expect(aToB[4]).toBe(3);
    // A5 (enlargement, tentacle) -> B4 (enlargement, tentacle)
    expect(aToB[5]).toBe(4);
    // A6 (phycobilin) has NO correspondence in B -> 0
    expect(aToB[6]).toBe(0);
    // A7 (EPS content) -> B5 (EPS content) - exact match
    expect(aToB[7]).toBe(5);
    // A8 (PN/PS ratio) -> B6 (PN/PS ratio)
    expect(aToB[8]).toBe(6);
    // A9 (photosynthetic indicators) -> B7 (photosynthetic indicators)
    expect(aToB[9]).toBe(7);
    // A10 (DO plateau) -> B8 (DO plateau)
    expect(aToB[10]).toBe(8);
    // A11 (conclusion) -> B9 (conclusion)
    expect(aToB[11]).toBe(9);

    // Verify bToA: B2 -> A3
    expect(bToA[2]).toBe(3);
  });

  it('processText on already-line-formatted text is a no-op', () => {
    const text = 'Line one.\nLine two.\nLine three.';
    expect(processText(text)).toBe(text);
  });
});
