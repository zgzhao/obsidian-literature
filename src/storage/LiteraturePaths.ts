/**
 * Centralized, immutable vault-relative path definitions.
 *
 * Single source of truth for the plugin's directory structure and file paths.
 * All paths are relative to the vault root (no leading slash), as required
 * by Obsidian's vault.adapter API.
 *
 * Usage:
 *   const paths = new LiteraturePaths();
 *   await app.vault.adapter.write(paths.entryFile(id), content);
 */
export class LiteraturePaths {
  /** Vault-root-relative root of all literature storage. */
  readonly root = 'literatures';
  readonly entries = 'literatures/entries';
  readonly notes = 'literatures/notes';
  readonly papers = 'literatures/pdfs';
  readonly data = 'literatures/data';
  readonly config = 'literatures/config';
  readonly canvas = 'literatures/canvas';

  /** Full path to an entry markdown file: literatures/entries/{year}/{id}.md (or literatures/entries/_unknown/{id}.md when year is null) */
  entryFile(year: string | number | null | undefined, id: string): string {
    const yearDir = year ? String(year) : '_unknown';
    return `${this.entries}/${yearDir}/${id}.md`;
  }

  /** Directory for a specific year under entries/: literatures/entries/{year} */
  entryYearDir(year: string | number | null | undefined): string {
    return `${this.entries}/${year ? String(year) : '_unknown'}`;
  }

  /** Full path to reading note #{n}: literatures/notes/{id}@notes-{n}.md (n ≥ 1) */
  noteFile(id: string, n: number = 1): string {
    // '#0'/'#-1' are not valid notes (the unnumbered legacy file owns that slot):
    // a number outside 1..∞ would produce a file the parser refuses to see.
    const num = Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
    return `${this.notes}/${id}@notes-${num}.md`;
  }

  /**
   * Full path to the legacy (pre-multi-note) reading note:
   * literatures/notes/{id}@notes.md. Never written any more — only read and
   * migrated to note #1 (see LiteratureStorage.migrateLegacyNote).
   */
  legacyNoteFile(id: string): string {
    return `${this.notes}/${id}@notes.md`;
  }

  /**
   * Reading-note file names: `{id}@notes-{n}.md` (n ≥ 1) or the legacy
   * unnumbered `{id}@notes.md` (group 2 absent). The id is captured greedily
   * so an id that itself contains "@notes" still parses.
   */
  private static readonly NOTE_FILE_RE = /^(.+)@notes(?:-([1-9]\d*))?\.md$/;

  /** OCR text file names: `{id}@ocr.md`. */
  private static readonly OCR_FILE_RE = /^(.+)@ocr\.md$/;

  /** True when `name` (a bare file name) is a reading-note file. */
  static isNoteFileName(name: string): boolean {
    return LiteraturePaths.NOTE_FILE_RE.test(name);
  }

  /**
   * Note number encoded in a reading-note file name: `{id}@notes-{n}.md` → n,
   * the legacy `{id}@notes.md` → 0, any other name → null. 0 (rather than 1)
   * keeps the legacy file distinguishable from #1 when both happen to exist.
   */
  static noteNumber(name: string): number | null {
    const m = LiteraturePaths.NOTE_FILE_RE.exec(name);
    if (!m) return null;
    return m[2] ? parseInt(m[2], 10) : 0;
  }

  /** Entry id encoded in a reading-note or OCR file name; null for other names. */
  static noteIdFromFileName(name: string): string | null {
    const m = LiteraturePaths.NOTE_FILE_RE.exec(name) ?? LiteraturePaths.OCR_FILE_RE.exec(name);
    return m ? m[1] : null;
  }

  /** Full path to a data sub-folder: literatures/data/{id}/ */
  dataFolder(id: string): string {
    return `${this.data}/${id}`;
  }

  /** Full path to the groups config file: literatures/config/groups.json */
  groupsFile(): string {
    return `${this.config}/groups.json`;
  }

  /** Full path to the tags config file: literatures/config/tags.json */
  tagsFile(): string {
    return `${this.config}/tags.json`;
  }

  /** Full path to the views config file: literatures/config/views.json */
  viewsFile(): string {
    return `${this.config}/views.json`;
  }

  /** Full path to the settings config file: literatures/config/settings.json */
  settingsFile(): string {
    return `${this.config}/settings.json`;
  }

  /** Full path to the OCR text file for an entry: literatures/notes/{id}@ocr.md */
  ocrTextFile(id: string): string {
    return `${this.notes}/${id}@ocr.md`;
  }

  /** Full path to the PDF index cache file: literatures/config/pdfIndex.json */
  pdfIndexFile(): string {
    return `${this.config}/pdfIndex.json`;
  }
}
