import { Engine } from "citeproc";
import type { CitationRequest } from "@pandown/editor";
import { loadCitationDatabase } from "./citation-database.ts";
import type {
  CitationDatabaseRecord,
  CitationEntry,
  CSLItem,
} from "./citation-types.ts";

/** In-memory cache for dependent CSL parent styles. */
const memCache = new Map<string, string>();
const DISK_CACHE_KEY = "pandown.csl-parent-cache";

function readDiskCache(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DISK_CACHE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function writeDiskCache(name: string, content: string) {
  try {
    const cache = readDiskCache();
    cache[name] = content;
    localStorage.setItem(DISK_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* non-critical: cache is best-effort */
  }
}

/** Extract the parent style name from a dependent CSL stub, or null. */
export function extractDependentParentName(xml: string): string | null {
  const match = xml.match(
    /rel="independent-parent"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*rel="independent-parent"/,
  );
  if (!match) return null;
  const parentUrl = match[1] || match[2];
  const nameMatch = parentUrl.match(/\/([^/]+?)(?:\.csl)?$/);
  return nameMatch ? nameMatch[1] : null;
}

/**
 * Resolve a dependent CSL style by fetching its independent parent.
 * Zotero-downloaded CSLs may only reference the parent (rel="independent-parent"),
 * so we resolve memory → localStorage cache → GitHub raw.
 */
export async function resolveDependentStyle(xml: string): Promise<string> {
  const styleName = extractDependentParentName(xml);
  if (!styleName) return xml;

  if (memCache.has(styleName)) return memCache.get(styleName)!;

  const cached = readDiskCache()[styleName];
  if (cached && cached.includes("<style") && cached.includes("</style>")) {
    memCache.set(styleName, cached);
    return cached;
  }

  const rawUrl = `https://raw.githubusercontent.com/citation-style-language/styles/master/${styleName}.csl`;
  try {
    const res = await fetch(rawUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "pandown" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const content = await res.text();
    if (content.includes("<style") && content.includes("</style>")) {
      memCache.set(styleName, content);
      writeDiskCache(styleName, content);
      return content;
    }
  } catch (error) {
    console.warn("[citation] failed to fetch parent style:", styleName, String(error));
  }
  return xml;
}

export class CitationEngine {
  private items: Record<string, CSLItem> = {};
  private databases = new Map<string, CitationDatabaseRecord>();
  private engine: Engine | null = null;
  private styleXml: string;

  constructor(
    styleXml: string,
    private readonly localeXml: string,
    private readonly lang = "en-US",
  ) {
    this.styleXml = styleXml;
  }

  /** Resolve dependent styles, then build the citeproc engine. */
  async init(): Promise<void> {
    this.styleXml = await resolveDependentStyle(this.styleXml);
    this.rebuild();
  }

  private rebuild() {
    const sys = {
      retrieveLocale: () => this.localeXml,
      retrieveItem: (id: string) => this.items[id],
    };
    try {
      this.engine = new Engine(sys, this.styleXml, this.lang, true);
      this.engine.opt.development_extensions.wrap_url_and_doi = true;
      this.engine.updateItems(Object.keys(this.items));
    } catch (error) {
      this.engine = null;
      console.warn("[citation] engine rebuild failed", String(error));
    }
  }

  async loadDatabase(filePath: string, content: string): Promise<void> {
    try {
      const record = await loadCitationDatabase(filePath, content);
      // Remove stale keys if this path was loaded before (the file may have been edited).
      const previous = this.databases.get(filePath);
      if (previous) {
        for (const key of Object.keys(previous.cslData)) {
          delete this.items[key];
        }
      }
      this.databases.set(filePath, record);
      for (const [key, item] of Object.entries(record.cslData)) {
        this.items[key] = item;
      }
      this.rebuild();
    } catch (error) {
      console.warn("[citation] database load failed", { filePath, error: String(error) });
    }
  }

  unloadDatabase(filePath: string) {
    const record = this.databases.get(filePath);
    if (!record) return;
    for (const key of Object.keys(record.cslData)) {
      delete this.items[key];
    }
    this.databases.delete(filePath);
    this.rebuild();
  }

  get isReady(): boolean {
    return this.engine !== null;
  }

  /**
   * Format a citation cluster for preview (supports locators).
   * Bare in-text citations (`@key`) render as `Author (year)` — citeproc-js
   * has no single call for that, so the author and year parts are rendered
   * separately (author-only / suppress-author) and joined.
   */
  renderCitation = (requests: CitationRequest[]): string | null => {
    if (!this.engine) return null;
    try {
      const toCiteItem = (
        request: CitationRequest,
        flags: { "author-only"?: boolean; "suppress-author"?: boolean },
      ) => ({
        id: request.id,
        ...(request.locator ? { locator: request.locator } : {}),
        ...flags,
      });

      if (requests.some((request) => request.inText)) {
        const parts: string[] = [];
        const authorItems = requests
          .filter((request) => !request.suppressAuthor)
          .map((request) => toCiteItem(request, { "author-only": true }));
        if (authorItems.length > 0) {
          const author = this.engine.makeCitationCluster(authorItems);
          if (author) parts.push(author);
        }
        const year = this.engine.makeCitationCluster(
          requests.map((request) =>
            toCiteItem(request, { "suppress-author": true }),
          ),
        );
        if (year) parts.push(year);
        return parts.join(" ") || null;
      }

      return this.engine.makeCitationCluster(
        requests.map((request) =>
          toCiteItem(
            request,
            request.suppressAuthor ? { "suppress-author": true } : {},
          ),
        ),
      );
    } catch {
      return null;
    }
  };

  /** Full bibliography entry text for hover, stripped of HTML. */
  getCitationDetail = (citekeys: string[]): string | undefined => {
    if (!this.engine) return undefined;
    try {
      this.engine.updateItems(citekeys);
      const [, entries] = this.engine.makeBibliography();
      return entries
        .map((entry) => entry.replace(/<[^>]+>/g, "").trim())
        .join("\n");
    } catch {
      return undefined;
    } finally {
      this.engine?.updateItems(Object.keys(this.items));
    }
  };

  getEntries(): CitationEntry[] {
    const entries: CitationEntry[] = [];
    for (const [dbPath, record] of this.databases) {
      for (const [key, item] of Object.entries(record.cslData)) {
        entries.push({
          key,
          title: String(item.title ?? ""),
          authors: formatAuthors(item),
          year: extractYear(item.issued ?? item.year),
          type: String(item.type ?? ""),
          journal: extractJournal(item),
          databasePath: dbPath,
        });
      }
    }
    return entries.sort((a, b) => a.key.localeCompare(b.key));
  }

  dispose() {
    this.engine = null;
    this.items = {};
    this.databases.clear();
  }
}

function formatAuthors(item: CSLItem): string {
  const author = item.author;
  if (!Array.isArray(author)) return "";
  return author
    .map((a: Record<string, unknown>) =>
      [a.family, a.given].filter(Boolean).join(", "),
    )
    .join("; ");
}

function extractJournal(item: CSLItem): string {
  return String(
    item["container-title"] ?? item.journalName ?? item.publicationTitle ?? "",
  ).trim();
}

/** Extract a year string from a CSL date value (object or literal). */
function extractYear(dateValue: unknown): string {
  if (!dateValue) return "";
  if (typeof dateValue === "string") return dateValue;
  if (typeof dateValue === "number") return String(dateValue);
  if (typeof dateValue === "object") {
    const obj = dateValue as Record<string, unknown>;
    const dateParts = obj["date-parts"];
    if (Array.isArray(dateParts) && dateParts.length > 0) {
      const first = dateParts[0];
      if (Array.isArray(first) && first.length > 0) return String(first[0]);
    }
    if (typeof obj.literal === "string") return obj.literal;
  }
  return "";
}
