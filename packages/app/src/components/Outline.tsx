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
