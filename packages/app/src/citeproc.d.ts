declare module "citeproc" {
  type BibliographyOptions = {
    maxoffset: number;
    entryspacing: number;
    linespacing: number;
    hangingindent: boolean;
    "second-field-align": "flush" | "margin" | false;
    bibstart: string;
    bibend: string;
  };

  type CSLKernelSys = {
    retrieveLocale: (lang: string) => string | false;
    retrieveItem: (id: string) => unknown;
  };

  type CiteItem = {
    id: string;
    locator?: string;
    label?: string;
    "suppress-author"?: boolean;
    "author-only"?: boolean;
    prefix?: string;
    suffix?: string;
  };

  export class Engine {
    constructor(sys: CSLKernelSys, style: string, lang: string, forceLang?: boolean);
    opt: { development_extensions: { wrap_url_and_doi: boolean } };
    updateItems(ids: string[]): void;
    updateUncitedItems(ids: string[]): void;
    makeCitationCluster(citations: CiteItem[]): string;
    makeBibliography(filter?: unknown): [BibliographyOptions, string[]];
    previewCitationCluster(citations: CiteItem[], ...rest: unknown[]): string;
  }
}
