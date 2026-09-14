import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Extension } from "@codemirror/state";
import { citationHover } from "@pandown/editor";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { CustomTitleBar } from "./components/CustomTitleBar.tsx";
import { Outline } from "./components/Outline.tsx";
import { Editor, type EditorHandle } from "./components/Editor.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";
import {
  UnsavedDialog,
  type CloseChoice,
} from "./components/UnsavedDialog.tsx";
import {
  SidebarRail,
  type SidebarPanel,
} from "./components/SidebarRail.tsx";
import { CitationPanel } from "./components/CitationPanel.tsx";
import { GitPanel } from "./components/GitPanel.tsx";
import { SymbolsPanel } from "./components/SymbolsPanel.tsx";
import { useGit } from "./lib/use-git.ts";
import { CitationEngine } from "./lib/citation-engine.ts";
import { resolveCsl } from "./lib/csl-resolve.ts";
import {
  defaultCitationSettings,
  getStoredCitationSettings,
  saveStoredCitationSettings,
  type CitationSettings,
} from "./lib/citation-settings.ts";
import {
  defaultFileSettings,
  getStoredFileSettings,
  getStoredLastOpenedPath,
  saveStoredFileSettings,
  setStoredLastOpenedPath,
  type FileSettings,
} from "./lib/file-settings.ts";
import { applyBodyFont } from "./lib/font-settings.ts";
import { matchShortcut } from "./lib/shortcuts.ts";
import { parseLaunchAction } from "./lib/windows.ts";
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
  const [fileSettings, setFileSettings] = useState<FileSettings>(
    defaultFileSettings,
  );
  // Startup: what document should this window show? null = still resolving.
  const [startupDoc, setStartupDoc] = useState<{
    doc: string;
    filePath: string | null;
  } | null>(null);
  const [showUnsaved, setShowUnsaved] = useState(false);
  const dirtyRef = useRef(false);
  const [gitPath, setGitPath] = useState<string | null>(null);
  const [gitSaveTick, setGitSaveTick] = useState(0);
  const [resolvedCsl, setResolvedCsl] = useState<{
    rawPath: string;
    stylesDir: string;
    resolvedPath: string;
  } | null>(null);
  const editorRef = useRef<EditorHandle | null>(null);
  const engineRef = useRef<CitationEngine | null>(null);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const citationEnabled =
    citationSettings.enabled && !!citationSettings.bibliographyPath;

  // Zotero-downloaded CSLs may be dependent stubs (rel="independent-parent").
  // resolveCsl resolves them once (styles dir → appData cache → network) into
  // { path, content }; the live engine gets the content, pandoc preview/export
  // get the durable cache path so pandoc never re-fetches the parent itself.
  // Fall back to the raw path until resolution finishes (or when the style
  // isn't dependent).
  const effectiveCslPath =
    resolvedCsl &&
    resolvedCsl.rawPath === citationSettings.cslPath &&
    resolvedCsl.stylesDir === citationSettings.stylesDir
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

      // 解析 CSL 一次：实时引擎用内容，pandoc 预览/导出用稳定路径
      // （样式目录 → appData 缓存 → 网络）。
      const cslPath = settings.cslPath;
      let resolved: { path: string; content: string } = {
        path: cslPath,
        content: chicagoCitationStyle,
      };
      if (cslPath) {
        resolved = await resolveCsl(cslPath, settings.stylesDir || null).catch(
          () => ({ path: cslPath, content: chicagoCitationStyle }),
        );
      }
      if (cancelled) return;

      const engine = new CitationEngine(resolved.content, enUsCitationLocale);
      currentEngine = engine;
      engineRef.current = engine;
      await engine.init();
      if (cancelled) {
        engine.dispose();
        return;
      }

      setResolvedCsl(
        resolved.path !== cslPath
          ? {
              rawPath: cslPath,
              stylesDir: settings.stylesDir,
              resolvedPath: resolved.path,
            }
          : null,
      );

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

  const handleNew = useCallback(() => {
    editorRef.current?.newDocument();
  }, []);

  // Dirty state is kept in a ref (reported by Editor via a stable callback) so
  // the close guard reads the latest value at close-request time; the parallel
  // state drives the title-bar asterisk (refs don't re-render).
  const [dirty, setDirty] = useState(false);
  const handleDirtyChange = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);

  const finishClose = useCallback(async () => {
    // Persist "last closed file" before the window actually closes.
    const path = editorRef.current?.getFilePath?.() ?? null;
    if (path) {
      await setStoredLastOpenedPath(path).catch(() => {});
    }
    // destroy() force-closes WITHOUT emitting closeRequested again — that's
    // what the Tauri onCloseRequested wrapper would otherwise call for us, and
    // it requires the core:window:allow-destroy permission.
    await getCurrentWindow().destroy();
  }, []);

  const handleCloseChoice = useCallback(
    async (choice: CloseChoice) => {
      setShowUnsaved(false);
      if (choice === "cancel") return;
      if (choice === "save") {
        const ok = await editorRef.current?.saveFile();
        if (!ok) return;
      }
      await finishClose();
    },
    [finishClose],
  );

  const requestClose = useCallback(async () => {
    if (!dirtyRef.current) {
      await finishClose();
      return;
    }
    setShowUnsaved(true);
  }, [finishClose]);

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

  const handleSaveFileSettings = useCallback((settings: FileSettings) => {
    setFileSettings(settings);
    saveStoredFileSettings(settings).catch((error) => {
      console.error("[file] failed to save settings", error);
    });
  }, []);

  // 专注模式开关（状态栏按钮）：取反后走同一持久化路径
  const handleToggleFocusMode = useCallback(() => {
    const next = { ...fileSettings, focusMode: !fileSettings.focusMode };
    setFileSettings(next);
    saveStoredFileSettings(next).catch((error) => {
      console.error("[file] failed to save settings", error);
    });
  }, [fileSettings]);

  // Clear a pending settings-save timer on unmount.
  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, []);

  // Window close guard: intercept all close paths (✕ / Alt+F4 / Ctrl+W / menu).
  // We always preventDefault and route through requestClose(); the actual close
  // happens via destroy() in finishClose, which never re-emits closeRequested.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    getCurrentWindow()
      .onCloseRequested(async (e) => {
        e.preventDefault();
        await requestClose();
      })
      .then((fn) => {
        unlisten = fn;
      });
    return () => {
      unlisten?.();
    };
  }, [requestClose]);

  // App-level shortcuts: Ctrl/Cmd+S/O/N/W.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const action = matchShortcut(e);
      if (!action) return;
      e.preventDefault();
      if (action === "save") editorRef.current?.saveFile();
      else if (action === "open") editorRef.current?.openFile();
      else if (action === "new") editorRef.current?.newDocument();
      else requestClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [requestClose]);

  // Load file settings (autosave config) on mount.
  useEffect(() => {
    let cancelled = false;
    getStoredFileSettings().then((settings) => {
      if (!cancelled) setFileSettings(settings);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 正文字体设置：合成 font-family 链写入 --font-body，编辑器与预览即时生效。
  useEffect(() => {
    applyBodyFont({
      primary: fileSettings.bodyFontPrimary,
      fallback: fileSettings.bodyFontFallback,
    });
  }, [fileSettings.bodyFontPrimary, fileSettings.bodyFontFallback]);

  // Startup dispatch: ?action=open loads a path directly; the main window
  // restores the last opened file; anything else starts with a fresh doc.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { action, path: launchPath } = parseLaunchAction(
        window.location.search,
      );
      const isMain = getCurrentWindow().label === "main";
      let doc = "";
      let filePath: string | null = null;
      if (action === "open" && launchPath) {
        const content = await invoke<string>("read_file", {
          path: launchPath,
        }).catch(() => "");
        if (content) {
          doc = content;
          filePath = launchPath;
        }
      } else if (!action && isMain) {
        const lastPath = await getStoredLastOpenedPath();
        if (lastPath) {
          const content = await invoke<string>("read_file", {
            path: lastPath,
          }).catch(() => "");
          if (content) {
            doc = content;
            filePath = lastPath;
          } else {
            await setStoredLastOpenedPath(null).catch(() => {});
          }
        }
      }
      if (!cancelled) setStartupDoc({ doc, filePath });
    })();
    return () => {
      cancelled = true;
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

  const git = useGit(gitPath, gitSaveTick);

  // git 动作前确保磁盘内容最新（dirty 才保存；无路径时面板已禁用动作）
  const ensureSaved = useCallback(async () => {
    if (!dirtyRef.current) return true;
    return (await editorRef.current?.saveFile()) ?? false;
  }, []);

  const handleGitInitRepo = useCallback(async () => {
    if (!(await ensureSaved())) return;
    await git.initRepo();
  }, [ensureSaved, git]);

  const handleGitStage = useCallback(async () => {
    if (!(await ensureSaved())) return;
    await git.stageFile();
  }, [ensureSaved, git]);

  const handleGitCommit = useCallback(
    async (message: string) => {
      if (!(await ensureSaved())) return;
      await git.commitFile(message);
    },
    [ensureSaved, git],
  );

  const menuGroups = [
    {
      label: "文件",
      items: [
        { label: "新建", shortcut: "Ctrl+N", action: handleNew },
        { label: "打开文件", shortcut: "Ctrl+O", action: handleOpen },
        { label: "保存", shortcut: "Ctrl+S", action: handleSave },
        { separator: true, label: "" },
        { label: "导出文档…", action: handleExport },
        { separator: true, label: "" },
        { label: "关闭", shortcut: "Ctrl+W", action: () => requestClose() },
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
        dirty={dirty}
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
        ) : activeSidebar === "symbols" ? (
          <SymbolsPanel onInsert={handleInsert} />
        ) : activeSidebar === "git" ? (
          <GitPanel
            filePath={gitPath}
            status={git.status}
            busy={git.busy}
            error={git.error}
            success={git.success}
            onInitRepo={() => void handleGitInitRepo()}
            onStage={() => void handleGitStage()}
            onCommit={(message) => void handleGitCommit(message)}
            onRefresh={git.refreshNow}
            commits={git.commits ?? []}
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
          {startupDoc ? (
            <Editor
              onHeadingsChange={setHeadings}
              onFilePathChange={setFilename}
              onDocChange={setDocText}
              onDirtyChange={handleDirtyChange}
              initialDoc={startupDoc.doc}
              initialFilePath={startupDoc.filePath}
              autosaveEnabled={fileSettings.autosaveEnabled}
              autosaveIntervalSec={fileSettings.autosaveIntervalSec}
              showLineNumbers={fileSettings.showLineNumbers}
              lineSpacing={fileSettings.lineSpacing}
              focusMode={fileSettings.focusMode}
              selectionHighlight={fileSettings.selectionHighlight}
              onToggleFocusMode={handleToggleFocusMode}
              extensions={hoverExtension}
              citationRenderer={citationRenderer}
              bibliographyPath={
                citationEnabled ? citationSettings.bibliographyPath : undefined
              }
              cslPath={
                citationEnabled ? effectiveCslPath : undefined
              }
              diffText={git.diffText}
              onPathChange={setGitPath}
              onFileSaved={() => setGitSaveTick((tick) => tick + 1)}
              editorRef={editorRef as any}
            />
          ) : null}
        </div>
      </div>
      {showUnsaved && <UnsavedDialog onChoose={handleCloseChoice} />}
      {showSettings && (
        <SettingsPanel
          onClose={() => setShowSettings(false)}
          citationSettings={citationSettings}
          onSaveCitationSettings={handleSaveCitationSettings}
          fileSettings={fileSettings}
          onSaveFileSettings={handleSaveFileSettings}
        />
      )}
    </div>
  );
}
