import { useMemo, useState } from "react";
import { Search, Sigma, Braces } from "lucide-react";
import {
  LATEX_GROUPS,
  UNICODE_GROUPS,
  resolveSymbol,
  type ResolvedSymbol,
} from "../lib/symbols.ts";
import { useSymbolMru } from "../lib/use-symbol-mru.ts";

type Category = "unicode" | "latex";

const CATEGORIES: { key: Category; label: string }[] = [
  { key: "unicode", label: "Unicode 符号" },
  { key: "latex", label: "LaTeX 公式" },
];

// Both catalog item shapes share this view; resolveSymbol re-derives the
// full entry (title, display content) from the insert string.
interface RawGroup {
  label: string;
  items: { name: string; char?: string; latex?: string; insert?: string }[];
}

function sourceOf(item: RawGroup["items"][number]): string {
  return item.insert ?? item.char ?? item.latex ?? "";
}

function filterGroups(groups: RawGroup[], query: string): RawGroup[] {
  if (!query) return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          sourceOf(item).toLowerCase().includes(query),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

function resolveGroup(group: RawGroup): ResolvedSymbol[] {
  return group.items
    .map((item) => resolveSymbol(sourceOf(item)))
    .filter((r): r is ResolvedSymbol => r !== null);
}

function SymbolCell({
  symbol,
  onPick,
}: {
  symbol: ResolvedSymbol;
  onPick: (symbol: ResolvedSymbol) => void;
}) {
  return (
    <button
      type="button"
      className="pandown-symbols-cell"
      title={symbol.title}
      onClick={() => onPick(symbol)}
    >
      {symbol.char !== undefined ? (
        <span className="pandown-symbols-char">{symbol.char}</span>
      ) : (
        <span
          className="pandown-symbols-katex"
          dangerouslySetInnerHTML={{ __html: symbol.html ?? "" }}
        />
      )}
    </button>
  );
}

export function SymbolsPanel({ onInsert }: { onInsert: (text: string) => void }) {
  const [category, setCategory] = useState<Category>("unicode");
  const [query, setQuery] = useState("");
  const { mru, recordInsert } = useSymbolMru();

  const normalized = query.trim().toLowerCase();
  const groups: RawGroup[] =
    category === "unicode"
      ? UNICODE_GROUPS
      : LATEX_GROUPS;

  const visible = useMemo(
    () => filterGroups(groups, normalized),
    [groups, normalized],
  );

  const mruSymbols = useMemo(
    () => mru.map(resolveSymbol).filter((r): r is ResolvedSymbol => r !== null),
    [mru],
  );
  // MRU 行在搜索时隐藏，避免与过滤结果互相干扰。
  const showMru = mruSymbols.length > 0 && normalized === "";

  const handlePick = (symbol: ResolvedSymbol) => {
    onInsert(symbol.insert);
    recordInsert(symbol.insert);
  };

  return (
    <aside className="pandown-symbols-panel" role="complementary" aria-label="符号">
      <header className="pandown-symbols-header">
        <div className="pandown-symbols-mode-group">
          {CATEGORIES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`pandown-symbols-mode-btn ${category === key ? "active" : ""}`}
              aria-pressed={category === key}
              onClick={() => setCategory(key)}
            >
              {key === "unicode" ? <Sigma size={13} /> : <Braces size={13} />}
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="pandown-symbols-controls">
        <div className="pandown-symbols-search">
          <Search size={13} />
          <input
            placeholder="搜索符号…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      {showMru ? (
        <div className="pandown-symbols-mru" data-testid="symbols-mru">
          <span className="pandown-symbols-mru-label">常用</span>
          <div className="pandown-symbols-grid">
            {mruSymbols.map((symbol) => (
              <SymbolCell key={symbol.insert} symbol={symbol} onPick={handlePick} />
            ))}
          </div>
        </div>
      ) : null}

      <div className="pandown-symbols-list">
        {visible.map((group) => (
          <section key={group.label} className="pandown-symbols-group">
            <div className="pandown-symbols-group-label">{group.label}</div>
            <div className="pandown-symbols-grid">
              {resolveGroup(group).map((symbol) => (
                <SymbolCell key={symbol.insert} symbol={symbol} onPick={handlePick} />
              ))}
            </div>
          </section>
        ))}
        {visible.length === 0 ? (
          <div className="pandown-symbols-empty">无匹配符号</div>
        ) : null}
      </div>
    </aside>
  );
}
