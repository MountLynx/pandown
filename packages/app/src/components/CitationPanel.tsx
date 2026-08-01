import { useMemo, useState } from "react";
import { BookOpen, FileText, RefreshCw, Search } from "lucide-react";
import { extractCitekeys } from "@pandown/editor";
import type { CitationEntry } from "../lib/citation-types.ts";

export type CitationDatabaseOption = { path: string; name: string };

export type CitationPanelProps = {
  entries: CitationEntry[];
  databases: CitationDatabaseOption[];
  activeDatabase: string;
  documentContent?: string;
  loading?: boolean;
  onInsert: (citekey: string, locator: string) => void;
  onRefresh?: () => void;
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

/**
 * Sanitize a CSL title for innerHTML rendering.
 * The BibLaTeX converter escapes titles and only emits a small whitelist
 * (<b>, <i>, <sub>, <sup>, <span class="nocase">/smallcaps), but JSON/YAML
 * and plain-BibTeX paths store titles verbatim. Strip everything outside the
 * whitelist and drop all attributes except `class` on <span>.
 */
function sanitizeTitle(title: string): string {
  const template = document.createElement("template");
  template.innerHTML = title;
  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (child.tagName === "B" || child.tagName === "I" || child.tagName === "SUB" || child.tagName === "SUP") {
        child.removeAttribute("class");
        walk(child);
      } else if (child.tagName === "SPAN") {
        const cls = child.getAttribute("class");
        for (const attr of Array.from(child.attributes)) {
          child.removeAttribute(attr.name);
        }
        if (cls) child.setAttribute("class", cls);
        walk(child);
      } else {
        // Replace disallowed elements with their escaped text content.
        const text = document.createTextNode(child.textContent ?? "");
        child.replaceWith(text);
      }
    }
  };
  walk(template.content as unknown as Element);
  return template.innerHTML;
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
  loading = false,
  onInsert,
  onRefresh,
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
            aria-pressed={mode === "library"}
            onClick={() => setMode("library")}
          >
            <BookOpen size={13} />
            文献库
          </button>
          <button
            type="button"
            className={`pandown-citation-mode-btn ${mode === "reference" ? "active" : ""}`}
            aria-pressed={mode === "reference"}
            onClick={() => setMode("reference")}
          >
            <FileText size={13} />
            引用
          </button>
        </div>
        <button
          type="button"
          className={`pandown-citation-refresh ${loading ? "loading" : ""}`}
          title="重新加载文献库"
          aria-label="重新加载文献库"
          aria-busy={loading}
          disabled={loading}
          onClick={onRefresh}
        >
          <RefreshCw size={14} />
        </button>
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
                dangerouslySetInnerHTML={{ __html: sanitizeTitle(entry.title) }}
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
