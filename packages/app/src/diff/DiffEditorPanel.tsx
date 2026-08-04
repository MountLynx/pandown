import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EditorView,
  lineNumbers,
  highlightSpecialChars,
  drawSelection,
  keymap,
} from "@codemirror/view";
import { EditorState, Compartment } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { pandownLineSpacing } from "@pandown/editor";
import type { EditorSide, DiffLevel } from "./types.ts";
import {
  diffFieldA,
  diffFieldB,
  highlightLineField,
  setDiffDecorations,
  setHighlightLine,
  computeDiffDecorations,
  computeLineMapping,
} from "./useDiff.ts";
import { useScrollSync } from "./useScrollSync.ts";
import { processText } from "./textProcessor.ts";

const wrapCompartment = new Compartment();

interface EditorPanelProps {
  side: EditorSide;
  text: string;
  onTextChange: (text: string) => void;
  onCursorLine: (side: EditorSide, line: number) => void;
  wordWrap: boolean;
  diffLevel: DiffLevel;
  viewRef: React.MutableRefObject<EditorView | null>;
  autoConvert: boolean;
  /** 行距（与主编辑区一致，pandownLineSpacing 同款语义）。 */
  lineSpacing: number;
}

/**
 * CodeMirror 6 编辑器封装：支持粘贴自动转换、换行、diff 装饰。
 * 与 diff 工具原文同构，样式改为 pandown 主题（.pd-diff-editor）。
 */
export function DiffEditorPanel({
  side,
  text,
  onTextChange,
  onCursorLine,
  wordWrap,
  diffLevel,
  viewRef,
  autoConvert,
  lineSpacing,
}: EditorPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorViewRef = useRef<EditorView | null>(null);
  const isInternalChange = useRef(false);
  const autoConvertRef = useRef(autoConvert);
  autoConvertRef.current = autoConvert;
  // ref 方式保持始终访问最新的回调，避免 useEffect 闭包陈旧
  const onCursorLineRef = useRef(onCursorLine);
  onCursorLineRef.current = onCursorLine;
  const onTextChangeRef = useRef(onTextChange);
  onTextChangeRef.current = onTextChange;

  useEffect(() => {
    if (!containerRef.current) return;

    const pasteHandler = EditorView.domEventHandlers({
      paste(event, view) {
        if (!autoConvertRef.current) return false;
        const clipboard = event.clipboardData;
        const pasted = clipboard?.getData("text/plain");
        if (pasted != null) {
          event.preventDefault();
          view.dispatch(view.state.replaceSelection(processText(pasted)));
          return true;
        }
        return false;
      },
    });

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && !isInternalChange.current) {
        onTextChangeRef.current(update.state.doc.toString());
      }
      if (update.selectionSet) {
        const pos = update.state.selection.main.head;
        const line = update.state.doc.lineAt(pos).number;
        onCursorLineRef.current(side, line);
      }
    });

    const view = new EditorView({
      state: EditorState.create({
        doc: text,
        extensions: [
          lineNumbers(),
          highlightSpecialChars(),
          drawSelection(),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          pasteHandler,
          highlightLineField,
          updateListener,
          ...(side === "left" ? [diffFieldA] : [diffFieldB]),
          wrapCompartment.of(wordWrap ? EditorView.lineWrapping : []),
          // 行距与主编辑区一致（替换原硬编码 lineHeight 1.6）
          pandownLineSpacing(lineSpacing),
          EditorView.theme({
            "&": {
              height: "100%",
              fontSize: "14px",
            },
            // 增强选区颜色，确保在任意背景色上都显眼
            "&.cm-focused .cm-selectionBackground": {
              backgroundColor: "#3b82f6",
            },
            ".cm-selectionBackground": {
              backgroundColor: "#93c5fd",
            },
          }),
        ],
      }),
      parent: containerRef.current,
    });

    editorViewRef.current = view;
    viewRef.current = view;

    return () => {
      view.destroy();
      editorViewRef.current = null;
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side]);

  useEffect(() => {
    const view = editorViewRef.current;
    if (!view) return;

    view.dispatch({
      effects: wrapCompartment.reconfigure(
        wordWrap ? [EditorView.lineWrapping] : []
      ),
    });
  }, [wordWrap]);

  useEffect(() => {
    const view = editorViewRef.current;
    if (!view) return;

    const currentText = view.state.doc.toString();
    if (currentText !== text) {
      isInternalChange.current = true;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
      });
      isInternalChange.current = false;
    }
  }, [text]);

  return (
    <div className="pd-diff-panel">
      <div className="pd-diff-panel-header">
        {side === "left" ? "原文 (A)" : "改后 (B)"}
      </div>
      <div className="pd-diff-panel-editor" ref={containerRef} />
    </div>
  );
}

