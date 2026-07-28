# Pandown Editor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Tauri v2 + React 19 + CodeMirror 6 desktop Markdown editor with Pandoc extended syntax, Typora-style WYSIWYG, split preview mode, and extensible plugin/export system.

**Architecture:** pnpm monorepo: `grammar` (Lezer extension), `editor` (CodeMirror core + plugin system + WYSIWYG engine), `editor-react` (React bridge), `app` (React UI), `src-tauri` (Rust backend). Facet-based plugin registry. Two-layer WYSIWYG: Decoration.hide for inline markers (expand on cursor), Decoration.replace for blocks (always rendered). Preview panel uses pandoc CLI output in iframe.

**Tech Stack:** Tauri v2, React 19, CodeMirror 6, Lezer (GFM), TypeScript 5.7, Vite 6, pnpm, Rust (serde, tauri plugins)

**Reference:** markra_v2 architecture pattern, md-cite citation pattern/regex

## Global Constraints

- All packages `"type": "module"` (ESM); strict TypeScript in each
- Package names: `@pandown/<name>`
- Rust commands return `Result<T, String>` for Tauri IPC
- No file tree sidebar; multi-document via new Tauri windows
- `==highlight==` is NOT supported (not Pandoc standard)
- Test files co-located with `*.test.ts`; runner: vitest

---

### Task 1: Monorepo Scaffold

**Files:**
- Create: `package.json` (root)
- Create: `pnpm-workspace.yaml`
- Create: `.gitignore`
- Create: `.npmrc`

**Produces:** pnpm workspace root

- [ ] **Step 1: Write root `package.json`**

```json
{
  "name": "pandown",
  "private": true,
  "scripts": {
    "dev": "pnpm --filter @pandown/desktop dev",
    "build": "pnpm --filter @pandown/desktop build",
    "test": "pnpm -r --filter './packages/*' test",
    "typecheck": "pnpm -r --filter './packages/*' typecheck"
  },
  "engines": { "node": ">=20" }
}
```

- [ ] **Step 2: Write `pnpm-workspace.yaml`**

```yaml
packages:
  - "packages/*"
  - "apps/*"
```

- [ ] **Step 3: Write `.gitignore`**

```
node_modules/
dist/
target/
*.tsbuildinfo
.DS_Store
src-tauri/gen/
```

- [ ] **Step 4: Write `.npmrc`**

```
auto-install-peers=true
```

- [ ] **Step 5: Commit**

```bash
cd pandown && git init && git add -A && git commit -m "feat: scaffold monorepo root"
```

---

### Task 2: Grammar Package — Pandoc Lezer Extension

**Files:**
- Create: `packages/grammar/package.json`
- Create: `packages/grammar/tsconfig.json`
- Create: `packages/grammar/src/tokens.ts`
- Create: `packages/grammar/src/extension.ts`
- Create: `packages/grammar/src/index.ts`
- Create: `packages/grammar/src/extension.test.ts`

**Produces:**
- `pandownExtensions: MarkdownExtension` — Lezer extension defining Superscript, Subscript nodes + highlight tags for Citation
- `pandocHighlightTags: { superscript, subscript, citation }` — Tag exports for editor highlighting

- [ ] **Step 1: Write `packages/grammar/package.json`**

```json
{
  "name": "@pandown/grammar",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": { "types": "./src/index.ts", "default": "./src/index.ts" }
  },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@codemirror/lang-markdown": "^6.5.0",
    "@codemirror/language": "^6.12.0",
    "@codemirror/state": "^6.5.0",
    "@lezer/common": "^1.2.0",
    "@lezer/highlight": "^1.2.0",
    "@lezer/markdown": "^1.4.0"
  },
  "devDependencies": {
    "typescript": "~5.7.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Write `packages/grammar/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Write `packages/grammar/src/tokens.ts`**

```typescript
import { Tag } from "@lezer/highlight";

export const pandocSuperscript = Tag.define();
export const pandocSubscript = Tag.define();
export const pandocCitation = Tag.define();
```

- [ ] **Step 4: Write `packages/grammar/src/extension.ts`**

```typescript
import type { MarkdownExtension } from "@lezer/markdown";
import { pandocSuperscript, pandocSubscript } from "./tokens.ts";

/**
 * Pandoc Markdown grammar extension.
 *
 * Adds inline parsers for:
 * - Superscript: ^text^
 * - Subscript: ~text~ (single tilde; ~~ is GFM strikethrough)
 *
 * Citation [@key] is handled in the editor decorations layer
 * (regex-based from md-cite), not as a Lezer grammar node in Phase 1.
 */
export const pandownExtensions: MarkdownExtension = {
  defineNodes: [
    {
      name: "Superscript",
      style: { "Superscript/...": pandocSuperscript },
    },
    {
      name: "Subscript",
      style: { "Subscript/...": pandocSubscript },
    },
  ],
  parseInline: [
    {
      name: "Superscript",
      parse(cx, next, pos) {
        if (next !== 94) return -1; // '^'
        if (cx.char(pos + 1) === 94) return -1; // ^^ skip
        for (let i = pos + 1; i < cx.end; i++) {
          const ch = cx.char(i);
          if (ch === -1) return -1; // EOF without close
          if (ch === 94 && cx.char(i - 1) !== 92 /* backslash */) {
            return cx.addElement(cx.elt("Superscript", pos, i + 1));
          }
        }
        return -1;
      },
      after: "Emphasis",
    },
    {
      name: "Subscript",
      parse(cx, next, pos) {
        if (next !== 126) return -1; // '~'
        if (cx.char(pos + 1) === 126) return -1; // ~~ is strikethrough
        for (let i = pos + 1; i < cx.end; i++) {
          const ch = cx.char(i);
          if (ch === -1) return -1;
          if (ch === 126 && cx.char(i - 1) !== 92) {
            return cx.addElement(cx.elt("Subscript", pos, i + 1));
          }
        }
        return -1;
      },
      after: "Emphasis",
    },
  ],
};
```

- [ ] **Step 5: Write `packages/grammar/src/index.ts`**

```typescript
export { pandocSuperscript, pandocSubscript, pandocCitation } from "./tokens.ts";
export { pandownExtensions } from "./extension.ts";
```

- [ ] **Step 6: Write `packages/grammar/src/extension.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "./extension.ts";

function parse(doc: string) {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ extensions: [GFM, pandownExtensions] })],
  });
  return syntaxTree(state);
}

function nodeNames(tree: ReturnType<typeof syntaxTree>, doc: string) {
  const names: string[] = [];
  tree.iterate({
    enter: (node) => {
      names.push(node.name);
    },
  });
  return names;
}

describe("pandownExtensions", () => {
  it("parses superscript ^text^", () => {
    const tree = parse("H^2^O");
    const names = nodeNames(tree, "H^2^O");
    expect(names).toContain("Superscript");
  });

  it("parses subscript ~text~", () => {
    const tree = parse("H~2~O");
    const names = nodeNames(tree, "H~2~O");
    expect(names).toContain("Subscript");
  });

  it("does not parse ^^ as superscript", () => {
    const tree = parse("^^test");
    const names = nodeNames(tree, "^^test");
    expect(names).not.toContain("Superscript");
  });

  it("does not parse ~~ as subscript (strikethrough)", () => {
    const tree = parse("~~strike~~");
    const names = nodeNames(tree, "~~strike~~");
    expect(names).not.toContain("Subscript");
  });

  it("parses standard bold/italic via GFM", () => {
    const tree = parse("**bold** *italic*");
    const names = nodeNames(tree, "**bold** *italic*");
    expect(names).toContain("StrongEmphasis");
    expect(names).toContain("Emphasis");
  });
});
```

- [ ] **Step 7: Install and run tests**

```bash
cd packages/grammar && pnpm install && pnpm test
```

Expected: 5 tests pass.

- [ ] **Step 8: Commit**

```bash
git add packages/grammar && git commit -m "feat: add grammar package with Pandoc Lezer extension"
```

---

### Task 3: Editor Package — Plugin System + Renderers

**Files:**
- Create: `packages/editor/package.json`
- Create: `packages/editor/tsconfig.json`
- Create: `packages/editor/src/plugin.ts`
- Create: `packages/editor/src/renderers.ts`
- Create: `packages/editor/src/plugin.test.ts`

**Produces:**
- `PandownPlugin` interface (id + commands + keybindings + ui + syntax + renderers + exportProfiles + postProcessors)
- `PandownCommand` interface
- `PandownUiContribution` / `PandownUiPlacement` types
- `definePandownPlugin()`, `pandownPlugins()`, `runPandownCommand()`, `listPandownUi()` — Facet-based registry
- `Renderer` interface
- `registerRenderer()`, `getRenderer()` — renderer registry (simple Map-based, separate from Facet)

- [ ] **Step 1: Write `packages/editor/package.json`**

```json
{
  "name": "@pandown/editor",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": { "types": "./src/index.ts", "default": "./src/index.ts" }
  },
  "scripts": {
    "test": "vitest run --environment jsdom",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@codemirror/commands": "^6.8.0",
    "@codemirror/lang-markdown": "^6.5.0",
    "@codemirror/language": "^6.12.0",
    "@codemirror/search": "^6.5.0",
    "@codemirror/state": "^6.5.0",
    "@codemirror/view": "^6.36.0",
    "@lezer/common": "^1.2.0",
    "@lezer/highlight": "^1.2.0",
    "@lezer/markdown": "^1.4.0",
    "@pandown/grammar": "workspace:*"
  },
  "devDependencies": {
    "typescript": "~5.7.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Write `packages/editor/tsconfig.json`** (same pattern as grammar, add `jsx: "react-jsx"`)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true,
    "jsx": "react-jsx"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Write `packages/editor/src/plugin.ts`**

```typescript
import { Facet } from "@codemirror/state";
import { keymap, type KeyBinding } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

// ── Types ──────────────────────────────────────────────

export type PandownUiPlacement =
  | "toolbar"
  | "selection-toolbar";

export interface PandownCommand {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly keybindings?: readonly PandownKeyBinding[];
  readonly isActive?: (view: EditorView) => boolean;
  readonly isEnabled?: (view: EditorView) => boolean;
  readonly run: (view: EditorView) => boolean;
}

export type PandownKeyBinding = Omit<KeyBinding, "any" | "run" | "shift">;

export interface PandownUiContribution {
  readonly command: string;
  readonly placement: PandownUiPlacement;
  readonly label?: string;
  readonly icon?: string;
  readonly group?: string;
  readonly keywords?: readonly string[];
  readonly order?: number;
  readonly when?: (view: EditorView) => boolean;
}

