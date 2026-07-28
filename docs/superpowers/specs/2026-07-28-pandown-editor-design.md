# Pandown — Markdown Editor Design Spec

**Date**: 2026-07-28
**Status**: Draft
**Stack**: Tauri v2 + React 19 + CodeMirror 6 + Lezer

## 1. Overview

Pandown is a local-first Markdown editor deeply supporting Pandoc extended syntax,
targeting academic writing workflows. It provides Typora-style WYSIWYG editing,
split-source-preview mode, and a Rust-backed pandoc export pipeline.

### 1.1 Goals (Phase 1)

- Markdown + basic Pandoc extensions: superscript `^text^`, subscript `~text~`
- Citation syntax recognition (`[@key]`, `[-@key]`, `[@a; @b]`) — decoration only, no citeproc yet
- Typora-style WYSIWYG: inline marks hidden (show rendered), expand on cursor entry; blocks always rendered
- Split mode: source edit + pandoc-rendered HTML preview in iframe
- Preview CSS editable by user
- Export pipeline: pandoc CLI → DOCX / HTML / PDF / LaTeX, extensible via profiles
- Plugin system: editor commands, syntax nodes, renderers, export profiles — all extensible
- Outline sidebar (headings only, no file tree)
- Multi-document via new windows (Tauri)
- Rust backend: file I/O, pandoc CLI, bibliography parsing (Phase 2)

### 1.2 Non-Goals (Phase 1)

- File tree sidebar
- In-app tabs for multiple documents
- citeproc-js citation rendering (Phase 2)
- Quarto dev server preview (Phase 2)
- AI features
- `==highlight==` syntax (not Pandoc standard)
- Collaborative editing

## 2. Project Structure

```
pandown/
├── src-tauri/                    # Rust backend
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs
│   │   ├── commands/
│   │   │   ├── mod.rs
│   │   │   ├── file.rs           # File read/write
│   │   │   ├── export.rs         # Pandoc CLI export
│   │   │   └── bib.rs            # Bib parsing (Phase 2)
│   │   └── export/
│   │       ├── mod.rs
│   │       ├── pandoc.rs         # Pandoc invocation wrapper
│   │       └── template.rs       # Template management
│   ├── Cargo.toml
│   └── tauri.conf.json
├── packages/
│   ├── grammar/                  # Lezer grammar extension
│   │   ├── src/
│   │   │   ├── pandown.grammar   # Custom Pandoc Markdown grammar
│   │   │   ├── tokens.ts         # Node type definitions
│   │   │   └── index.ts
│   │   └── package.json
│   ├── editor/                   # CodeMirror editor core
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── plugin.ts         # PandownPlugin system
│   │   │   ├── preview.ts        # Live preview (ViewPlugin + Decoration)
│   │   │   ├── renderers.ts      # Node renderer registry
│   │   │   ├── theme.ts          # Editor theme
│   │   │   ├── commands/         # Built-in commands
│   │   │   ├── wysiwyg/          # Typora-style inline expand/collapse
│   │   │   └── extensions/       # Built-in CodeMirror extensions
│   │   └── package.json
│   ├── editor-react/             # React bridge
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── bridge.ts         # ViewPlugin → useSyncExternalStore
│   │   │   └── hooks.ts          # useEditor, useCaretAnchor, etc.
│   │   └── package.json
│   └── app/                      # React UI
│       ├── src/
│       │   ├── App.tsx
│       │   ├── components/
│       │   │   ├── Editor.tsx          # Main editor component
│       │   │   ├── Toolbar.tsx         # Formatting toolbar
│       │   │   ├── Outline.tsx         # Heading outline sidebar
│       │   │   ├── StatusBar.tsx       # Status bar (mode, cursor pos)
│       │   │   ├── PreviewPane.tsx     # Split preview panel (iframe)
│       │   │   ├── CssEditor.tsx       # Preview CSS editor
│       │   │   └── ExportDialog.tsx    # Export dialog
│       │   ├── hooks/
│       │   └── styles/
│       └── package.json
├── pnpm-workspace.yaml
└── package.json                  # Root scripts
```

## 3. Lezer Grammar — Pandoc Markdown Nodes

Based on `@lezer/markdown` GFM extension, add:

### 3.1 Inline Nodes

| Node | Syntax | WYSIWYG Behavior |
|---|---|---|
| `Superscript` | `^text^` | Rendered as superscript; cursor entry expands markers |
| `Subscript` | `~text~` | Rendered as subscript; cursor entry expands markers |
| `Citation` | `[@key]`, `[@a; @b]`, `[@key, p.42]`, `-@key` | Decorated underline; cursor entry shows full syntax |

