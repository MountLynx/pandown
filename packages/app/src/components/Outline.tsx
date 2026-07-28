interface OutlineItem {
  level: number;
  text: string;
  from: number;
}

interface OutlineProps {
  headings: readonly OutlineItem[];
  onJumpTo: (pos: number) => void;
}

export function Outline({ headings, onJumpTo }: OutlineProps) {
  return (
    <div className="pandown-outline-panel">
      <div className="pandown-outline-header">
        <span>大纲</span>
        <span style={{ fontSize: "11px", fontWeight: 400, opacity: 0.6 }}>
          {headings.length}
        </span>
      </div>
      <div className="pandown-outline-list">
        {headings.length === 0 ? (
          <div className="pandown-outline-empty">尚无标题</div>
        ) : (
          headings.map((h, i) => (
            <button
              key={i}
              className={`pandown-outline-item h${Math.min(h.level, 6)}`}
              onClick={() => onJumpTo(h.from)}
            >
              {h.text}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