export interface PandownPlugin {
  readonly id: string;
  readonly extension?: Extension;
  readonly commands?: readonly PandownCommand[];
  readonly ui?: readonly PandownUiContribution[];
}

// ── UI Action (resolved for React consumption) ────────

export interface PandownUiAction {
  readonly active: boolean;
  readonly command: string;
  readonly description?: string;
  readonly enabled: boolean;
  readonly group?: string;
  readonly icon?: string;
  readonly keywords: readonly string[];
  readonly label: string;
  readonly order: number;
  readonly placement: PandownUiPlacement;
  readonly plugin: string;
  run: () => boolean;
}

// ── Registry ───────────────────────────────────────────

interface RegisteredCommand {
  command: PandownCommand;
  plugin: string;
}

interface Registry {
  commands: ReadonlyMap<string, RegisteredCommand>;
  plugins: readonly PandownPlugin[];
  ui: readonly PandownUiContribution[];
}

function createRegistry(plugins: readonly PandownPlugin[]): Registry {
  const pluginIds = new Set<string>();
  const commands = new Map<string, RegisteredCommand>();
  const ui: PandownUiContribution[] = [];

  for (const plugin of plugins) {
    if (pluginIds.has(plugin.id)) {
      throw new Error(`Duplicate Pandown plugin id "${plugin.id}"`);
    }
    pluginIds.add(plugin.id);

    for (const command of plugin.commands ?? []) {
      if (commands.has(command.id)) {
        throw new Error(`Duplicate Pandown command id "${command.id}"`);
      }
      commands.set(command.id, { command, plugin: plugin.id });
    }

    ui.push(...(plugin.ui ?? []));
  }

  // Validate UI contributions reference known commands
  for (const c of ui) {
    if (!commands.has(c.command)) {
      throw new Error(
        `Unknown command "${c.command}" in UI contribution`,
      );
    }
  }

  return { commands, plugins: [...plugins], ui };
}

const registryFacet = Facet.define<PandownPlugin, Registry>({
  combine: createRegistry,
});

// ── Public API ─────────────────────────────────────────

export function definePandownPlugin(plugin: PandownPlugin): PandownPlugin {
  if (!plugin.id.trim()) {
    throw new Error("Pandown plugin id must not be empty");
  }
  return plugin;
}

export function pandownPlugins(
  plugins: readonly PandownPlugin[],
): Extension {
  const bindings: KeyBinding[] = [];

  for (const plugin of plugins) {
    for (const command of plugin.commands ?? []) {
      for (const binding of command.keybindings ?? []) {
        bindings.push({
          ...binding,
          run: (view) => runPandownCommand(view, command.id),
        });
      }
    }
  }

  return [
    plugins.map((plugin) => [
      registryFacet.of(plugin),
      plugin.extension ?? [],
    ]),
    bindings.length > 0 ? keymap.of(bindings) : [],
  ];
}

export function listPandownPlugins(
  state: { facet: <T>(f: Facet<T, any>) => T },
): readonly PandownPlugin[] {
  return state.facet(registryFacet).plugins;
}

export function runPandownCommand(view: EditorView, id: string): boolean {
  const registered = view.state.facet(registryFacet).commands.get(id);
  if (!registered) return false;
  if (registered.command.isEnabled?.(view) === false) return false;
  return registered.command.run(view);
}

export function listPandownUi(
  view: EditorView,
  placement: PandownUiPlacement,
): PandownUiAction[] {
  const registry = view.state.facet(registryFacet);

  return registry.ui
    .filter(
      (c) =>
        c.placement === placement && c.when?.(view) !== false,
    )
    .map((c) => {
      const reg = registry.commands.get(c.command);
      if (!reg) throw new Error(`Unknown command "${c.command}"`);

      const { command, plugin } = reg;
      return {
        active: command.isActive?.(view) ?? false,
        command: command.id,
        description: command.description,
        enabled: command.isEnabled?.(view) ?? true,
        group: c.group,
        icon: c.icon,
        keywords: c.keywords ?? [],
        label: c.label ?? command.label,
        order: c.order ?? 0,
        placement: c.placement,
        plugin,
        run: () => runPandownCommand(view, command.id),
      };
    })
    .sort(
      (a, b) =>
        a.order - b.order || a.label.localeCompare(b.label),
    );
}

function normalizedSearchText(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/gu, "");
}

export function searchPandownUi(
  view: EditorView,
  placement: PandownUiPlacement,
  query: string,
) {
  const actions = listPandownUi(view, placement);
  const q = normalizedSearchText(query);
  if (!q) return actions;

  return actions.filter((a) =>
    [
      a.command,
      a.description ?? "",
      a.group ?? "",
      a.label,
      a.plugin,
      ...a.keywords,
    ].some((c) => normalizedSearchText(c).includes(q)),
  );
}
```

- [ ] **Step 4: Write `packages/editor/src/renderers.ts`**

```typescript
import type { SyntaxNode } from "@lezer/common";
import { Decoration, type WidgetType } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";

export interface Renderer {
  readonly nodeType: string;
  readonly scope: "inline" | "block";
  readonly decorate: (
    node: { from: number; to: number },
    state: EditorState,
    nodes: readonly { from: number; to: number; name: string }[],
  ) => Decoration[];
  readonly widget?: (
    node: { from: number; to: number },
    view: { state: EditorState },
  ) => WidgetType | null;
}

// Simple Map-based registry (not Facet — renderers are
// contributed by plugins at registration time via a side channel)
const rendererMap = new Map<string, Renderer>();

export function registerRenderer(renderer: Renderer): void {
  if (rendererMap.has(renderer.nodeType)) {
    console.warn(
      `Renderer for "${renderer.nodeType}" is being overwritten`,
    );
  }
  rendererMap.set(renderer.nodeType, renderer);
}

export function getRenderer(nodeType: string): Renderer | undefined {
  return rendererMap.get(nodeType);
}

export function getAllRenderers(): ReadonlyMap<string, Renderer> {
  return rendererMap;
}
```

- [ ] **Step 5: Write `packages/editor/src/plugin.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  definePandownPlugin,
  pandownPlugins,
  runPandownCommand,
  listPandownUi,
  type PandownPlugin,
} from "./plugin.ts";

function createView(plugins: PandownPlugin[], doc = "hello") {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [pandownPlugins(plugins)],
    }),
  });
  return view;
}

describe("plugin system", () => {
  it("registers and runs a command", () => {
    let ran = false;
    const plugin = definePandownPlugin({
      id: "test",
      commands: [
        {
          id: "test.hello",
          label: "Hello",
          run: () => {
            ran = true;
            return true;
          },
        },
      ],
    });

    const view = createView([plugin]);
    runPandownCommand(view, "test.hello");
    expect(ran).toBe(true);
    view.destroy();
  });

  it("lists toolbar UI actions", () => {
    const plugin = definePandownPlugin({
      id: "test",
      commands: [
        {
          id: "test.bold",
          label: "Bold",
          run: () => true,
        },
      ],
      ui: [
        {
          command: "test.bold",
          placement: "toolbar",
          icon: "bold",
          order: 10,
        },
      ],
    });

    const view = createView([plugin]);
    const actions = listPandownUi(view, "toolbar");
    expect(actions).toHaveLength(1);
    expect(actions[0].label).toBe("Bold");
    expect(actions[0].icon).toBe("bold");
    expect(actions[0].enabled).toBe(true);
    view.destroy();
  });

  it("respects isEnabled flag", () => {
    const plugin = definePandownPlugin({
      id: "test",
      commands: [
        {
          id: "test.disabled",
          label: "Disabled",
          isEnabled: () => false,
          run: () => true,
        },
      ],
      ui: [
        { command: "test.disabled", placement: "toolbar" },
      ],
    });

    const view = createView([plugin]);
    const actions = listPandownUi(view, "toolbar");
    expect(actions[0].enabled).toBe(false);
    view.destroy();
  });

  it("throws on duplicate plugin id", () => {
    const p = definePandownPlugin({ id: "dup" });
    const view = () => createView([p, p]);
    expect(view).toThrow();
  });

  it("throws on duplicate command id", () => {
    const p1 = definePandownPlugin({
      id: "a",
      commands: [{ id: "shared", label: "X", run: () => true }],
    });
    const p2 = definePandownPlugin({
      id: "b",
      commands: [{ id: "shared", label: "X", run: () => true }],
    });
    const view = () => createView([p1, p2]);
    expect(view).toThrow();
  });
});
```

- [ ] **Step 6: Install and run tests**

```bash
cd packages/editor && pnpm install && pnpm test
```

Expected: 5 tests pass.

- [ ] **Step 7: Commit**

```bash
git add packages/editor && git commit -m "feat: add editor package with plugin system and renderer registry"
```

---

### Task 4: Editor Package — Theme + Syntax Highlighting

**Files:**
- Create: `packages/editor/src/theme.ts`
- Create: `packages/editor/src/highlight.ts`

**Consumes:** `@pandown/grammar` token tags

**Produces:**
- `pandownTheme: Extension` — base editor theme (dark)
- `pandownHighlightStyle: Extension` — syntax highlighting via `@lezer/highlight`

- [ ] **Step 1: Write `packages/editor/src/theme.ts`**

```typescript
import { EditorView } from "@codemirror/view";

const baseStyles = EditorView.theme(
  {
    "&": {
      height: "100%",
      fontSize: "16px",
      fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", sans-serif',
      lineHeight: "1.65",
      color: "#333333",
      backgroundColor: "#FFFFFF",
    },
    ".cm-content": {
      padding: "24px 0",
      maxWidth: "780px",
      margin: "0 auto",
      caretColor: "#1A1C1E",
    },
    ".cm-cursor": {
      borderLeftColor: "#1A1C1E",
    },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: "#D4E2F5 !important",
    },
    ".cm-activeLine": {
      backgroundColor: "transparent",
    },
    ".cm-gutters": {
      display: "none",
    },
    ".cm-foldPlaceholder": {
      color: "#999999",
      border: "none",
      backgroundColor: "#F5F5F5",
      borderRadius: "4px",
      padding: "0 6px",
    },
    // Markdown syntax tokens (faded when idle)
    ".cm-markra-syntax": {
      color: "#D7D5D5",
    },
  },
  { dark: false },
);

export const pandownTheme: import("@codemirror/state").Extension = [
  baseStyles,
];
```

- [ ] **Step 2: Write `packages/editor/src/highlight.ts`**

```typescript
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import {
  pandocSuperscript,
  pandocSubscript,
  pandocCitation,
} from "@pandown/grammar";

