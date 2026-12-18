# Obsidian Literature: reference manager in obsidian

An Obsidian plugin for managing literature: reference entries, PDF attachments, reading notes, and OCR text all live as plain files under `literatures/` in your vault, so they sync, back up, and version alongside it.

- Plugin ID: `obsidian-literature`
- Display name: Literature
- Current version: see `manifest.json`
- Minimum Obsidian version: 1.0.0
- Platform: desktop (Windows / macOS / Linux)
- License: GPL-3.0

## Features

### Importing references

- Supports BibTeX / RIS / CNKI export files and PubMed/MEDLINE plain-text records (`.nbib` / `.txt`); the format is detected from the **content**, not the extension
- Import from PubMed search; the literature graph can optionally draw citation links from Crossref
- Records missing a title, authors, or year are skipped; duplicate ids are counted as "duplicates" and existing entries are never overwritten
- Optional "delete the file after import": moves the source file to the system trash once the import finishes (only when at least one reference was imported)

### Organizing and searching

- Groups (a parent group searches everything, child groups merge their keywords), tags, a "New / Modified" pseudo-group (entries imported or modified since Obsidian launched), and a multi-column layout
- Boolean queries: `and` / `or` / parentheses / quoted phrases; keywords containing regex metacharacters are matched as regular expressions
- Large libraries are searched through a `ripgrep` subprocess; small libraries, or systems without `rg`, fall back to an in-memory query with identical semantics

### Reading and notes

- A single reference can have multiple reading notes; OCR text is stored separately and can be appended to or overwritten
- AI analysis and PDF OCR run against a local Ollama instance (default `localhost:11434`)
- PDF index `literatures/config/pdfIndex.json`: the PDF ↔ reference association list, which can be rebuilt for the whole vault on demand

### Citations

- Inline citations `[@key1; key2]`, inserted with `Ctrl+Shift+K`
- `Ctrl+Shift+B` refreshes the reference block; `Ctrl+Shift+E` exports a formatted file
- Built-in APA / GB7714 / Vancouver presets, with configurable templates and sorting

### Other

- Generate a literature graph (Canvas), export selected references to another vault, and bulk-export PDF attachments
- Interface available in Simplified Chinese, Traditional Chinese, and English

## Installation

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the repository's Releases page
2. Put them in `<your vault>/.obsidian/plugins/obsidian-literature/`
3. In Obsidian, open **Settings → Community plugins**, turn off Restricted mode, and enable **Literature**

### Build from source

```bash
git clone https://github.com/zgzhao/obsidian-literature.git
cd obsidian-literature
npm install
npm run build
```

Copy the generated `main.js` into the plugin folder together with `manifest.json` and `styles.css`.

## Quick start

1. Click the library icon in the left ribbon, or run "Literature: Open Literature" from the command palette
2. In the toolbar, choose "Import Literature" and select a BibTeX / RIS / CNKI / PubMed (MEDLINE) file
3. Right-click a reference in the list to create a note, open attachments, generate a graph, export, and more
4. In any note, press `Ctrl+Shift+K` to insert a citation to the currently selected reference

On first launch the plugin creates `literatures/` at the vault root and scans existing PDFs to build its index. Everything is plain Markdown, JSON, and PDF, so the whole library can be managed with Git.

## Data layout

```
<vault>/
└── literatures/
    ├── entries/{year}/{id}.md      # reference entry (frontmatter)
    ├── entries/_unknown/           # entries with no year
    ├── pdfs/{id}-s{n}.pdf          # PDF attachments
    ├── notes/{id}@notes-{n}.md     # reading notes (any number)
    ├── notes/{id}@ocr.md           # OCR text
    ├── data/{id}/                  # attached datasets
    ├── canvas/                     # literature graphs
    └── config/                     # groups, tags, layout, PDF index, etc.
```

- A reference id looks like `2021-Smith-abc123` and doubles as its citekey
- Config files: `config/groups.json`, `tags.json`, `views.json`, `settings.json`, `pdfIndex.json`, `ollama.json`
- Deletion is refused while an entry still has PDF or dataset attachments; deleting an entry never cascades to its attachment files

## Optional dependencies

| Dependency | Purpose | When missing |
| :--- | :--- | :--- |
| `ripgrep` (`rg`) | Faster full-text search in large libraries | Falls back to in-memory search, same results |
| Ollama | AI analysis, OCR | The related buttons report that it is unavailable |
| `pdftoppm` (poppler) | PDF-to-image conversion for OCR | OCR unavailable |
| Electron desktop APIs | Exporting PDFs, opening attachments, trash | Desktop only |

## Privacy

- Literature data is written only to `literatures/` inside the current vault
- AI analysis and OCR requests go to Ollama on your own machine; no third-party service is involved
- PubMed / Crossref lookups require a network connection; the PubMed API key is stored only in the plugin's `data.json`
- The plugin collects no telemetry

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit
npm run build       # production build, writes main.js
npm run dev         # build with inline sourcemaps
```

When releasing a new version, bump the version in `package.json`, `manifest.json`, and `versions.json`, rebuild `main.js`, commit, then tag the commit with the same version string (for example `1.0.15`). Pushing the tag triggers GitHub Actions to build and create a Release with `main.js`, `manifest.json`, and `styles.css` attached.

## Known limitations

- Desktop only: the plugin uses Node/Electron capabilities at module load time, so it fails to load on mobile
- No automated tests yet; verification is `npm run typecheck` plus manual testing
- Attachments must be dealt with before a reference can be deleted; the plugin never cascade-deletes PDFs or datasets

## License

Copyright (C) 2026 ZG Zhao

Released under the GNU General Public License v3.0; see [LICENSE](LICENSE) for the full text.
