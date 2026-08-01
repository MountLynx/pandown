import { useEffect, useRef } from "react";
import type { EditorView } from "@codemirror/view";
import type { LineMapping } from "./useDiff.ts";

/**
 * 在映射数组中搜索与 lineNum 最近的已映射行。
 * 先向上搜索（小行号），再向下搜索（大行号），offset 相同优先向上。
 */
function findNearestMapped(
  lineNum: number,
  mapping: number[],
  maxSearch: number
): number | null {
  for (let offset = 0; offset <= maxSearch; offset++) {
    const up = lineNum - offset;
    if (up >= 1 && up < mapping.length && mapping[up] > 0) return mapping[up];
    const down = lineNum + offset;
    if (down >= 1 && down < mapping.length && mapping[down] > 0 && down !== up) return mapping[down];
  }
  return null;
}

/**
 * 同步两个 CodeMirror 编辑器的滚动，使对应行垂直对齐。
 *
 * 当提供了 lineMap 时，滚动源编辑器后将通过行对应关系计算目标编辑器
 * 的 scrollTop，使匹配行在同一垂直位置；未提供则回退为简单的 scrollTop 复制。
 */
export function useScrollSync(
  lineMap: LineMapping,
  views: { leftRef: React.MutableRefObject<EditorView | null>; rightRef: React.MutableRefObject<EditorView | null> }
): void {
  // 用 ref 保持始终访问最新 lineMap，避免 useEffect 因依赖变化重复绑定
  const lineMapRef = useRef(lineMap);
  lineMapRef.current = lineMap;

  useEffect(() => {
    const leftView = views.leftRef.current;
    const rightView = views.rightRef.current;
    if (!leftView || !rightView) return;

    let isSyncing = false;

    const sync = (source: EditorView, target: EditorView, mapping: number[]) => {
      if (isSyncing) return;
      isSyncing = true;

      if (mapping.length > 1) {
        // 找到源视口顶部所在的行
        const scrollTop = source.scrollDOM.scrollTop;
        const block = source.elementAtHeight(scrollTop);
        const docLine = source.state.doc.lineAt(block.from);
        const srcLine = docLine.number;

        // 通过映射找到目标行号
        let tgtLine = srcLine >= 1 && srcLine < mapping.length ? mapping[srcLine] : 0;
        if (tgtLine <= 0) {
          const nearest = findNearestMapped(srcLine, mapping, 200);
          if (nearest != null) tgtLine = nearest;
        }

        if (tgtLine > 0 && tgtLine <= target.state.doc.lines) {
          const targetDocLine = target.state.doc.line(tgtLine);
          const targetBlock = target.lineBlockAt(targetDocLine.from);
          target.scrollDOM.scrollTop = targetBlock.top;
        } else {
          // 回退：直接复制 scrollTop
          target.scrollDOM.scrollTop = scrollTop;
        }
      } else {
        target.scrollDOM.scrollTop = source.scrollDOM.scrollTop;
      }

      requestAnimationFrame(() => {
        isSyncing = false;
      });
    };

    const onLeftScroll = () => sync(leftView, rightView, lineMapRef.current?.aToB ?? []);
    const onRightScroll = () => sync(rightView, leftView, lineMapRef.current?.bToA ?? []);

    leftView.scrollDOM.addEventListener("scroll", onLeftScroll, { passive: true });
    rightView.scrollDOM.addEventListener("scroll", onRightScroll, { passive: true });

    return () => {
      leftView.scrollDOM.removeEventListener("scroll", onLeftScroll);
      rightView.scrollDOM.removeEventListener("scroll", onRightScroll);
    };
    // 仅在两个视图挂载完成后绑定一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [views.leftRef, views.rightRef]);
}