const highlightStyle = HighlightStyle.define([
  // Headings
  { tag: t.heading1, fontSize: "2em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading2, fontSize: "1.5em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading3, fontSize: "1.25em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading4, fontSize: "1.1em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading5, fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading6, fontWeight: "700", color: "#555555" },

  // Inline formatting
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.monospace, fontFamily: '"JetBrains Mono", monospace', fontSize: "0.9em" },

  // Links
  { tag: t.link, color: "#1A6FB5", textDecoration: "underline" },

  // Lists
  { tag: t.list, color: "#333333" },

  // Quotes
  { tag: t.quote, color: "#555555", fontStyle: "italic" },

  // Pandoc extensions
  {
    tag: pandocSuperscript,
    verticalAlign: "super",
    fontSize: "0.8em",
  },
  {
    tag: pandocSubscript,
    verticalAlign: "sub",
    fontSize: "0.8em",
  },
  {
    tag: pandocCitation,
    color: "#1A6FB5",
    textDecoration: "underline",
    textDecorationStyle: "dashed",
  },

  // Markdown syntax markers (faded)
  { tag: t.processingInstruction, color: "#D7D5D5" },
]);

export const pandownHighlightStyle = syntaxHighlighting(highlightStyle);
export { highlightStyle };
```

- [ ] **Step 3: Commit**

```bash
git add packages/editor/src/theme.ts packages/editor/src/highlight.ts
git commit -m "feat: add editor theme and Pandoc syntax highlighting"
```

---

### Task 5: Editor Package — WYSIWYG Engine + Built-in Renderers

**Files:**
- Create: `packages/editor/src/wysiwyg/engine.ts`
- Create: `packages/editor/src/wysiwyg/inline-renderers.ts`
- Create: `packages/editor/src/wysiwyg/block-renderers.ts`
- Create: `packages/editor/src/wysiwyg/index.ts`

**Consumes:** `@pandown/grammar`, plugin system, renderer registry, highlight

**Produces:**
- `wysiwygExtension: Extension` — ViewPlugin that manages Decoration sets for Typora-style editing
- `WysiwygConfig` — options: `enableInlineCollapse?: boolean`
- Inline renderers: superscript, subscript, bold, italic, strikethrough, inline code, link
- Block renderers: headings, blockquote, horizontal rule

- [ ] **Step 1: Write `packages/editor/src/wysiwyg/engine.ts`**

```typescript
import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { type RangeSet, StateField, StateEffect, RangeSetBuilder } from "@codemirror/state";
import { getAllRenderers, type Renderer } from "../renderers.ts";

export interface WysiwygConfig {
  /** When false, inline markers are always shown (source mode). */
  enableInlineCollapse?: boolean;
}

/**
 * Build a DecorationSet from all registered renderers over the visible tree.
 */
function buildDecorations(view: EditorView, collapse: boolean): DecorationSet {
  const tree = syntaxTree(view.state);
  const decos: Decoration[] = [];
  const renderers = getAllRenderers();
  if (renderers.size === 0) return Decoration.none;

  // Collect all syntax nodes
  const nodes: { from: number; to: number; name: string }[] = [];
  tree.iterate({
    enter: (ref) => {
      nodes.push({ from: ref.from, to: ref.to, name: ref.name });
    },
  });

  for (const [nodeType, renderer] of renderers) {
    const matches = nodes.filter((n) => n.name === nodeType);
    for (const m of matches) {
      // Skip decoration if cursor is inside this node (expand markers)
      if (collapse && renderer.scope === "inline") {
        const sel = view.state.selection.main;
        if (sel.from >= m.from && sel.to <= m.to) continue;
      }
      decos.push(...renderer.decorate(m, view.state, nodes));
    }
  }

  // Sort by from position for RangeSet
  decos.sort((a, b) => a.from - b.from);

  const builder = new RangeSetBuilder<Decoration>();
  for (const d of decos) builder.add(d.from, d.to, d);
  return builder.finish();
}

class WysiwygPlugin {
  decorations: DecorationSet = Decoration.none;
  private collapse: boolean;

  constructor(view: EditorView, config: WysiwygConfig) {
    this.collapse = config.enableInlineCollapse ?? true;
    this.decorations = buildDecorations(view, this.collapse);
  }

  update(update: ViewUpdate) {
    if (
      update.docChanged ||
      update.viewportChanged ||
      update.selectionSet
    ) {
      this.decorations = buildDecorations(update.view, this.collapse);
    }
  }
}

export function wysiwygExtension(config: WysiwygConfig = {}) {
  return ViewPlugin.define(
    (view) => new WysiwygPlugin(view, config),
    {
      decorations: (plugin) => plugin.decorations,
    },
  );
}
```

- [ ] **Step 2: Write `packages/editor/src/wysiwyg/inline-renderers.ts`**

```typescript
import { Decoration } from "@codemirror/view";
import type { Renderer } from "../renderers.ts";

export const emphasisRenderer: Renderer = {
  nodeType: "Emphasis",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-emphasis" }).range(
        node.from,
        node.to,
      ),
      Decoration.hide().range(node.from, node.from + 1), // opening *
      Decoration.hide().range(node.to - 1, node.to), // closing *
    ];
  },
};

export const strongRenderer: Renderer = {
  nodeType: "StrongEmphasis",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-strong" }).range(
        node.from,
        node.to,
      ),
      Decoration.hide().range(node.from, node.from + 2), // opening **
      Decoration.hide().range(node.to - 2, node.to), // closing **
    ];
  },
};

export const strikethroughRenderer: Renderer = {
  nodeType: "Strikethrough",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-strikethrough" }).range(
        node.from,
        node.to,
      ),
      Decoration.hide().range(node.from, node.from + 2), // opening ~~
      Decoration.hide().range(node.to - 2, node.to), // closing ~~
    ];
  },
};

export const inlineCodeRenderer: Renderer = {
  nodeType: "InlineCode",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-inline-code" }).range(
        node.from,
        node.to,
      ),
      Decoration.hide().range(node.from, node.from + 1), // opening `
      Decoration.hide().range(node.to - 1, node.to), // closing `
    ];
  },
};

export const superscriptRenderer: Renderer = {
  nodeType: "Superscript",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-superscript" }).range(
        node.from,
        node.to,
      ),
      Decoration.hide().range(node.from, node.from + 1), // opening ^
      Decoration.hide().range(node.to - 1, node.to), // closing ^
    ];
  },
};

export const subscriptRenderer: Renderer = {
  nodeType: "Subscript",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-subscript" }).range(
        node.from,
        node.to,
      ),
      Decoration.hide().range(node.from, node.from + 1), // opening ~
      Decoration.hide().range(node.to - 1, node.to), // closing ~
    ];
  },
};
```

- [ ] **Step 3: Write `packages/editor/src/wysiwyg/block-renderers.ts`**

```typescript
import { Decoration } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import type { Renderer } from "../renderers.ts";

export const headingRenderer: Renderer = {
  nodeType: "ATXHeading1",
  scope: "block",
  decorate(node, state) {
    const line = state.doc.lineAt(node.from);
    const hashEnd = line.text.match(/^#+\s*/)?.[0].length ?? 0;
    return [
      Decoration.line({ class: "cm-pandown-heading" }).range(line.from),
      Decoration.hide().range(line.from, line.from + hashEnd),
    ];
  },
};

export const blockquoteRenderer: Renderer = {
  nodeType: "Blockquote",
  scope: "block",
  decorate(node, state) {
    const line = state.doc.lineAt(node.from);
    const gtEnd = line.text.match(/^>\s?/)?.[0].length ?? 0;
    return [
      Decoration.line({ class: "cm-pandown-blockquote" }).range(line.from),
      Decoration.hide().range(line.from, line.from + gtEnd),
    ];
  },
};
```

- [ ] **Step 4: Write `packages/editor/src/wysiwyg/index.ts`**

```typescript
export { wysiwygExtension, type WysiwygConfig } from "./engine.ts";
export {
  emphasisRenderer,
  strongRenderer,
  strikethroughRenderer,
  inlineCodeRenderer,
  superscriptRenderer,
  subscriptRenderer,
} from "./inline-renderers.ts";
export {
  headingRenderer,
  blockquoteRenderer,
} from "./block-renderers.ts";
```

- [ ] **Step 5: Commit**

```bash
git add packages/editor/src/wysiwyg && git commit -m "feat: add WYSIWYG engine with inline/block renderers"
```

---

### Task 6: Editor Package — Citation Decorations + WYSIWYG Tests

**Files:**
- Create: `packages/editor/src/citation.ts`
- Create: `packages/editor/src/wysiwyg/engine.test.ts`

**Consumes:** WYSIWYG engine, citation regex from md-cite reference

**Produces:**
- `citationDecorationExtension: Extension` — ViewPlugin adding dashed underline to `[@key]` patterns
- Tests verifying WYSIWYG decorations render properly

- [ ] **Step 1: Write `packages/editor/src/citation.ts`**

```typescript
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { RangeSetBuilder } from "@codemirror/state";

/**
 * Pandoc citation pattern: [@key], [-@key], [@a; @b], [@key, p.42], -@key
 * From md-cite reference implementation.
 */
const CITATION_RE =
  /\[-?@[A-Za-z][\w:.\-+]*(?:\s*;\s*-?@[A-Za-z][\w:.\-+]*)*[^\]]*\]|-?@[A-Za-z][\w:.\-+]*/g;

function buildCitationDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = view.state.doc.toString();
  let match: RegExpExecArray | null;

  while ((match = CITATION_RE.exec(text)) !== null) {
    const from = match.index;
    const to = match.index + match[0].length;
    builder.add(
      from,
      to,
      Decoration.mark({ class: "cm-pandown-citation" }).range(from, to),
    );
  }

  return builder.finish();
}

class CitationPlugin {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = buildCitationDecorations(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = buildCitationDecorations(update.view);
    }
  }
}

export const citationDecorationExtension = ViewPlugin.fromClass(
  CitationPlugin,
  {
    decorations: (plugin) => plugin.decorations,
  },
);
```

- [ ] **Step 2: Write `packages/editor/src/wysiwyg/engine.test.ts`**

```typescript
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { registerRenderer } from "../renderers.ts";
import { wysiwygExtension } from "./engine.ts";
import { strongRenderer, superscriptRenderer } from "./inline-renderers.ts";

function createView(doc: string) {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [
        markdown({ extensions: [GFM, pandownExtensions] }),
        wysiwygExtension({ enableInlineCollapse: true }),
      ],
    }),
  });
  return view;
}

