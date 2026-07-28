import { useRef, useState, useCallback } from "react";
import { CustomTitleBar } from "./components/CustomTitleBar.tsx";
import { Outline } from "./components/Outline.tsx";
import { Editor, type EditorHandle } from "./components/Editor.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";

function insert(prefix: string, suffix = prefix): string {
  return `${prefix}文本${suffix}`;
}

export function App() {
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);
  const [showSettings, setShowSettings] = useState(false);
  const [filename, setFilename] = useState("");
  const editorRef = useRef<EditorHandle | null>(null);

  const handleInsert = useCallback((text: string) => {
    editorRef.current?.insertAtCursor(text);
  }, []);

  const handleOpen = useCallback(async () => {
    await editorRef.current?.openFile();
  }, []);

  const handleSave = useCallback(async () => {
    await editorRef.current?.saveFile();
  }, []);

  const handleExport = useCallback(() => {
    editorRef.current?.exportDoc();
  }, []);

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
      items: [
        { label: "加粗", shortcut: "Ctrl+B", action: () => handleInsert("**加粗**") },
        { label: "斜体", shortcut: "Ctrl+I", action: () => handleInsert("*斜体*") },
        { label: "删除线", shortcut: "Ctrl+Shift+S", action: () => handleInsert("~~删除线~~") },
        { label: "内联代码", shortcut: "Ctrl+`", action: () => handleInsert("`代码`") },
        { separator: true, label: "" },
        { label: "上标", action: () => handleInsert("^上标^") },
        { label: "下标", action: () => handleInsert("~下标~") },
        { separator: true, label: "" },
        { label: "标题 1", shortcut: "Ctrl+1", action: () => handleInsert("# 标题\n") },
        { label: "标题 2", shortcut: "Ctrl+2", action: () => handleInsert("## 标题\n") },
        { label: "标题 3", shortcut: "Ctrl+3", action: () => handleInsert("### 标题\n") },
        { separator: true, label: "" },
        { label: "引用块", action: () => handleInsert("> 引用\n") },
        { label: "无序列表", action: () => handleInsert("- 项目\n") },
        { label: "有序列表", action: () => handleInsert("1. 项目\n") },
        { label: "代码块", action: () => handleInsert("```\n\n```") },
        { separator: true, label: "" },
        { label: "水平线", action: () => handleInsert("\n---\n") },
        { label: "图片", action: () => handleInsert("![图片描述](url)") },
        { label: "链接", action: () => handleInsert("[链接文本](url)") },
      ],
    },
  ];

  // Subscribe to filename changes via editor handle polling
  const refreshFilename = useCallback(() => {
    // filename is tracked in Editor via filePath — we refresh periodically
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg-surface)" }}>
      <CustomTitleBar
        groups={menuGroups}
        filename={filename}
        onOpenSettings={() => setShowSettings(true)}
      />
      <div className="pandown-body">
        <Outline
          headings={headings}
          onJumpTo={(pos) => editorRef.current?.jumpTo(pos)}
        />
        <div className="pandown-editor-container">
          <Editor
            onHeadingsChange={setHeadings}
            onFilePathChange={setFilename}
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
