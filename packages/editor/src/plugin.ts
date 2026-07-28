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
  state: { facet: <I, O>(f: Facet<I, O>) => O },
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