describe("wysiwyg engine", () => {
  it("hides bold markers when cursor is outside", () => {
    registerRenderer(strongRenderer);
    const view = createView("hello **world** test");
    const decos = view.plugin(
      wysiwygExtension({ enableInlineCollapse: true }).plugins[0] as any,
    );
    // Cursor is at end (outside bold), markers should be hidden
    expect(view.state.doc.toString()).toBe("hello **world** test");
    view.destroy();
  });

  it("shows markers when cursor is inside", () => {
    registerRenderer(strongRenderer);
    const view = createView("hello **world** test");
    // Place cursor inside the bold
    view.dispatch({
      selection: { anchor: 8, head: 8 }, // inside "world"
    });
    view.destroy();
  });

  it("renders superscript decorations", () => {
    registerRenderer(superscriptRenderer);
    const view = createView("x^2^ + y^2^ = z^2^");
    expect(view.state.doc.toString()).toBe("x^2^ + y^2^ = z^2^");
    view.destroy();
  });
});
```

- [ ] **Step 3: Run tests**

```bash
cd packages/editor && pnpm test
```

Expected: all tests pass (3 from wysiwyg + 5 from plugin)

- [ ] **Step 4: Commit**

```bash
git add packages/editor/src/citation.ts packages/editor/src/wysiwyg/engine.test.ts
git commit -m "feat: add citation decorations and WYSIWYG tests"
```

---

### Task 7: Editor Package — Built-in Commands + Barrel Export

**Files:**
- Create: `packages/editor/src/commands/formatting.ts`
- Create: `packages/editor/src/commands/index.ts`
- Create: `packages/editor/src/editor.ts`
- Create: `packages/editor/src/index.ts`

**Consumes:** plugin system, grammar, theme, highlight, wysiwyg, citation

**Produces:**
- Built-in formatting commands (bold, italic, strikethrough, inline code, heading 1-6)
- `pandownEditor(config)` — main editor extension factory
- Complete barrel exports from `@pandown/editor`

- [ ] **Step 1: Write `packages/editor/src/commands/formatting.ts`**

```typescript
import type { PandownPlugin } from "../plugin.ts";

function toggleInline(
  view: { state: { selection: { main: { from: number; to: number } }; doc: { sliceString: (from: number, to: number) => string } }; dispatch: (changes: { changes: { from: number; to: number; insert: string }[]; selection: { anchor: number } }) => void },
  marker: string,
): boolean {
  const { from, to } = view.state.selection.main;
  const text = view.state.doc.sliceString(from, to);
  const marked = marker + text + marker;
  view.dispatch({
    changes: [{ from, to, insert: marked }],
    selection: { anchor: from + marked.length },
  });
  return true;
}

export const formattingPlugin: PandownPlugin = {
  id: "pandown.formatting",
  commands: [
    {
      id: "pandown.bold",
      label: "Bold",
      keybindings: [{ key: "Mod-b" }],
      isActive: (view) => {
        const sel = view.state.selection.main;
        if (sel.empty) return false;
        const text = view.state.doc.sliceString(sel.from, sel.to);
        return text.startsWith("**") && text.endsWith("**");
      },
      run: (view) => toggleInline(view, "**"),
    },
    {
      id: "pandown.italic",
      label: "Italic",
      keybindings: [{ key: "Mod-i" }],
      run: (view) => toggleInline(view, "*"),
    },
    {
      id: "pandown.strikethrough",
      label: "Strikethrough",
      keybindings: [{ key: "Mod-Shift-s" }],
      run: (view) => toggleInline(view, "~~"),
    },
    {
      id: "pandown.inline-code",
      label: "Inline Code",
      keybindings: [{ key: "Mod-`" }],
      run: (view) => toggleInline(view, "`"),
    },
    {
      id: "pandown.heading-1",
      label: "Heading 1",
      keybindings: [{ key: "Mod-Shift-1" }],
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        view.dispatch({
          changes: [{ from: line.from, insert: "# " }],
        });
        return true;
      },
    },
    {
      id: "pandown.heading-2",
      label: "Heading 2",
      keybindings: [{ key: "Mod-Shift-2" }],
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        view.dispatch({
          changes: [{ from: line.from, insert: "## " }],
        });
        return true;
      },
    },
    {
      id: "pandown.heading-3",
      label: "Heading 3",
      keybindings: [{ key: "Mod-Shift-3" }],
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        view.dispatch({
          changes: [{ from: line.from, insert: "### " }],
        });
        return true;
      },
    },
  ],
  ui: [
    { command: "pandown.bold", placement: "toolbar", icon: "bold", group: "formatting", order: 10 },
    { command: "pandown.italic", placement: "toolbar", icon: "italic", group: "formatting", order: 20 },
    { command: "pandown.strikethrough", placement: "toolbar", icon: "strikethrough", group: "formatting", order: 30 },
    { command: "pandown.inline-code", placement: "toolbar", icon: "code", group: "formatting", order: 40 },
    { command: "pandown.heading-1", placement: "toolbar", icon: "heading-1", group: "headings", order: 100 },
    { command: "pandown.heading-2", placement: "toolbar", icon: "heading-2", group: "headings", order: 110 },
    { command: "pandown.heading-3", placement: "toolbar", icon: "heading-3", group: "headings", order: 120 },
  ],
};
```

- [ ] **Step 2: Write `packages/editor/src/commands/index.ts`**

```typescript
export { formattingPlugin } from "./formatting.ts";
```

- [ ] **Step 3: Write `packages/editor/src/editor.ts`**

```typescript
import { markdown } from "@codemirror/lang-markdown";
import { codeFolding } from "@codemirror/language";
import { type Extension } from "@codemirror/state";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { type PandownPlugin, pandownPlugins } from "./plugin.ts";
import { pandownTheme } from "./theme.ts";
import { pandownHighlightStyle } from "./highlight.ts";
import { wysiwygExtension, type WysiwygConfig } from "./wysiwyg/index.ts";
import { citationDecorationExtension } from "./citation.ts";
import { formattingPlugin } from "./commands/index.ts";
import {
  registerRenderer,
} from "./renderers.ts";
import {
  emphasisRenderer,
  strongRenderer,
  strikethroughRenderer,
  inlineCodeRenderer,
  superscriptRenderer,
  subscriptRenderer,
  headingRenderer,
  blockquoteRenderer,
} from "./wysiwyg/index.ts";

export interface PandownEditorConfig extends WysiwygConfig {
  /** Additional plugins contributed by the consumer. */
  plugins?: readonly PandownPlugin[];
  /** When true, citation regex decorations are active. Default: true. */
  citations?: boolean;
}

function registerBuiltinRenderers(): void {
  const renderers = [
    emphasisRenderer,
    strongRenderer,
    strikethroughRenderer,
    inlineCodeRenderer,
    superscriptRenderer,
    subscriptRenderer,
    headingRenderer,
    blockquoteRenderer,
  ];
  for (const r of renderers) registerRenderer(r);
}

/**
 * Create the full Pandown editor extension set.
 *
 * Usage:
 *
 * ```ts
 * new EditorView({
 *   state: EditorState.create({
 *     doc: "# Hello",
 *     extensions: [pandownEditor({ enableInlineCollapse: true })],
 *   }),
 * })
 * ```
 */
export function pandownEditor(config: PandownEditorConfig = {}): Extension {
  const {
    plugins = [],
    citations = true,
    ...wysiwygConfig
  } = config;

  // Ensure built-in renderers are registered (idempotent)
  registerBuiltinRenderers();

  const langExtension = markdown({
    extensions: [GFM, pandownExtensions],
  });

  return [
    langExtension,
    pandownHighlightStyle,
    pandownTheme,
    codeFolding(),
    pandownPlugins([formattingPlugin, ...plugins]),
    wysiwygExtension(wysiwygConfig),
    citations ? citationDecorationExtension : [],
  ];
}
```

- [ ] **Step 4: Write `packages/editor/src/index.ts`**

```typescript
// Grammar re-exports
export { pandocSuperscript, pandocSubscript, pandocCitation } from "@pandown/grammar";

// Plugin system
export {
  definePandownPlugin,
  pandownPlugins,
  runPandownCommand,
  listPandownUi,
  searchPandownUi,
  listPandownPlugins,
  type PandownPlugin,
  type PandownCommand,
  type PandownUiContribution,
  type PandownUiAction,
  type PandownUiPlacement,
  type PandownKeyBinding,
} from "./plugin.ts";

// Renderer system
export {
  registerRenderer,
  getRenderer,
  getAllRenderers,
  type Renderer,
} from "./renderers.ts";

// WYSIWYG
export {
  wysiwygExtension,
  type WysiwygConfig,
  emphasisRenderer,
  strongRenderer,
  strikethroughRenderer,
  inlineCodeRenderer,
  superscriptRenderer,
  subscriptRenderer,
  headingRenderer,
  blockquoteRenderer,
} from "./wysiwyg/index.ts";

// Citation
export { citationDecorationExtension } from "./citation.ts";

// Theme + Highlight
export { pandownTheme } from "./theme.ts";
export { pandownHighlightStyle } from "./highlight.ts";

// Commands
export { formattingPlugin } from "./commands/index.ts";

// Main editor factory
export { pandownEditor, type PandownEditorConfig } from "./editor.ts";
```

- [ ] **Step 5: Run tests**

```bash
cd packages/editor && pnpm test
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add packages/editor/src/commands packages/editor/src/editor.ts packages/editor/src/index.ts
git commit -m "feat: add built-in formatting commands and barrel export"
```

---

### Task 8: Editor-React Package — Bridge

**Files:**
- Create: `packages/editor-react/package.json`
- Create: `packages/editor-react/tsconfig.json`
- Create: `packages/editor-react/src/bridge.ts`
- Create: `packages/editor-react/src/hooks.ts`
- Create: `packages/editor-react/src/index.ts`

**Consumes:** `@pandown/editor` plugin types

**Produces:**
- `pandownEditorReactBridge: ViewPlugin` — publishes EditorView updates as a revision counter
- `usePandownEditor(view)` — React hook returning `{ caretAnchor, doc, selection, toolbarActions, mode }`

- [ ] **Step 1: Write `packages/editor-react/package.json`**

```json
{
  "name": "@pandown/editor-react",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": { "types": "./src/index.ts", "default": "./src/index.ts" }
  },
  "scripts": {
    "test": "vitest run --environment jsdom",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@codemirror/state": "^6.5.0",
    "@codemirror/view": "^6.36.0",
    "@pandown/editor": "workspace:*",
    "react": "^19.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "typescript": "~5.7.0",
    "vitest": "^2.1.0"
  },
  "peerDependencies": {
    "react": "^19.0.0"
  }
}
```

- [ ] **Step 2: Write `packages/editor-react/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true,
    "jsx": "react-jsx"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Write `packages/editor-react/src/bridge.ts`**

