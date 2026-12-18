export interface LiteratureEntry {
    id: string;
    title: string;
    authors: string[];
    year: number | null;
    journal: string;
    journalFull: string;
    volume: string;
    issue: string;
    pages: string;
    doi: string | null;
    pmid: string | null;
    institution: string;
    issn: string;
    abstract: string;
    keywords: string[];
    pubtype: string[];
    url: string;
    fund: string;
    /**
     * Star rank, 0–5. Optional: entries that were never ranked carry no
     * `rank` property at all (both states display and sort as 0 stars).
     */
    rank?: number;
}

/** Highest value of {@link LiteratureEntry.rank} (stars shown in the list). */
export const MAX_LITERATURE_RANK = 5;

export type NewLiteratureInput = Omit<LiteratureEntry, 'id'>;

export type LiteratureFrontmatter = LiteratureEntry;

/**
 * Search scope for the toolbar search box — which content a query targets.
 * - 'all'      → all fields of the entry md file (title/authors/abstract/...)
 * - 'abstract' / 'title' / 'journal' / 'authors' → that specific field only
 * - 'notes'    → reading notes only (notes/{id}@notes-{n}.md; an entry matches when any one of its notes matches)
 * - 'fulltext' → OCR full text only (notes/{id}@ocr.md)
 */
export type SearchScope = 'all' | 'abstract' | 'title' | 'journal' | 'authors' | 'notes' | 'fulltext';

export interface BibtexRawEntry {
    type: string;
    key: string;
    title: string;
    author: string[];
    year: string;
    journal?: string;
    journaltitle?: string;
    volume?: string;
    number?: string;
    pages?: string;
    doi?: string;
    pmid?: string;
    institution?: string;
    issn?: string;
    abstract?: string;
    keywords?: string[];
    url?: string;
}

/** Special group id: entries imported or modified since this Obsidian session started. */
export const NEW_MODIFIED_GROUP_ID = '__new_modified__';

export interface LiteratureGroup {
    id: string;
    name: string;
    keywords: string[];
    color: string;
    parentId?: string;
}

export interface LiteratureTag {
    id: string;
    name: string;
    color: string;
}

export interface LiteratureTemplate {
    id: string;
    name: string;
    content: string;
    isDefault: boolean;
}

export interface PluginSettings {
    listFontSize: number;
    detailFontSize: number;
    defaultTemplate: string;
    templates: LiteratureTemplate[];
    pubmedApiKey: string;
    rgPath: string;

    // Ollama AI analysis
    ollamaEndpoint: string;
    ollamaModel: string;
    ollamaAvailableModels: string[];

    // OCR model for PDF text extraction
    ocrModel: string;
}

export interface LayoutSettings {
    sidebarWidth: number;
    tableHeight: number;
    miscPanelWidth: number;
    showRightPanel: boolean;
    columnWidths: Record<string, number>;
}

export interface CitationSettings {
    // In-text citation templates (per-author-count)
    citeOneAuthor: string;
    citeTwoAuthors: string;
    citeManyAuthors: string;

    // Author name formatting
    authorFormat: 'apa' | 'last-only' | 'full-first';
    etAlToken: string;
    bracketLeft: string;
    bracketRight: string;

    // Bibliography
    biblioTemplate: string;
    biblioPreset: 'custom' | 'apa' | 'mla' | 'gb7714' | 'vancouver';
    biblioSort: 'order' | 'author' | 'year-asc' | 'year-desc';
    biblioNumbering: 'none' | 'vancouver' | 'numeric' | 'citekey';
    biblioAuthorSeparator: string;
    biblioLastAuthorConnector: string;
    biblioMaxAuthors: number;
}

export interface LiteratureSettings extends PluginSettings, LayoutSettings, CitationSettings {}

export const DEFAULT_PLUGIN_SETTINGS: PluginSettings = {
    listFontSize: 14,
    detailFontSize: 14,
    defaultTemplate: '',
    templates: [],
    pubmedApiKey: '',
    rgPath: '',
    ollamaEndpoint: 'http://localhost:11434',
    ollamaModel: '',
    ollamaAvailableModels: [],
    ocrModel: '',
};

export const DEFAULT_LAYOUT_SETTINGS: LayoutSettings = {
    sidebarWidth: 220,
    tableHeight: 40,
    miscPanelWidth: 200,
    showRightPanel: true,
    columnWidths: {},
};

export const DEFAULT_CITATION_SETTINGS: CitationSettings = {
    citeOneAuthor: '({author}, {year})',
    citeTwoAuthors: '({author1} & {author2}, {year})',
    citeManyAuthors: '({author1} et al., {year})',
    authorFormat: 'apa',
    etAlToken: 'et al.',
    bracketLeft: '(',
    bracketRight: ')',
    biblioTemplate: `{author} ({year}). {title}. {journal}, {volume}({issue}), {pages}.`,
    biblioPreset: 'apa',
    biblioSort: 'order',
    biblioNumbering: 'none',
    biblioAuthorSeparator: ', ',
    biblioLastAuthorConnector: ', & ',
    biblioMaxAuthors: 6,
};

export interface PdfFile {
    name: string;
    path: string;
    hasOcrText?: boolean;
    /** True when this file's legacy pattern is shared by multiple entries (ambiguity hint). */
    ambiguous?: boolean;
}

export interface DataFolderFile {
    name: string;
    isDirectory: boolean;
}

/**
 * How a new OCR extraction is merged into an existing `{id}@ocr.md`.
 * - 'overwrite' → replace the whole file (the pre-1.0.7 behaviour)
 * - 'append'    → keep the existing text and add the new extraction below it
 */
export type OcrSaveMode = 'overwrite' | 'append';

export interface SaveOcrTextOptions {
    /** Defaults to 'overwrite'. */
    mode?: OcrSaveMode;
    /**
     * Marker inserted between the old and the new text when appending.
     * Built by the caller (the view layer owns the page range); storage only
     * concatenates. Ignored when the file is missing/blank or mode is not 'append'.
     */
    separator?: string;
}

export interface LangStrings {
    [key: string]: string;
}
