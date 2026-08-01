import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Extension } from "@codemirror/state";
import { citationHover } from "@pandown/editor";
import { invoke } from "@tauri-apps/api/core";
import { CustomTitleBar } from "./components/CustomTitleBar.tsx";
import { Outline } from "./components/Outline.tsx";
import { Editor, type EditorHandle } from "./components/Editor.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";
import {
  SidebarRail,
  type SidebarPanel,
} from "./components/SidebarRail.tsx";
import { CitationPanel } from "./components/CitationPanel.tsx";
import { CitationEngine, resolveDependentStyle } from "./lib/citation-engine.ts";
import {
  defaultCitationSettings,
  getStoredCitationSettings,
  saveStoredCitationSettings,
  type CitationSettings,
} from "./lib/citation-settings.ts";
import type { CitationEntry } from "./lib/citation-types.ts";
import chicagoCitationStyle from "./assets/citation/chicago-author-date.csl?raw";
import enUsCitationLocale from "./assets/citation/locales-en-US.xml?raw";

function insert(prefix: string, suffix = prefix): string {
  return `${prefix}文本${suffix}`;
}

const RELOAD_DEBOUNCE_MS = 400;

export function App() {
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);
  const [showSettings, setShowSettings] = useState(false);
  const [filename, setFilename] = useState("");
  const [activeSidebar, setActiveSidebar] = useState<SidebarPanel>("outline");
  const [docText, setDocText] = useState("");
  const [citationSettings, setCitationSettings] = useState<CitationSettings>(
    defaultCitationSettings,
  );
  const [citationEntries, setCitationEntries] = useState<CitationEntry[]>([]);
  const [citationDatabases, setCitationDatabases] = useState<
    { path: string; name: string }[]
  >([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [citationLoading, setCitationLoading] = useState(false);
  const [resolvedCsl, setResolvedCsl] = useState<{
    rawPath: string;
    resolvedPath: string;
  } | null>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const engineRef = useRef<CitationEngine | null>(null);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const citationEnabled =
    citationSettings.enabled && !!citationSettings.bibliographyPath;

  // Zotero-downloaded CSLs may be dependent stubs (rel="independent-parent").
  // The live engine resolves them internally; for the pandoc binary we
  // materialize the resolved full style to a temp file and hand THAT path to
  // pandoc — otherwise pandoc re-fetches the parent itself on every run, which
  // is slow and network-dependent. Fall back to the raw path until resolution
  // finishes (or when the style isn't dependent).
  const effectiveCslPath =
    resolvedCsl && resolvedCsl.rawPath === citationSettings.cslPath
      ? resolvedCsl.resolvedPath
      : citationSettings.cslPath;

  // Load / rebuild the citation engine when settings change.
  useEffect(() => {
    let cancelled = false;
    let currentEngine: CitationEngine | null = null;

    (async () => {
      const settings = await getStoredCitationSettings();
      if (cancelled) return;
      setCitationSettings(settings);

      if (!settings.enabled || !settings.bibliographyPath) {
        engineRef.current = null;
        setCitationEntries([]);
        setCitationDatabases([]);
        setResolvedCsl(null);
        setCitationLoading(false);
        return;
      }

      const styleXml = settings.cslPath
        ? await invoke<string>("read_file", { path: settings.cslPath }).catch(
            () => chicagoCitationStyle,
          )
        : chicagoCitationStyle;
      if (cancelled) return;

      const engine = new CitationEngine(styleXml, enUsCitationLocale);
      currentEngine = engine;
      engineRef.current = engine;
      await engine.init();
      if (cancelled) {
        engine.dispose();
        return;
      }

      // Materialize the resolved (non-dependent) style for the pandoc path.
      // resolveDependentStyle is cached, so this only fetches once.
      let resolved: { rawPath: string; resolvedPath: string } | null = null;
      if (settings.cslPath) {
        const resolvedXml = await resolveDependentStyle(styleXml);
        if (cancelled) {
          engine.dispose();
          return;
        }
        if (resolvedXml !== styleXml) {
          const tempPath = await invoke<string>("write_temp_csl", {
            content: resolvedXml,
          }).catch(() => null);
          if (cancelled) {
            engine.dispose();
            return;
          }
          if (tempPath) {
            resolved = { rawPath: settings.cslPath, resolvedPath: tempPath };
          }
        }
      }
      setResolvedCsl(resolved);

      const content = await invoke<string>("read_file", {
        path: settings.bibliographyPath,
      }).catch(() => "");
      if (cancelled) {
        engine.dispose();
        return;
      }
      if (content) {
        await engine.loadDatabase(settings.bibliographyPath, content);
      }
      if (cancelled) {
        engine.dispose();
        return;
      }

      setCitationEntries(engine.getEntries());
      const name =
        settings.bibliographyPath.split(/[/\\]/).pop() ||
        settings.bibliographyPath;
      setCitationDatabases([{ path: settings.bibliographyPath, name }]);
      setCitationLoading(false);
    })();

    return () => {
      cancelled = true;
      currentEngine?.dispose();
      engineRef.current = null;
    };
  }, [reloadKey]);

  // The hover extension reads the CURRENT engine via ref at hover time, so its
  // identity stays stable across engine reloads — this keeps the CodeMirror
  // view from being recreated (which would wipe the document).
  const hoverExtension = useMemo<Extension[]>(() => {
    if (!citationEnabled) return [];
    return [
      citationHover((ids) => engineRef.current?.getCitationDetail(ids)),
    ];
  }, [citationEnabled]);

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

  const handleInsertCitation = useCallback((citekey: string, locator: string) => {
    const marker = locator.trim()
      ? `[@${citekey}, ${locator.trim()}]`
      : `[@${citekey}]`;
    editorRef.current?.insertAtCursor(marker);
  }, []);

  // Reload the bibliography from disk (engine effect rebuilds on reloadKey).
  const handleRefreshCitations = useCallback(() => {
    setCitationLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  // Save settings with a trailing debounce, then rebuild the engine only after
  // the store write completes — avoids both per-keystroke engine teardowns and
  // a reload racing ahead of the persisted settings.
  const handleSaveCitationSettings = useCallback((settings: CitationSettings) => {
    setCitationSettings(settings);
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => {
      saveStoredCitationSettings(settings)
        .catch((error) => {
          console.error("[citation] failed to save settings", error);
        })
        .finally(() => {
          setReloadKey((key) => key + 1);
        });
    }, RELOAD_DEBOUNCE_MS);
  }, []);

  // Clear a pending settings-save timer on unmount.
  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, []);

  // Stable renderer object (only recreated when the engine changes) so the
  // preview's live-render effect doesn't re-arm on every keystroke.
  const citationRenderer = useMemo(
    () =>
      engineRef.current
        ? { renderCitation: engineRef.current.renderCitation }
        : null,
    [citationEntries, citationEnabled],
  );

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

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg-surface)" }}>
      <CustomTitleBar
        groups={menuGroups}
        filename={filename}
        onOpenSettings={() => setShowSettings(true)}
      />
      <div className="pandown-body">
        <SidebarRail
          active={activeSidebar}
          citationAvailable={citationEnabled}
          onSelect={setActiveSidebar}
        />
        {activeSidebar === "outline" ? (
          <Outline
            headings={headings}
            onJumpTo={(pos) => editorRef.current?.jumpTo(pos)}
          />
        ) : (
          <CitationPanel
            entries={citationEntries}
            databases={citationDatabases}
            activeDatabase={citationDatabases[0]?.path ?? ""}
            documentContent={docText}
            loading={citationLoading}
            onInsert={handleInsertCitation}
            onRefresh={handleRefreshCitations}
          />
        )}
        <div className="pandown-editor-container">
          <Editor
            onHeadingsChange={setHeadings}
            onFilePathChange={setFilename}
            onDocChange={setDocText}
            extensions={hoverExtension}
            citationRenderer={citationRenderer}
            bibliographyPath={
              citationEnabled ? citationSettings.bibliographyPath : undefined
            }
            cslPath={
              citationEnabled ? effectiveCslPath : undefined
            }
            editorRef={editorRef as any}
          />
        </div>
      </div>
      {showSettings && (
        <SettingsPanel
          onClose={() => setShowSettings(false)}
          citationSettings={citationSettings}
          onSaveCitationSettings={handleSaveCitationSettings}
        />
      )}
    </div>
  );
}