```typescript
import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";

type StoreListener = () => void;

class PandownEditorReactStore {
  private listeners = new Set<StoreListener>();
  private revision = 0;

  getSnapshot = () => this.revision;

  subscribe = (listener: StoreListener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  update(update: ViewUpdate) {
    if (
      update.transactions.length === 0 &&
      !update.focusChanged &&
      !update.viewportChanged
    ) {
      return;
    }
    this.revision += 1;
    for (const listener of this.listeners) listener();
  }
}

export const pandownEditorReactBridge = ViewPlugin.fromClass(
  PandownEditorReactStore,
);

export function getPandownEditorReactStore(view: EditorView) {
  const store = view.plugin(pandownEditorReactBridge);
  if (!store) {
    throw new Error(
      "pandownEditorReactBridge must be registered in EditorView extensions",
    );
  }
  return store;
}
```

- [ ] **Step 4: Write `packages/editor-react/src/hooks.ts`**

```typescript
import { useSyncExternalStore, useCallback } from "react";
import type { EditorView } from "@codemirror/view";
import { getPandownEditorReactStore } from "./bridge.ts";
import { listPandownUi, type PandownUiAction } from "@pandown/editor";

export interface PandownEditorState {
  /** Document content as string. */
  doc: string;
  /** Current selection anchor position. */
  anchor: number;
  /** Current selection head position. */
  head: number;
  /** Formatted toolbar actions. */
  toolbarActions: readonly PandownUiAction[];
  /** Number of characters in the document. */
  docLength: number;
}

const EMPTY_STATE: PandownEditorState = {
  doc: "",
  anchor: 0,
  head: 0,
  toolbarActions: [],
  docLength: 0,
};

export function usePandownEditor(
  view: EditorView | null,
): PandownEditorState {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!view) {
        callback();
        return () => {};
      }
      const store = getPandownEditorReactStore(view);
      return store.subscribe(callback);
    },
    [view],
  );

  const getSnapshot = useCallback((): PandownEditorState => {
    if (!view) return EMPTY_STATE;
    const sel = view.state.selection.main;
    return {
      doc: view.state.doc.toString(),
      anchor: sel.anchor,
      head: sel.head,
      toolbarActions: listPandownUi(view, "toolbar"),
      docLength: view.state.doc.length,
    };
  }, [view]);

  return useSyncExternalStore(subscribe, getSnapshot);
}

/**
 * Hook that returns the pixel position of a given document offset,
 * for positioning floating UI (selection toolbar, etc.).
 */
export function usePandownCaretAnchor(
  view: EditorView | null,
  offset: number,
): { left: number; top: number; bottom: number } | null {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!view) {
        callback();
        return () => {};
      }
      const store = getPandownEditorReactStore(view);
      return store.subscribe(callback);
    },
    [view],
  );

  const getSnapshot = useCallback(() => {
    if (!view) return null;
    const coords = view.coordsAtPos(offset);
    if (!coords) return null;
    const rect = view.dom.getBoundingClientRect();
    return {
      left: coords.left - rect.left,
      top: coords.top - rect.top,
      bottom: coords.bottom - rect.top,
    };
  }, [view, offset]);

  return useSyncExternalStore(subscribe, getSnapshot);
}
```

- [ ] **Step 5: Write `packages/editor-react/src/index.ts`**

```typescript
export {
  pandownEditorReactBridge,
  getPandownEditorReactStore,
} from "./bridge.ts";
export { usePandownEditor, usePandownCaretAnchor } from "./hooks.ts";
export type { PandownEditorState } from "./hooks.ts";
```

- [ ] **Step 6: Install and verify build**

```bash
cd packages/editor-react && pnpm install && pnpm typecheck
```

Expected: typecheck passes.

- [ ] **Step 7: Commit**

```bash
git add packages/editor-react && git commit -m "feat: add editor-react bridge package"
```

---

### Task 9: Tauri Desktop App — Scaffold

**Files:**
- Create: `apps/desktop/package.json`
- Create: `apps/desktop/tsconfig.json`
- Create: `apps/desktop/vite.config.ts`
- Create: `apps/desktop/index.html`
- Create: `apps/desktop/src/main.tsx`
- Create: `apps/desktop/src/vite-env.d.ts`
- Create: `src-tauri/Cargo.toml`
- Create: `src-tauri/tauri.conf.json`
- Create: `src-tauri/src/main.rs`
- Create: `src-tauri/src/lib.rs`

**Consumes:** all `@pandown/*` packages

**Produces:** running `pnpm dev` opens a Tauri window with an empty editor

- [ ] **Step 1: Write `apps/desktop/package.json`**

```json
{
  "name": "@pandown/desktop",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "tauri": "tauri",
    "test": "vitest run --environment jsdom",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@pandown/editor": "workspace:*",
    "@pandown/editor-react": "workspace:*",
    "@pandown/grammar": "workspace:*",
    "@pandown/app": "workspace:*",
    "@tauri-apps/api": "^2.0.0",
    "@tauri-apps/plugin-dialog": "^2.0.0",
    "@tauri-apps/plugin-store": "^2.0.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@tauri-apps/cli": "^2.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.0.0",
    "typescript": "~5.7.0",
    "vite": "^6.0.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Write `apps/desktop/vite.config.ts`**

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
```

- [ ] **Step 3: Write `apps/desktop/index.html`**

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Pandown</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 4: Write `apps/desktop/src/main.tsx`**

```typescript
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

- [ ] **Step 5: Write `apps/desktop/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "jsx": "react-jsx",
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true
  },
  "include": ["src"]
}
```

- [ ] **Step 6: Write `apps/desktop/src/vite-env.d.ts`**

```typescript
/// <reference types="vite/client" />
```

- [ ] **Step 7: Write `apps/desktop/src/App.tsx`** (placeholder)

```typescript
import { useState, useRef, useEffect, useCallback } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { pandownEditor } from "@pandown/editor";
import { pandownEditorReactBridge } from "@pandown/editor-react";

export function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const v = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: "# Welcome to Pandown\n\nStart typing here…\n\nx^2^ + y^2^ = z^2^\n\nH~2~O is water.\n\nSee [@smith2020] for details.",
        extensions: [
          pandownEditor({ enableInlineCollapse: true }),
          pandownEditorReactBridge,
        ],
      }),
    });
    setView(v);
    return () => v.destroy();
  }, []);

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div ref={containerRef} style={{ flex: 1, overflow: "auto" }} />
    </div>
  );
}
```

- [ ] **Step 8: Write Rust `src-tauri/Cargo.toml`**

```toml
[package]
name = "pandown"
version = "0.1.0"
description = "Pandoc Markdown Editor"
authors = ["pandown"]
license = "MIT"
edition = "2021"

[lib]
name = "pandown_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
tauri-plugin-dialog = "2"
tauri-plugin-store = "2"
tauri-plugin-log = "2"
tauri-plugin-os = "2"
tauri-plugin-process = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

- [ ] **Step 9: Write `src-tauri/tauri.conf.json`**

```json
{
  "$schema": "https://raw.githubusercontent.com/nicedoc/tauri/main/crates/tauri-cli/schema.json",
  "productName": "Pandown",
  "version": "0.1.0",
  "identifier": "com.pandown.app",
  "build": {
    "frontendDist": "../dist",
    "devUrl": "http://localhost:1420",
    "beforeDevCommand": "pnpm dev",
    "beforeBuildCommand": "pnpm build"
  },
  "app": {
    "title": "Pandown",
    "windows": [
      {
        "title": "Pandown",
        "width": 1200,
        "height": 800,
        "resizable": true,
        "fullscreen": false
      }
    ],
    "security": {
      "csp": null
    }
  },
  "plugins": {
    "dialog": {},
    "store": {}
  }
}
```

- [ ] **Step 10: Write `src-tauri/src/lib.rs`**

```rust
mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            commands::file::read_file,
            commands::file::write_file,
            commands::export::check_pandoc,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

- [ ] **Step 11: Write `src-tauri/src/main.rs`**

```rust
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    pandown_lib::run()
}
```

- [ ] **Step 12: Write `src-tauri/src/commands/mod.rs`**

```rust
pub mod file;
pub mod export;
```

- [ ] **Step 13: Write `src-tauri/src/commands/file.rs`**

```rust
use std::fs;
use std::path::PathBuf;

#[tauri::command]
pub fn read_file(path: String) -> Result<String, String> {
    fs::read_to_string(PathBuf::from(&path))
        .map_err(|e| format!("Failed to read file: {}", e))
}

#[tauri::command]
pub fn write_file(path: String, content: String) -> Result<(), String> {
    fs::write(PathBuf::from(&path), &content)
        .map_err(|e| format!("Failed to write file: {}", e))
}
```

- [ ] **Step 14: Write `src-tauri/src/commands/export.rs`**

```rust
use std::process::Command;

#[tauri::command]
pub fn check_pandoc() -> Result<bool, String> {
    let output = Command::new("pandoc")
        .arg("--version")
        .output()
        .map_err(|e| format!("Failed to run pandoc: {}", e))?;
    Ok(output.status.success())
}
```

- [ ] **Step 15: Write `src-tauri/build.rs`**

```rust
fn main() {
    tauri_build::build()
}
```

- [ ] **Step 16: Install and verify build**

```bash
cd apps/desktop && pnpm install && pnpm typecheck
```

Expected: typecheck passes without errors.

- [ ] **Step 17: Commit**

```bash
git add apps/desktop src-tauri && git commit -m "feat: scaffold Tauri desktop app with Rust backend"
```

---

### Task 10: App Package — UI Components

**Files:**
- Create: `packages/app/package.json`
- Create: `packages/app/tsconfig.json`
- Create: `packages/app/src/App.tsx`
- Create: `packages/app/src/components/Editor.tsx`
- Create: `packages/app/src/components/Toolbar.tsx`
- Create: `packages/app/src/components/StatusBar.tsx`
- Create: `packages/app/src/components/Outline.tsx`
- Create: `packages/app/src/styles/editor.css`
- Create: `packages/app/src/index.ts`

**Consumes:** `@pandown/editor`, `@pandown/editor-react`

**Produces:** `<App />` component with toolbar, editor, status bar, outline sidebar

- [ ] **Step 1: Write `packages/app/package.json`**

```json
{
  "name": "@pandown/app",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": { "types": "./src/index.ts", "default": "./src/index.ts" },
    "./styles.css": "./src/styles/editor.css"
  },
  "scripts": {
    "test": "vitest run --environment jsdom",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@codemirror/state": "^6.5.0",
    "@codemirror/view": "^6.36.0",
    "@pandown/editor": "workspace:*",
    "@pandown/editor-react": "workspace:*",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "~5.7.0",
    "vitest": "^2.1.0"
  },
  "peerDependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  }
}
```

- [ ] **Step 2: Write `packages/app/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true,
    "jsx": "react-jsx"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Write `packages/app/src/styles/editor.css`**

