import { useMemo, useState } from "react";
import { BookOpen, FileText, Search } from "lucide-react";
import { extractCitekeys } from "@pandown/editor";
import type { CitationEntry } from "../lib/citation-types.ts";

export type CitationDatabaseOption = { path: string; name: string };

export type CitationPanelProps = {
  entries: CitationEntry[];
  databases: CitationDatabaseOption[];
  activeDatabase: string;
  documentContent?: string;
  onInsert: (citekey: string, locator: string) => void;
  onSelectDatabase?: (path: string) => void;
};

function normalizeText(value: string) {
  return value.toLowerCase().replace(/\s+/gu, "");
}

function filterEntries(entries: CitationEntry[], query: string): CitationEntry[] {
  const normalized = normalizeText(query);
  if (!normalized) return entries;
  return entries.filter((entry) =>
    [entry.key, entry.title, entry.authors, entry.year].some((field) =>
      normalizeText(field).includes(normalized),
    ),
  );
}

/** Format the primary identifying line for a citation entry. */
function formatPrimaryLine(entry: CitationEntry): string {
  const parts: string[] = [];

  if (entry.authors) {
    const authors = entry.authors.split(";").map((a) => a.trim());
    const firstSurname = authors[0].split(",")[0].trim();
    if (authors.length === 1) {
      parts.push(firstSurname);
    } else if (authors.length === 2) {
      const secondSurname = authors[1].split(",")[0].trim();
      parts.push(`${firstSurname} and ${secondSurname}`);
    } else {
      parts.push(`${firstSurname} et al.`);
    }
  }

  if (entry.year) {
    parts.push(`(${entry.year})`);
  }

  if (entry.journal) {
    parts.push(entry.journal.replace(/<[^>]+>/g, "").trim());
  }

  return parts.join(" · ");
}

const LOCATOR_OPTIONS = [
  { label: "—", value: "" },
  { label: "p.", value: "p." },
  { label: "pp.", value: "pp." },
  { label: "ch.", value: "ch." },
  { label: "sec.", value: "sec." },
  { label: "fig.", value: "fig." },
  { label: "eq.", value: "eq." },
  { label: "table", value: "table" },
  { label: "vol.", value: "vol." },
  { label: "note", value: "note" },
];

export function CitationPanel({
  entries,
  databases,
  activeDatabase,
  documentContent = "",
  onInsert,
  onSelectDatabase,
}: CitationPanelProps) {
  const [query, setQuery] = useState("");
  const [locatorType, setLocatorType] = useState("");
  const [locatorValue, setLocatorValue] = useState("");
  const [mode, setMode] = useState<"library" | "reference">("library");

  const documentCitekeys = useMemo(() => {
    if (!documentContent) return new Set<string>();
    return new Set(extractCitekeys(documentContent));
  }, [documentContent]);

  const visibleEntries = useMemo(() => {
    if (mode === "reference") {
      return entries.filter((entry) => documentCitekeys.has(entry.key));
    }
    return entries;
  }, [entries, mode, documentCitekeys]);

  const filtered = useMemo(
    () => filterEntries(visibleEntries, query),
    [visibleEntries, query],
  );

  const composeLocator = () => {
    const value = locatorValue.trim();
    if (!value) return "";
    const type = locatorType.trim();
    return type ? `${type} ${value}` : value;
  };

  return (
    <aside className="pandown-citation-panel" role="complementary" aria-label="引文">
      <header className="pandown-citation-header">
        <div className="pandown-citation-mode-group">
          <button
            type="button"
            className={`pandown-citation-mode-btn ${mode === "library" ? "active" : ""}`}
            onClick={() => setMode("library")}
          >
            <BookOpen size={13} />
            文献库
          </button>
          <button
            type="button"
            className={`pandown-citation-mode-btn ${mode === "reference" ? "active" : ""}`}
            onClick={() => setMode("reference")}
          >
            <FileText size={13} />
            引用
          </button>
        </div>
      </header>

      <div className="pandown-citation-controls">
        <div className="pandown-citation-search">
          <Search size={13} />
          <input
            placeholder="搜索引文…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {databases.length > 1 ? (
          <select
            className="pandown-citation-database-select"
            value={activeDatabase}
            onChange={(event) => onSelectDatabase?.(event.target.value)}
          >
            {databases.map((database) => (
              <option key={database.path} value={database.path}>
                {database.name}
              </option>
            ))}
          </select>
        ) : null}
        <div className="pandown-citation-locator">
          <select
            aria-label="定位类型"
            value={locatorType}
            onChange={(event) => setLocatorType(event.target.value)}
          >
            {LOCATOR_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            placeholder="定位值"
            value={locatorValue}
            onChange={(event) => setLocatorValue(event.target.value)}
          />
        </div>
      </div>

      <ol className="pandown-citation-list">
        {filtered.map((entry) => (
          <li key={`${entry.databasePath}:${entry.key}`}>
            <button
              type="button"
              className="pandown-citation-item"
              onClick={() => onInsert(entry.key, composeLocator())}
            >
              <span className="pandown-citation-primary">
                {formatPrimaryLine(entry)}
              </span>
              <span
                className="pandown-citation-title"
                dangerouslySetInnerHTML={{ __html: entry.title }}
              />
            </button>
          </li>
        ))}
        {filtered.length === 0 ? (
          <li className="pandown-citation-empty">无匹配引文</li>
        ) : null}
      </ol>
    </aside>
  );
}
