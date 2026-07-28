import { useRef, useState, useCallback } from "react";
import { CustomTitleBar } from "./components/CustomTitleBar.tsx";
import { MenuBar } from "./components/MenuBar.tsx";
import { Outline } from "./components/Outline.tsx";
import { Editor, type EditorHandle } from "./components/Editor.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";

const MENU_CONFIG = [
  {
    label: "文件",
    items: [
      { label: "打开文件", shortcut: "Ctrl+O" },
      { label: "保存", shortcut: "Ctrl+S" },
      { label: "另存为…", shortcut: "Ctrl+Shift+S" },
      { separator: true, label: "" },
      { label: "关闭", shortcut: "Ctrl+W" },
    ] as const,
  },
  {
    label: "编辑",
    items: [
      { label: "撤销", shortcut: "Ctrl+Z" },
      { label: "重做", shortcut: "Ctrl+Y" },
      { separator: true, label: "" },
      { label: "剪切", shortcut: "Ctrl+X" },
      { label: "复制", shortcut: "Ctrl+C" },
      { label: "粘贴", shortcut: "Ctrl+V" },
    ] as const,
  },
  {
    label: "格式",
    disabled: true,
    items: [{ label: "格式设置…" }] as const,
  },
];

export function App() {
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);
  const [showSettings, setShowSettings] = useState(false);
  const editorRef = useRef<EditorHandle | null>(null);

  const handleOpen = useCallback(() => {
    editorRef.current?.openFile();
  }, []);

  const handleSave = useCallback(() => {
    editorRef.current?.saveFile();
  }, []);

  const handleExport = useCallback(() => {
    editorRef.current?.exportDoc();
  }, []);

  const handleJumpToHeading = useCallback((pos: number) => {
    editorRef.current?.reloadDoc(""); // not needed — the jump will go through view
    // The outline jump uses EditorView directly, handled inside Editor
  }, []);

  // Build menu with real actions
  const menuGroups = [
    {
      label: "文件",
      items: [
        { label: "打开文件", shortcut: "Ctrl+O", action: handleOpen },
        { label: "保存", shortcut: "Ctrl+S", action: handleSave },
        { separator: true, label: "" },
        { label: "导出文档…", action: handleExport },
        { separator: true, label: "" },
        { label: "关闭", shortcut: "Ctrl+W" },
      ],
    },
    {
      label: "编辑",
      items: [
        { label: "撤销", shortcut: "Ctrl+Z" },
        { label: "重做", shortcut: "Ctrl+Y" },
        { separator: true, label: "" },
        { label: "剪切", shortcut: "Ctrl+X" },
        { label: "复制", shortcut: "Ctrl+C" },
        { label: "粘贴", shortcut: "Ctrl+V" },
      ],
    },
    {
      label: "格式",
      disabled: true,
      items: [{ label: "格式设置…" }],
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg-surface)" }}>
      <CustomTitleBar />
      <MenuBar
        groups={menuGroups}
        onOpenSettings={() => setShowSettings(true)}
        onExport={handleExport}
      />
      <div className="pandown-body">
        <Outline
          headings={headings}
          onJumpTo={(pos) => editorRef.current?.jumpTo(pos)}
        />
        <div className="pandown-editor-container">
          <Editor
            onHeadingsChange={setHeadings}
            editorRef={editorRef as any}
          />
        </div>
      </div>
      {showSettings && (
        <SettingsPanel onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
