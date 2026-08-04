import {
  RangeSet,
  StateEffect,
  StateField,
  type Extension,
  type Range,
  type Text,
} from "@codemirror/state";
import { GutterMarker, gutter, type ViewUpdate } from "@codemirror/view";
import type { DiffLineType, DiffRange } from "./parse-unified-diff.ts";

/** 更新 diff 标记集合的 effect（可随时 dispatch，无需重建 EditorView）。 */
export const setDiffRanges = StateEffect.define<readonly DiffRange[]>();

class DiffGutterMarker extends GutterMarker {
  constructor(readonly type: DiffLineType) {
    super();
  }

  eq(other: DiffGutterMarker): boolean {
    return other.type === this.type;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = `pd-diff-${this.type}`;
    return span;
  }
}

function buildMarkers(
  doc: Text,
  ranges: readonly DiffRange[],
): RangeSet<GutterMarker> {
  const markers: Range<GutterMarker>[] = [];
  for (const r of ranges) {
    if (r.line < 1 || r.line > doc.lines) continue;
    const from = doc.line(r.line).from;
    markers.push(new DiffGutterMarker(r.type).range(from, from));
  }
  return RangeSet.of(markers, true);
}

const diffMarkersField = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(markers, tr) {
    let next = markers.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setDiffRanges)) {
        next = buildMarkers(tr.state.doc, effect.value);
      }
    }
    return next;
  },
});

/**
 * 行号区域 diff 提示扩展：新增一条窄 gutter（.cm-pandown-diff-gutter），
 * 已跟踪文件的改动行显示彩色标记（修改蓝 / 新增绿 / 删除位置红线）。
 * 通过 Compartment reconfigure 传入新 ranges 即可更新，不重建 EditorView。
 * 初始/新 ranges 经 StateField.init 注入（StateEffect 实例不是合法 extension
 * 值，无法直接放进扩展数组；init 覆盖在 reconfigure 时也会重新执行）。
 */
export function diffGutterExtension(ranges: readonly DiffRange[]): Extension {
  return [
    diffMarkersField.init((state) => buildMarkers(state.doc, ranges)),
    gutter({
      class: "cm-pandown-diff-gutter",
      markers: (view) => view.state.field(diffMarkersField),
      lineMarkerChange: (update: ViewUpdate) =>
        update.docChanged ||
        update.transactions.some((tr) =>
          tr.effects.some((effect) => effect.is(setDiffRanges)),
        ),
      initialSpacer: () => new DiffGutterMarker("added"),
    }),
  ];
}