### 3.2 Block Nodes

Standard Markdown blocks (Headings, Paragraph, CodeBlock, FencedCode, Blockquote,
List, Table, HorizontalRule) — always rendered in full, no marker folding.

### 3.3 Standard Inline Nodes (GFM)

Emphasis `*text*`, Strong `**text**`, Strikethrough `~~text~~`, InlineCode `` `code` ``,
Link, Image, Autolink, HTML. All follow Typora expand/collapse behavior.

## 4. Plugin System

### 4.1 PandownPlugin Interface

```typescript
interface PandownPlugin {
  readonly id: string;

  // --- Editor features ---
  readonly commands?: readonly Command[];
  readonly keybindings?: readonly KeyBinding[];
  readonly ui?: readonly UiContribution[];

  // --- Syntax extension ---
  readonly syntax?: SyntaxExtension;
  readonly renderers?: readonly Renderer[];

  // --- Export extension ---
  readonly exportProfiles?: readonly ExportProfile[];
  readonly postProcessors?: readonly PostProcessor[];
}
```

### 4.2 Command

```typescript
interface Command {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly keybindings?: readonly KeyBinding[];
  readonly isActive?: (view: EditorView) => boolean;
  readonly isEnabled?: (view: EditorView) => boolean;
  readonly run: (view: EditorView) => boolean;
}
```

### 4.3 UI Contribution Points

| Placement | Location | Phase |
|---|---|---|
| `toolbar` | Top toolbar | Phase 1 |
| `selection-toolbar` | Floating bubble on text selection | Phase 1 |
| `slash-menu` | `/` command palette | Phase 2 |
| `context-menu` | Right-click menu | Phase 2 |

### 4.4 Registration

Uses CodeMirror `Facet` for registry (same pattern as markra):

```typescript
const registryFacet = Facet.define<PandownPlugin, Registry>({
  combine: createRegistry,
});

function pandownPlugins(plugins: readonly PandownPlugin[]): Extension;
```

## 5. WYSIWYG Architecture

### 5.1 Two-Layer Strategy

| Element Type | Idle State | Cursor Inside |
|---|---|---|
| Inline markers (`**`, `*`, `~~`, `^`, `~`) | Hide markers, show rendered | Expand markers as editable text |
| Inline code `` ` `` | Gray background, monospace | Expand backticks |
| Link `[text](url)` | Hide `[]()`, show blue text | Expand full syntax |
| Image `![](url)` | Hide syntax, show thumbnail | Expand syntax text |
| Headings `###` | Hide `#`, show large font | Expand `#` |
| Lists, tables, code blocks | Always rendered | Always rendered (edit content directly) |
| Blockquote `>` | Hide `>`, show left border | Expand `>` |

Implementation: `Decoration.replace` (blocks always) + `Decoration.hide` (inline markers when idle), controlled by selection position detection in `ViewPlugin.update`.

### 5.2 Renderer Interface

```typescript
interface Renderer {
  readonly nodeType: string;
  readonly scope: "inline" | "block";
  readonly decorate: (node: SyntaxNode, state: EditorState) => Decoration[];
  readonly widget?: (node: SyntaxNode, view: EditorView) => WidgetType | null;
}
```

- Inline renderers return `Decoration.hide` + `Decoration.mark` (restyle).
- Block renderers return `Decoration.replace` or `WidgetType`.

## 6. Editor Modes

### 6.1 WYSIWYG Mode (Default)

- Single CodeMirror panel with live preview extensions
- Inline markers collapsed, blocks fully rendered
- Toolbar + selection toolbar active

### 6.2 Split Preview Mode

- Left: source-only CodeMirror (full syntax visible)
- Right: iframe rendering pandoc HTML output
- Scroll sync between panels
- Preview CSS is user-editable
- Mode toggle via StatusBar button or `Ctrl+Shift+P`

### 6.3 Mode Switching

Both modes share the same `EditorState.doc`. Switching creates/activates a
different `EditorView` with different extensions — data is never duplicated.

## 7. Data Flow