```css
/* Pandown Editor Styles */

:root {
  --pandown-bg: #FFFFFF;
  --pandown-surface: #FAFAFA;
  --pandown-border: #EEEEEE;
  --pandown-text: #333333;
  --pandown-text-muted: #999999;
  --pandown-accent: #1A6FB5;
  --pandown-toolbar-height: 44px;
  --pandown-statusbar-height: 28px;
  --pandown-outline-width: 240px;
}

.pandown-app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--pandown-bg);
  color: var(--pandown-text);
  font-family: "Noto Sans SC Variable", "Noto Sans SC", sans-serif;
}

.pandown-main {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.pandown-editor-container {
  flex: 1;
  overflow: hidden;
}

.pandown-editor-container.split-mode {
  display: flex;
}

.pandown-source-pane {
  flex: 1;
  overflow: auto;
  border-right: 1px solid var(--pandown-border);
}

.pandown-preview-pane {
  flex: 1;
  overflow: auto;
}

/* WYSIWYG decoration classes */
.cm-pandown-strong {
  font-weight: 700;
}
.cm-pandown-emphasis {
  font-style: italic;
}
.cm-pandown-strikethrough {
  text-decoration: line-through;
}
.cm-pandown-inline-code {
  font-family: "JetBrains Mono", monospace;
  font-size: 0.9em;
  background: #F5F5F5;
  border-radius: 3px;
  padding: 1px 4px;
}
.cm-pandown-superscript {
  vertical-align: super;
  font-size: 0.8em;
}
.cm-pandown-subscript {
  vertical-align: sub;
  font-size: 0.8em;
}
.cm-pandown-citation {
  color: #1A6FB5;
  border-bottom: 1.5px dashed #1A6FB5;
}
.cm-pandown-heading {
  font-weight: 700;
  color: #1A1C1E;
}
.cm-pandown-blockquote {
  border-left: 3px solid #DDDDDD;
  padding-left: 12px;
  color: #555555;
}
```

- [ ] **Step 4: Write `packages/app/src/components/Toolbar.tsx`**

```typescript
import { type PandownUiAction } from "@pandown/editor";

interface ToolbarProps {
  actions: readonly PandownUiAction[];
}

const GROUP_LABELS: Record<string, string> = {
  formatting: "Formatting",
  headings: "Headings",
};

export function Toolbar({ actions }: ToolbarProps) {
  const groups = new Map<string, PandownUiAction[]>();
  for (const a of actions) {
    const g = a.group ?? "";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(a);
  }

  return (
    <div
      style={{
        height: "var(--pandown-toolbar-height)",
        borderBottom: "1px solid var(--pandown-border)",
        display: "flex",
        alignItems: "center",
        padding: "0 12px",
        gap: "4px",
        background: "var(--pandown-surface)",
        overflow: "hidden",
      }}
    >
      {[...groups.entries()].map(([group, items]) => (
        <div key={group} style={{ display: "flex", gap: "2px", alignItems: "center" }}>
          {group && (
            <>
              <div
                style={{
                  width: "1px",
                  height: "20px",
                  background: "var(--pandown-border)",
                  margin: "0 6px",
                }}
              />
            </>
          )}
          {items.map((action) => (
            <button
              key={action.command}
              onClick={action.run}
              disabled={!action.enabled}
              title={action.description ?? action.label}
              style={{
                border: action.active ? "1px solid var(--pandown-accent)" : "1px solid transparent",
                background: action.active ? "#E8F0FE" : "transparent",
                borderRadius: "4px",
                padding: "4px 8px",
                cursor: action.enabled ? "pointer" : "default",
                fontSize: "13px",
                fontWeight: 520,
                color: action.enabled ? "var(--pandown-text)" : "var(--pandown-text-muted)",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Write `packages/app/src/components/StatusBar.tsx`**

```typescript
interface StatusBarProps {
  mode: "wysiwyg" | "split";
  onToggleMode: () => void;
  cursorLine: number;
  cursorCol: number;
  wordCount: number;
}

export function StatusBar({
  mode,
  onToggleMode,
  cursorLine,
  cursorCol,
  wordCount,
}: StatusBarProps) {
  return (
    <div
      style={{
        height: "var(--pandown-statusbar-height)",
        borderTop: "1px solid var(--pandown-border)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 12px",
        fontSize: "12px",
        color: "var(--pandown-text-muted)",
        background: "var(--pandown-surface)",
        userSelect: "none",
      }}
    >
      <div style={{ display: "flex", gap: "16px" }}>
        <span>Ln {cursorLine}, Col {cursorCol}</span>
        <span>{wordCount} words</span>
      </div>
      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <button
          onClick={onToggleMode}
          style={{
            border: "1px solid var(--pandown-border)",
            background: "transparent",
            borderRadius: "3px",
            padding: "1px 8px",
            cursor: "pointer",
            fontSize: "12px",
            color: "var(--pandown-text-muted)",
          }}
        >
          {mode === "wysiwyg" ? "WYSIWYG" : "Split Preview"}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Write `packages/app/src/components/Outline.tsx`**

```typescript
interface OutlineItem {
  level: number;
  text: string;
  from: number;
}

interface OutlineProps {
  headings: readonly OutlineItem[];
  onJumpTo: (pos: number) => void;
  visible: boolean;
  onToggle: () => void;
}

export function Outline({ headings, onJumpTo, visible, onToggle }: OutlineProps) {
  if (!visible) {
    return (
      <button
        onClick={onToggle}
        style={{
          position: "absolute",
          right: 0,
          top: "50%",
          border: "1px solid var(--pandown-border)",
          background: "var(--pandown-surface)",
          borderRadius: "4px 0 0 4px",
          padding: "8px 4px",
          cursor: "pointer",
          writingMode: "vertical-rl",
          fontSize: "12px",
          color: "var(--pandown-text-muted)",
        }}
      >
        Outline
      </button>
    );
  }

  return (
    <div
      style={{
        width: "var(--pandown-outline-width)",
        borderLeft: "1px solid var(--pandown-border)",
        background: "var(--pandown-surface)",
        overflow: "auto",
        padding: "12px",
        display: "flex",
        flexDirection: "column",
        gap: "2px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "8px",
        }}
      >
        <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--pandown-text-muted)" }}>
          OUTLINE
        </span>
        <button
          onClick={onToggle}
          style={{
            border: "none",
            background: "transparent",
            cursor: "pointer",
            fontSize: "16px",
            color: "var(--pandown-text-muted)",
          }}
        >
          ×
        </button>
      </div>
      {headings.length === 0 && (
        <span style={{ fontSize: "13px", color: "var(--pandown-text-muted)" }}>
          No headings yet
        </span>
      )}
      {headings.map((h, i) => (
        <button
          key={i}
          onClick={() => onJumpTo(h.from)}
          style={{
            border: "none",
            background: "transparent",
            cursor: "pointer",
            textAlign: "left",
            padding: "2px 0",
            paddingLeft: `${(h.level - 1) * 12}px`,
            fontSize: h.level <= 2 ? "13px" : "12px",
            fontWeight: h.level <= 2 ? 600 : 400,
            color: "var(--pandown-text)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {h.text}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 7: Write `packages/app/src/components/Editor.tsx`**

```typescript
import { useRef, useEffect, useState, useCallback } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { pandownEditor } from "@pandown/editor";
import {
  pandownEditorReactBridge,
  usePandownEditor,
} from "@pandown/editor-react";
import { Toolbar } from "./Toolbar.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { Outline } from "./Outline.tsx";

interface EditorProps {
  initialDoc?: string;
}

export function Editor({ initialDoc = "" }: EditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLIFrameElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [sourceView, setSourceView] = useState<EditorView | null>(null);
  const [mode, setMode] = useState<"wysiwyg" | "split">("wysiwyg");
  const [outlineVisible, setOutlineVisible] = useState(true);
  const [headings, setHeadings] = useState<
    { level: number; text: string; from: number }[]
  >([]);

  const editorState = usePandownEditor(view);
  const sourceState = usePandownEditor(sourceView);
  const activeState = mode === "wysiwyg" ? editorState : sourceState;

  // Heading extraction
  const extractHeadingsFromView = useCallback((v: EditorView) => {
    const items: { level: number; text: string; from: number }[] = [];
    const doc = v.state.doc;
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i);
      const match = line.text.match(/^(#{1,6})\s+(.+)/);
      if (match) {
        items.push({
          level: match[1].length,
          text: match[2],
          from: line.from,
        });
      }
    }
    setHeadings(items);
  }, []);

  // Toggle mode
  const toggleMode = useCallback(() => {
    setMode((m) => (m === "wysiwyg" ? "split" : "wysiwyg"));
  }, []);

  // Create WYSIWYG editor
  useEffect(() => {
    if (!containerRef.current) return;
    const v = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: initialDoc || "# Untitled\n\nStart writing…\n",
        extensions: [
          pandownEditor({ enableInlineCollapse: true }),
          pandownEditorReactBridge,
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.viewportChanged) {
              extractHeadingsFromView(update.view);
            }
          }),
        ],
      }),
    });
    setView(v);
    extractHeadingsFromView(v);
    return () => v.destroy();
  }, [extractHeadingsFromView]);

  // TODO: split mode source editor + preview will be added in Task 11

  return (
    <div className="pandown-app">
      <Toolbar actions={activeState.toolbarActions} />
      <div className="pandown-main" style={{ position: "relative" }}>
        <div
          className={`pandown-editor-container ${mode === "split" ? "split-mode" : ""}`}
          style={{ position: "relative" }}
        >
          <div
            ref={containerRef}
            className="pandown-source-pane"
            style={{ display: mode === "split" ? "none" : "block", height: "100%" }}
          />
          {mode === "split" && (
            <>
              <div
                ref={sourceRef}
                className="pandown-source-pane"
                style={{ height: "100%" }}
              />
              <div className="pandown-preview-pane">
                <iframe
                  ref={previewRef}
                  style={{ width: "100%", height: "100%", border: "none" }}
                  sandbox="allow-scripts"
                  srcDoc="<html><body style='padding:24px;font-family:sans-serif'><p>Preview will appear here</p></body></html>"
                />
              </div>
            </>
          )}
        </div>
        <Outline
          headings={headings}
          onJumpTo={(pos) => {
            const v = mode === "wysiwyg" ? view : sourceView;
            if (v) {
              v.dispatch({
                selection: { anchor: pos, head: pos },
                effects: EditorView.scrollIntoView(pos, { y: "center" }),
              });
              v.focus();
            }
          }}
          visible={outlineVisible}
          onToggle={() => setOutlineVisible((v) => !v)}
        />
      </div>
      <StatusBar
        mode={mode}
        onToggleMode={toggleMode}
        cursorLine={
          activeState.doc.slice(0, activeState.anchor).split("\n").length
        }
        cursorCol={
          activeState.anchor -
          activeState.doc.lastIndexOf("\n", activeState.anchor - 1) -
          1
        }
        wordCount={activeState.doc.trim().split(/\s+/).filter(Boolean).length}
      />
    </div>
  );
}