/**
 * 双栏 diff 编辑器：左右各一个 CodeMirror，diff 高亮 + 滚动/光标联动。
 * 左栏为选中原文（可改），右栏为改后文本，右栏变化实时通知父级。
 * rightInitialText：右栏初始文本（默认与左栏相同）——进入工具时自动
 * 行句化由调用方传入 processText(原文) 实现。
 */
export function DiffEditor({
  initialText,
  onTextChange,
  lineSpacing = 1.5,
  rightInitialText,
}: {
  initialText: string;
  onTextChange: (textB: string) => void;
  /** 行距（与主编辑区一致）。 */
  lineSpacing?: number;
  /** 右栏初始文本；缺省时与左栏相同。 */
  rightInitialText?: string;
}) {
  const [textA, setTextA] = useState(initialText);
  const [textB, setTextB] = useState(rightInitialText ?? initialText);
  const [diffLevel, setDiffLevel] = useState<DiffLevel>("word");
  const [wordWrap, setWordWrap] = useState(true);
  const [autoConvert, setAutoConvert] = useState(true);
  const [cursorLine, setCursorLine] = useState<{ side: EditorSide; line: number }>({
    side: "right",
    line: 1,
  });

  const leftRef = useRef<EditorView | null>(null);
  const rightRef = useRef<EditorView | null>(null);

  const lineMap = useMemo(
    () => computeLineMapping(textA, textB),
    [textA, textB]
  );

  useScrollSync(lineMap, { leftRef, rightRef });

  const handleCursorLine = useCallback((side: EditorSide, line: number) => {
    setCursorLine((prev) => {
      if (prev.side === side && prev.line === line) return prev;
      return { side, line };
    });
  }, []);

  // 光标联动高亮：任一栏光标变化时，更新两侧高亮
  useEffect(() => {
    const viewA = leftRef.current;
    const viewB = rightRef.current;
    if (!viewA || !viewB) return;

    const { side, line } = cursorLine;
    if (side === "left") {
      const mapped = lineMap.aToB[line] || 0;
      viewA.dispatch({ effects: setHighlightLine.of(line) });
      viewB.dispatch({ effects: setHighlightLine.of(mapped) });
    } else {
      const mapped = lineMap.bToA[line] || 0;
      viewA.dispatch({ effects: setHighlightLine.of(mapped) });
      viewB.dispatch({ effects: setHighlightLine.of(line) });
    }
  }, [cursorLine, lineMap]);

  // 计算 diff 装饰
  useEffect(() => {
    const viewA = leftRef.current;
    const viewB = rightRef.current;
    if (!viewA || !viewB) return;

    const { decorationsA, decorationsB } = computeDiffDecorations(textA, textB, diffLevel);
    const effect = setDiffDecorations.of({ decorationsA, decorationsB });

    viewA.dispatch({ effects: effect });
    viewB.dispatch({ effects: effect });
  }, [textA, textB, diffLevel]);

  // 通知父级"改后"文本变化
  useEffect(() => {
    onTextChange(textB);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textB]);

  return (
    <div className="pd-diff-editors">
      <div className="pd-diff-toolbar">
        <label className="pd-diff-toolbar-label">
          差异级别:
          <select
            className="pd-diff-select"
            value={diffLevel}
            onChange={(e) => setDiffLevel(e.target.value as DiffLevel)}
          >
            <option value="line">行级</option>
            <option value="word">单词级</option>
            <option value="char">字符级</option>
          </select>
        </label>
        <span className="pd-diff-divider">|</span>
        <label className="pd-diff-toolbar-check">
          <input
            type="checkbox"
            checked={autoConvert}
            onChange={(e) => setAutoConvert(e.target.checked)}
          />
          粘贴自动转句行
        </label>
        <span className="pd-diff-divider">|</span>
        <label className="pd-diff-toolbar-check">
          <input
            type="checkbox"
            checked={wordWrap}
            onChange={(e) => setWordWrap(e.target.checked)}
          />
          自动换行
        </label>
      </div>

      <div className="pd-diff-panes">
        <DiffEditorPanel
          side="left"
          text={textA}
          onTextChange={setTextA}
          onCursorLine={handleCursorLine}
          wordWrap={wordWrap}
          diffLevel={diffLevel}
          viewRef={leftRef}
          autoConvert={autoConvert}
          lineSpacing={lineSpacing}
        />
        <DiffEditorPanel
          side="right"
          text={textB}
          onTextChange={setTextB}
          onCursorLine={handleCursorLine}
          wordWrap={wordWrap}
          diffLevel={diffLevel}
          viewRef={rightRef}
          autoConvert={autoConvert}
          lineSpacing={lineSpacing}
        />
      </div>
    </div>
  );
}
