export type CSLItem = {
  id: string;
  type: string;
  [key: string]: unknown;
};

export type CitationDatabaseRecord = {
  path: string;
  type: "csl" | "bibtex" | "biblatex";
  cslData: Record<string, CSLItem>;
};

export type CitationEntry = {
  key: string;
  title: string;
  authors: string;
  year: string;
  type: string;
  journal?: string;
  databasePath: string;
};