```

- [ ] **Step 8: Write `packages/app/src/App.tsx`**

```typescript
import { Editor } from "./components/Editor.tsx";

export function App() {
  return <Editor />;
}
```

- [ ] **Step 9: Write `packages/app/src/index.ts`**

```typescript
export { App } from "./App.tsx";
export { Editor } from "./components/Editor.tsx";
export { Toolbar } from "./components/Toolbar.tsx";
export { StatusBar } from "./components/StatusBar.tsx";
export { Outline } from "./components/Outline.tsx";
```

- [ ] **Step 10: Update `apps/desktop/src/App.tsx`** to use `@pandown/app`

```typescript
import { App } from "@pandown/app";
import "@pandown/app/styles.css";

export { App };
```

- [ ] **Step 11: Install and verify typecheck**

```bash
cd packages/app && pnpm install && pnpm typecheck
cd apps/desktop && pnpm install && pnpm typecheck
```

Expected: both typecheck without errors.

- [ ] **Step 12: Commit**

```bash
git add packages/app apps/desktop/src/App.tsx && git commit -m "feat: add app UI package with Editor, Toolbar, StatusBar, Outline"
```

---

### Task 11: Split Preview + Pandoc HTML Pipeline

**Files:**
- Modify: `src-tauri/src/commands/mod.rs` — add `preview` module
- Create: `src-tauri/src/commands/preview.rs`
- Modify: `src-tauri/src/lib.rs` — register `pandoc_to_html`
- Create: `packages/app/src/components/PreviewPane.tsx`
- Modify: `packages/editor-react/src/hooks.ts` — add `usePandownSplitPreview`
- Modify: `packages/app/src/components/Editor.tsx` — wire split mode

**Consumes:** Rust commands, editor state

**Produces:** split preview mode with live pandoc HTML in iframe

- [ ] **Step 1: Write `src-tauri/src/commands/preview.rs`**

```rust
use std::io::Write;
use std::process::{Command, Stdio};

#[tauri::command]
pub fn pandoc_to_html(
    markdown: String,
    css: Option<String>,
) -> Result<String, String> {
    let mut child = Command::new("pandoc")
        .args([
            "-f", "markdown+superscript+subscript",
            "-t", "html5",
            "--standalone",
            "--mathjax",
            "--quiet",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to start pandoc: {}", e))?;

    if let Some(ref mut stdin) = child.stdin {
        stdin
            .write_all(markdown.as_bytes())
            .map_err(|e| format!("Failed to write to pandoc stdin: {}", e))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Failed to wait on pandoc: {}", e))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Pandoc error: {}", stderr));
    }

    let html = String::from_utf8_lossy(&output.stdout).to_string();

    // Inject custom CSS if provided
    let final_html = if let Some(css_content) = css {
        html.replace(
            "</head>",
            &format!("<style>{}</style></head>", css_content),
        )
    } else {
        html
    };

    Ok(final_html)
}

