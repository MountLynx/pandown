import { type PandownUiAction } from "@pandown/editor";

interface ToolbarProps {
  actions: readonly PandownUiAction[];
  children?: React.ReactNode;
}

const GROUP_LABELS: Record<string, string> = {
  formatting: "Formatting",
  headings: "Headings",
};

export function Toolbar({ actions, children }: ToolbarProps) {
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
      {children && (
        <div style={{ display: "flex", gap: "2px", alignItems: "center" }}>
          {children}
        </div>
      )}
      {children && [...groups.keys()].length > 0 && (
        <div
          style={{
            width: "1px",
            height: "20px",
            background: "var(--pandown-border)",
            margin: "0 6px",
          }}
        />
      )}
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