```
┌─────────────────────────────────────────┐
│                  React                   │
│  Toolbar  │  Outline  │  StatusBar      │
│           │           │                  │
│  ┌────────┴───────────┴──────────────┐  │
│  │        App State (React)          │  │
│  │  currentMode / filePath / isDirty │  │
│  └────────────────┬──────────────────┘  │
│                   │                     │
│  ┌────────────────┴──────────────────┐  │
│  │    editor-react bridge            │  │
│  │  ViewPlugin → useSyncExternalStore │  │
│  └────────────────┬──────────────────┘  │
│                   │                     │
│  ┌────────────────┴──────────────────┐  │
│  │   CodeMirror EditorView           │  │
│  │   EditorState.doc = md source     │  │
│  └────────────────┬──────────────────┘  │
│                   │                     │
└───────────────────┼─────────────────────┘
                    │
            ┌───────┴────────┐
            │  Tauri (Rust)  │
            │  - fs r/w      │
            │  - pandoc CLI  │
            │  - bib parse   │
            └────────────────┘
```

**Storage**: Plain `.md` files on disk (pure Pandoc Markdown). No proprietary format.

**Preview data flow**:
```
EditorState.doc → debounce 500ms → invoke('pandoc_to_html') → Rust pandoc CLI
→ HTML string → iframe srcdoc = "<style>" + customCss + "</style>" + pandocHtml
```

## 8. Export Pipeline

### 8.1 Architecture

```
Markdown source
  → PreProcessor[] → pandoc CLI → PostProcessor[]
  → Output file
```

### 8.2 ExportProfile (plugin-extensible)

```typescript
interface ExportProfile {
  readonly id: string;
  readonly label: string;
  readonly format: string;        // pandoc output format
  readonly extension: string;     // ".docx" | ".pdf"
  readonly options: readonly string[];
  readonly template?: string;     // --reference-doc
  readonly csl?: string;          // CSL style file path
}
```

### 8.3 Phase 1 Export Formats

| Format | Template | Notes |
|---|---|---|
| HTML | Custom CSS (editable) | Math rendering via KaTeX/MathJax |
| DOCX | `--reference-doc` optional | Primary academic format |
| PDF | via `--pdf-engine` | Requires LaTeX or wkhtmltopdf |
| LaTeX | — | For manual editing |

### 8.4 Rust Commands

```rust
#[tauri::command]
async fn export(markdown: String, profile: ExportProfile, working_dir: String)
    -> Result<String, String>;

#[tauri::command]
async fn list_export_profiles() -> Vec<ExportProfile>;

#[tauri::command]
async fn check_pandoc() -> bool;
```

## 9. Citation System

### 9.1 Phase 1 — Syntax Recognition

- Lezer grammar registers `Citation` token for `[@key]` patterns
- CodeMirror decorations: dashed underline + distinct text color
- Editor respects citation boundaries (no cursor break mid-citation)
- Reference implementations: `md-cite` (citation-pattern.ts, decorations.ts)

### 9.2 Phase 2 — Full Citation

- citeproc-js integration for formatted citation rendering
- Rust backend loads `.bib` / `.json` bibliography files
- Hover preview shows formatted citation text
- Reference sidebar panel
- Export pipeline injects `--bibliography` and `--csl` flags

## 10. Dependencies

### 10.1 Frontend

| Package | Purpose |
|---|---|
| `@codemirror/state` | Editor state management |
| `@codemirror/view` | Editor view + decorations |
| `@codemirror/language` | Syntax highlighting + folding |
| `@codemirror/commands` | Built-in editing commands |
| `@codemirror/lang-markdown` | Markdown language support |
| `@codemirror/search` | Search/replace |
| `@lezer/markdown` | Markdown parser (GFM) |
| `@lezer/highlight` | Syntax highlighting |
| `react` / `react-dom` | UI framework |
| `@tauri-apps/api` | Tauri IPC bridge |
| `@tauri-apps/plugin-dialog` | Native file dialogs |
| `@tauri-apps/plugin-store` | Persistent settings |

### 10.2 Backend (Rust)

| Crate | Purpose |
|---|---|
| `tauri` v2 | Application framework |
| `serde` / `serde_json` | Serialization |
| `tauri-plugin-dialog` | File dialogs |
| `tauri-plugin-store` | Settings storage |
| `tauri-plugin-log` | Logging |
| `tauri-plugin-os` | OS detection |
| `tauri-plugin-process` | Process management |
| `tauri-plugin-updater` | Auto-updater |

## 11. Reference

- **markra_v2** (`C:\Users\xingy\Desktop\开发\journalwrite\markra_v2`) — Architecture reference: Facet-based plugin system, React bridge pattern, Tauri v2 integration
- **md-cite** (`C:\Users\xingy\Desktop\开发\journalwrite\md-cite`) — Citation system reference: regex pattern matching, citeproc-js engine, decorations pattern
- **markra_plugin_try/packages/reference** (`C:\Users\xingy\Desktop\开发\journalwrite\markra_plugin_try\packages\reference`) — Markra citation plugin reference