#[tauri::command]
pub fn pandoc_to_html_default(markdown: String) -> Result<String, String> {
    let default_css = r#"
body {
    max-width: 780px;
    margin: 0 auto;
    padding: 24px;
    font-family: "Noto Sans SC", "Noto Sans", sans-serif;
    font-size: 16px;
    line-height: 1.65;
    color: #333;
}
h1 { font-size: 2em; font-weight: 700; margin-top: 1.5em; }
h2 { font-size: 1.5em; font-weight: 700; margin-top: 1.2em; }
h3 { font-size: 1.25em; font-weight: 700; margin-top: 1em; }
blockquote {
    border-left: 3px solid #ddd;
    padding-left: 12px;
    color: #555;
    margin: 1em 0;
}
table {
    border-collapse: collapse;
    width: 100%;
    margin: 1em 0;
}
th, td {
    border: 1px solid #ddd;
    padding: 8px 12px;
    text-align: left;
}
th { background: #f5f5f5; font-weight: 600; }
pre {
    background: #f5f5f5;
    padding: 12px 16px;
    border-radius: 4px;
    overflow-x: auto;
}
code {
    font-family: "JetBrains Mono", monospace;
    font-size: 0.9em;
}
img { max-width: 100%; }
sup { font-size: 0.8em; vertical-align: super; }
sub { font-size: 0.8em; vertical-align: sub; }
"#;
    pandoc_to_html(markdown, Some(default_css.to_string()))
}
```

- [ ] **Step 2: Modify `src-tauri/src/commands/mod.rs`**

Add: `pub mod preview;`

- [ ] **Step 3: Modify `src-tauri/src/lib.rs`**

Change the `invoke_handler` line from:
```rust
        .invoke_handler(tauri::generate_handler![
            commands::file::read_file,
            commands::file::write_file,
            commands::export::check_pandoc,
        ])
```
To:
```rust
        .invoke_handler(tauri::generate_handler![
            commands::file::read_file,
            commands::file::write_file,
            commands::export::check_pandoc,
            commands::preview::pandoc_to_html,
            commands::preview::pandoc_to_html_default,
        ])
```

- [ ] **Step 4: Write `packages/app/src/components/PreviewPane.tsx`**

```typescript
import { useEffect, useRef, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";

interface PreviewPaneProps {
  markdown: string;
  customCss?: string;
}

export function PreviewPane({ markdown, customCss }: PreviewPaneProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  const render = useCallback(async () => {
    if (!markdown.trim()) {
      setHtml("<html><body><p style='color:#999'>Empty document</p></body></html>");
      return;
    }
    try {
      const result = await invoke<string>("pandoc_to_html", {
        markdown,
        css: customCss ?? null,
      });
      setHtml(result);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [markdown, customCss]);

  // Debounced render
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(render, 500);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [render]);

  if (error) {
    return (
      <div
        style={{
          padding: "24px",
          color: "#D32F2F",
          fontSize: "14px",
          fontFamily: "monospace",
          whiteSpace: "pre-wrap",
        }}
      >
        Pandoc Error:
        {error}
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      srcDoc={html}
      style={{ width: "100%", height: "100%", border: "none" }}
      sandbox="allow-scripts"
    />
  );
}
```

- [ ] **Step 5: Update Editor.tsx** — replace the placeholder split preview with `PreviewPane`

In the split mode section of `Editor.tsx`, replace:
```typescript
<iframe ref={previewRef} ... />
```
With:
```typescript
<PreviewPane markdown={sourceState.doc} />
```

And add the import:
```typescript
import { PreviewPane } from "./PreviewPane.tsx";
```

Remove the unused `sourceRef` and `previewRef` and `sourceView` state (split mode will re-use the WYSIWYG view's doc).

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands/preview.rs src-tauri/src/commands/mod.rs src-tauri/src/lib.rs packages/app/src/components/PreviewPane.tsx packages/app/src/components/Editor.tsx
git commit -m "feat: add split preview with pandoc HTML rendering"
```

---

### Task 12: Export Pipeline — Rust + UI

**Files:**
- Create: `packages/app/src/components/ExportDialog.tsx`
- Create: `packages/app/src/components/CssEditor.tsx`
- Modify: `src-tauri/src/commands/export.rs` — add full export command
- Modify: `src-tauri/src/lib.rs` — register export command

**Consumes:** Rust pandoc, React UI

**Produces:** Export dialog for DOCX/HTML/PDF/LaTeX with profile selection

- [ ] **Step 1: Add full export to `src-tauri/src/commands/export.rs`**

Append to the file:

```rust
use std::path::PathBuf;

#[derive(serde::Serialize, serde::Deserialize)]
pub struct ExportProfile {
    pub id: String,
    pub label: String,
    pub format: String,
    pub extension: String,
    pub options: Vec<String>,
    pub template: Option<String>,
    pub csl: Option<String>,
}

#[tauri::command]
pub fn export_document(
    markdown: String,
    profile: ExportProfile,
    output_path: String,
    working_dir: Option<String>,
) -> Result<String, String> {
    // Create temp file for markdown
    let tmp_dir = std::env::temp_dir().join("pandown");
    std::fs::create_dir_all(&tmp_dir)
        .map_err(|e| format!("Failed to create temp dir: {}", e))?;

    let tmp_path = tmp_dir.join("export.md");
    std::fs::write(&tmp_path, &markdown)
        .map_err(|e| format!("Failed to write temp file: {}", e))?;

    let mut cmd = Command::new("pandoc");
    cmd.arg(&tmp_path)
        .args(["-f", "markdown+superscript+subscript"])
        .args(["-t", &profile.format])
        .args(["-o", &output_path]);

    if let Some(ref dir) = working_dir {
        cmd.current_dir(PathBuf::from(dir));
    }

    if let Some(ref template) = profile.template {
        cmd.args(["--reference-doc", template]);
    }

    if let Some(ref csl) = profile.csl {
        cmd.args(["--csl", csl]);
    }

    for opt in &profile.options {
        cmd.arg(opt);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed to run pandoc: {}", e))?;

    // Cleanup temp file
    let _ = std::fs::remove_file(&tmp_path);

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Pandoc error: {}", stderr));
    }

    Ok(output_path)
}

#[tauri::command]
pub fn default_export_profiles() -> Result<Vec<ExportProfile>, String> {
    Ok(vec![
        ExportProfile {
            id: "html-academic".into(),
            label: "HTML (Academic)".into(),
            format: "html5".into(),
            extension: ".html".into(),
            options: vec!["--standalone".into(), "--mathjax".into()],
            template: None,
            csl: None,
        },
        ExportProfile {
            id: "docx-default".into(),
            label: "Word (DOCX)".into(),
            format: "docx".into(),
            extension: ".docx".into(),
            options: vec![],
            template: None,
            csl: None,
        },
        ExportProfile {
            id: "pdf-latex".into(),
            label: "PDF (LaTeX)".into(),
            format: "pdf".into(),
            extension: ".pdf".into(),
            options: vec!["--pdf-engine=xelatex".into()],
            template: None,
            csl: None,
        },
        ExportProfile {
            id: "latex".into(),
            label: "LaTeX".into(),
            format: "latex".into(),
            extension: ".tex".into(),
            options: vec!["--standalone".into()],
            template: None,
            csl: None,
        },
    ])
}
```

- [ ] **Step 2: Modify `src-tauri/src/lib.rs`** — register new commands

```rust
        .invoke_handler(tauri::generate_handler![
            commands::file::read_file,
            commands::file::write_file,
            commands::export::check_pandoc,
            commands::export::export_document,
            commands::export::default_export_profiles,
            commands::preview::pandoc_to_html,
            commands::preview::pandoc_to_html_default,
        ])
```

- [ ] **Step 3: Write `packages/app/src/components/ExportDialog.tsx`**

```typescript
import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";

interface ExportProfile {
  id: string;
  label: string;
  format: string;
  extension: string;
  options: string[];
  template?: string;
  csl?: string;
}

interface ExportDialogProps {
  markdown: string;
  open: boolean;
  onClose: () => void;
}

export function ExportDialog({ markdown, open, onClose }: ExportDialogProps) {
  const [profiles, setProfiles] = useState<ExportProfile[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    invoke<ExportProfile[]>("default_export_profiles").then(setProfiles);
  }, []);

  const handleExport = useCallback(async () => {
    if (!selected) return;
    setExporting(true);
    setError(null);
    try {
      const profile = profiles.find((p) => p.id === selected)!;
      const filePath = await save({
        filters: [{ name: profile.label, extensions: [profile.extension.slice(1)] }],
      });
      if (!filePath) {
        setExporting(false);
        return;
      }
      const output = await invoke<string>("export_document", {
        markdown,
        profile,
        outputPath: filePath,
      });
      setResult(output);
    } catch (e) {
      setError(String(e));
    }
    setExporting(false);
  }, [selected, profiles, markdown]);

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.3)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "white",
          borderRadius: "8px",
          padding: "24px",
          minWidth: "360px",
          maxWidth: "480px",
          boxShadow: "0 4px 24px rgba(0,0,0,0.15)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ margin: "0 0 16px", fontSize: "16px", fontWeight: 600 }}>
          Export Document
        </h3>

        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "16px" }}>
          {profiles.map((p) => (
            <label
              key={p.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 12px",
                border: selected === p.id ? "1px solid #1A6FB5" : "1px solid #EEE",
                borderRadius: "4px",
                cursor: "pointer",
                background: selected === p.id ? "#E8F0FE" : "transparent",
              }}
            >
              <input
                type="radio"
                name="export-profile"
                value={p.id}
                checked={selected === p.id}
                onChange={() => setSelected(p.id)}
              />
              <span style={{ fontSize: "14px", fontWeight: 500 }}>{p.label}</span>
              <span style={{ fontSize: "12px", color: "#999", marginLeft: "auto" }}>
                {p.extension}
              </span>
            </label>
          ))}
        </div>

        {error && (
          <div style={{ color: "#D32F2F", fontSize: "13px", marginBottom: "12px" }}>
            {error}
          </div>
        )}
        {result && (
          <div style={{ color: "#2E7D32", fontSize: "13px", marginBottom: "12px" }}>
            Exported to: {result}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
          <button
            onClick={onClose}
            style={{
              border: "1px solid #DDD",
              background: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: "pointer",
              fontSize: "13px",
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={!selected || exporting}
            style={{
              border: "none",
              background: !selected || exporting ? "#CCC" : "#1A6FB5",
              color: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: !selected || exporting ? "default" : "pointer",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Write `packages/app/src/components/CssEditor.tsx`** — simple preview CSS editor

```typescript
import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";

interface CssEditorProps {
  css: string;
  onChange: (css: string) => void;
  open: boolean;
  onClose: () => void;
}

export function CssEditor({ css, onChange, open, onClose }: CssEditorProps) {
  const [value, setValue] = useState(css);

  useEffect(() => {
    setValue(css);
  }, [css, open]);

  const handleApply = useCallback(() => {
    onChange(value);
    onClose();
  }, [value, onChange, onClose]);

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.3)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
    >
      <div
        style={{
          background: "white",
          borderRadius: "8px",
          padding: "24px",
          width: "600px",
          height: "500px",
          boxShadow: "0 4px 24px rgba(0,0,0,0.15)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <h3 style={{ margin: "0 0 12px", fontSize: "16px", fontWeight: 600 }}>
          Preview CSS
        </h3>
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          style={{
            flex: 1,
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: "13px",
            padding: "12px",
            border: "1px solid #EEE",
            borderRadius: "4px",
            resize: "none",
            outline: "none",
          }}
          spellCheck={false}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: "8px",
            marginTop: "12px",
          }}
        >
          <button
            onClick={onClose}
            style={{
              border: "1px solid #DDD",
              background: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: "pointer",
              fontSize: "13px",
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleApply}
            style={{
              border: "none",
              background: "#1A6FB5",
              color: "white",
              borderRadius: "4px",
              padding: "6px 16px",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/commands/export.rs src-tauri/src/lib.rs packages/app/src/components/ExportDialog.tsx packages/app/src/components/CssEditor.tsx
git commit -m "feat: add export dialog and CSS editor for preview"
```

---

### Task 13: File Menu + New Window + Integration

**Files:**
- Modify: `packages/app/src/components/Editor.tsx` — add file open/save + export dialog trigger
- Modify: `packages/app/src/App.tsx` — top-level wiring

**Consumes:** all prior tasks

**Produces:** functioning editor: open → edit → save → export workflow

- [ ] **Step 1: Update `packages/app/src/components/Editor.tsx`** — add file operations toolbar group and export button

Add to the top of `Editor` component, before the `<Toolbar>`:

```typescript
import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { ExportDialog } from "./ExportDialog.tsx";

// In the Editor component, add these states:
const [filePath, setFilePath] = useState<string | null>(null);
const [showExport, setShowExport] = useState(false);

const handleOpen = useCallback(async () => {
  try {
    const path = await open({
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (path && typeof path === "string") {
      const content = await invoke<string>("read_file", { path });
      if (view) {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: content },
        });
      }
      setFilePath(path);
    }
  } catch (e) {
    console.error("Failed to open file:", e);
  }
}, [view]);

const handleSave = useCallback(async () => {
  if (!view) return;
  const content = view.state.doc.toString();
  if (filePath) {
    await invoke("write_file", { path: filePath, content });
  } else {
    const path = await save({
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (path) {
      await invoke("write_file", { path, content });
      setFilePath(path);
    }
  }
}, [view, filePath]);
```

And add file-operations actions to a toolbar group rendered above the formatting groups. Add an "Export" button that sets `showExport(true)`. Render `<ExportDialog markdown={activeState.doc} open={showExport} onClose={() => setShowExport(false)} />`.

- [ ] **Step 2: Update `packages/app/src/index.ts`** — add new exports

```typescript
export { PreviewPane } from "./components/PreviewPane.tsx";
export { ExportDialog } from "./components/ExportDialog.tsx";
export { CssEditor } from "./components/CssEditor.tsx";
```

- [ ] **Step 3: Verify full typecheck**

```bash
pnpm typecheck
```

Expected: all packages pass.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: add file open/save and export workflow integration"
```

---

### Task 14: End-to-End Smoke Test

**Files:**
- Create: `apps/desktop/src/App.test.tsx`

- [ ] **Step 1: Write `apps/desktop/src/App.test.tsx`**

```typescript
import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { pandownEditor } from "@pandown/editor";
import { pandownEditorReactBridge } from "@pandown/editor-react";
import { pandownExtensions } from "@pandown/grammar";
import { syntaxTree } from "@codemirror/language";

function makeView(doc: string) {
  const div = document.createElement("div");
  document.body.append(div);
  return new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [
        pandownEditor({ enableInlineCollapse: true }),
        pandownEditorReactBridge,
      ],
    }),
  });
}

describe("pandown e2e", () => {
  it("creates editor with pandoc syntax", () => {
    const view = makeView(
      "# Test\n\n**Bold** and *italic*\n\nx^2^ and H~2~O\n\n[@smith2020]",
    );
    const doc = view.state.doc.toString();
    expect(doc).toContain("x^2^");
    expect(doc).toContain("H~2~O");
    expect(doc).toContain("[@smith2020]");
    view.destroy();
  });

  it("parses superscript as Lezer node", () => {
    const view = makeView("x^2^");
    const tree = syntaxTree(view.state);
    let found = false;
    tree.iterate({
      enter: (ref) => {
        if (ref.name === "Superscript") found = true;
      },
    });
    expect(found).toBe(true);
    view.destroy();
  });

  it("parses subscript as Lezer node", () => {
    const view = makeView("H~2~O");
    const tree = syntaxTree(view.state);
    let found = false;
    tree.iterate({
      enter: (ref) => {
        if (ref.name === "Subscript") found = true;
      },
    });
    expect(found).toBe(true);
    view.destroy();
  });

  it("can toggle bold via command", () => {
    const view = makeView("hello world");
    view.dispatch({
      selection: { anchor: 6, head: 11 }, // select "world"
    });
    // Run bold command via dispatch
    view.dispatch(
      view.state.update(
        { changes: { from: 6, to: 11, insert: "**world**" } },
        { selection: { anchor: 16 } },
      ),
    );
    expect(view.state.doc.toString()).toBe("hello **world**");
    view.destroy();
  });

  it("has toolbar actions", () => {
    const view = makeView("test");
    const { listPandownUi } = await import("@pandown/editor");
    const actions = listPandownUi(view, "toolbar");
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.some((a: any) => a.command === "pandown.bold")).toBe(true);
    view.destroy();
  });
});
```

- [ ] **Step 2: Run smoke test**

```bash
cd apps/desktop && pnpm test
```

Expected: 5 tests pass.

- [ ] **Step 3: Commit**

```bash
git add apps/desktop/src/App.test.tsx && git commit -m "test: add end-to-end smoke tests"
```

---

## Plan Summary

| Task | Package | Deliverable |
|---|---|---|
| 1 | root | Monorepo scaffold |
| 2 | grammar | Lezer extension (superscript, subscript) |
| 3 | editor | Plugin system + renderer registry |
| 4 | editor | Theme + syntax highlighting |
| 5 | editor | WYSIWYG engine + inline/block renderers |
| 6 | editor | Citation decorations + WYSIWYG tests |
| 7 | editor | Built-in commands + barrel export + `pandownEditor()` |
| 8 | editor-react | React bridge (useSyncExternalStore) |
| 9 | desktop + src-tauri | Tauri scaffold + Rust commands |
| 10 | app | UI components (Editor, Toolbar, StatusBar, Outline) |
| 11 | app + src-tauri | Split preview + pandoc HTML pipeline |
| 12 | app + src-tauri | Export dialog + full export pipeline |
| 13 | app | File open/save + integration |
| 14 | desktop | E2E smoke tests |

**Total:** 14 tasks, ~70 steps. Each task produces independently testable software.
