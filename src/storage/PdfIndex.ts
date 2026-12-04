/**
 * PdfIndex — persisted, idle-refreshed mapping of PDF files to literature
 * entries. The index file itself IS the association: it stores, per PDF file,
 * the matched entry id and main/supplement flag — not just a file list.
 *
 * Design (see docs/superpowers/specs/2026-08-04-pdf-index-design.md):
 *
 * - `literatures/config/pdfIndex.json` stores `{ name, entryId }` per file.
 *   The pdfs/ directory is fixed, so `path` is derived as
 *   `literatures/pdfs/{name}` at query time.
 * - Ownership is computed with **longest-prefix matching** over a trie of
 *   lowercased ids (new ID-based scheme, full library) and legacy
 *   year-author-page patterns (strict + hyphen-preserving loose variants).
 *   A file belongs to exactly one entry — no prefix collisions, and
 *   ambiguity is flagged per file instead of listed twice.
 * - Both sides share the same segment-wise sanitization (`toIndexKey`), so
 *   accents ("Müller" → "muller"), hyphen/space variants ("Le Maire" ↔
 *   "Le-Maire") and `_`-supplements all collapse to the same key.
 * - `load()` at startup rebuilds the ownership map from the persisted
 *   associations — attachment status is available immediately, even for
 *   entries that are not loaded yet (legacy patterns persist across restarts).
 * - `scheduleRefresh()` debounces vault file events and re-lists + re-computes
 *   in idle time, then auto-saves.
 */

import { LiteratureEntry, PdfFile } from '../types';
import { LiteraturePaths } from './LiteraturePaths';
import {
    buildYearAuthorPagePattern,
    extractFirstAuthorLastName,
    extractFirstPage,
    sanitizeForFilename,
} from '../utils/pdfMatcher';

/** A PDF file entry in the index. `entryId` is '' for orphan files (no entry matches). */
export interface PdfFileInfo {
    name: string;
    entryId: string;
}

/** Serialized form of the PDF index: the file ↔ entry association. */
export interface PdfIndexData {
    version: number;
    updatedAt: number;
    files: PdfFileInfo[];
}

interface TrieNode {
    children: Map<string, TrieNode>;
    owner?: { id: string; key: string };
}

interface TrieMatch {
    id: string;
    key: string;
    matchedLen: number;
}

/**
 * Normalize a string to a trie key.
 *
 * Segment-wise sanitization: split on any `-`/`_`/space separators, sanitize
 * each segment (NFD + keep Unicode letters/digits), rejoin with `-` and
 * lowercase. Applying the same function to ids, patterns and filenames makes
 * matching symmetric: accents ("Müller" → "muller"), hyphen/space variants
 * ("Le Maire" ↔ "Le-Maire" ↔ "Lemaire"), and `_`-supplements ("id_supp" →
 * "id-supp") all collapse to the same key. A supplement is still detected at
 * match time: the longest-prefix remainder starts with `-`.
 */
function toIndexKey(s: string): string {
    return s.split(/[- _]+/).map(seg => sanitizeForFilename(seg)).filter(Boolean).join('-').toLowerCase();
}

/**
 * Loose year-author-page pattern variant that preserves "-"/space separators
 * inside the author name, e.g. "Yamaguchi-Shinozaki" → "1993-Yamaguchi-Shinozaki-p331".
 * The strict pattern collapses the author to "YamaguchiShinozaki", which never
 * matches downloaded filenames that keep the hyphen. Both variants are inserted
 * into the trie so either filename style resolves to the same entry.
 */
function buildLoosePattern(entry: LiteratureEntry): string | null {
    if (!entry.year || !entry.authors?.length || !entry.pages) return null;
    const year = String(entry.year);
    const author = extractFirstAuthorLastName(entry.authors[0]);
    const firstPage = extractFirstPage(entry.pages);
    if (!year || !author || !firstPage) return null;
    const segments = author.split(/[- ]+/).map(s => sanitizeForFilename(s)).filter(Boolean);
    if (segments.length === 0) return null;
    return `${year}-${segments.join('-')}-p${firstPage}`;
}

/** Return the deepest trie node carrying an owner for the longest prefix of `key`. */
function longestMatch(trie: TrieNode, key: string): TrieMatch | null {
    let node = trie;
    let best: TrieMatch | null = null;
    for (let i = 0; i < key.length; i++) {
        const next = node.children.get(key[i]);
        if (!next) break;
        node = next;
        if (node.owner) best = { id: node.owner.id, key: node.owner.key, matchedLen: i + 1 };
    }
    return best;
}

export class PdfIndex {
    private app: any;
    private paths: LiteraturePaths;

    /** The file ↔ entry association. Null until first load/refresh. */
    private data: PdfIndexData | null = null;

    /** All known entry ids (from allEntryMeta) — trie covers the full library. */
    private ids: string[] = [];
    /** Loaded entries — sources of legacy year-author-page patterns. */
    private entries: LiteratureEntry[] = [];
    /** Normalized id set — used to keep associations for entries not loaded yet. */
    private idSet: Set<string> | null = null;
    /** Ownership map: entry id → matched PDF files (built from data.files). */
    private byId: Map<string, PdfFile[]> = new Map();
    /** Trie root over ids + patterns (build-time only; queries use byId). */
    private trie: TrieNode = { children: new Map() };
    /** Keys (lowercased patterns) shared by more than one entry. */
    private ambiguous: Set<string> = new Set();
    /** Whether the trie reflects the current ids + entries. */
    private trieBuilt = false;
    /** Whether an idle refresh is already scheduled. */
    private refreshScheduled = false;
    /** Fingerprint of the last rebuild — skips redundant rebuilds. */
    private lastRebuildKey = '';
    /** Called after a refresh finished (association may have changed). */
    private onRefresh: (() => void) | null = null;

    constructor(app: any, paths: LiteraturePaths) {
        this.app = app;
        this.paths = paths;
    }

    /** Load the persisted association at startup. Missing/corrupt file → empty state. */
    async load(): Promise<void> {
        try {
            const raw = await this.app.vault.adapter.read(this.paths.pdfIndexFile());
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.version === 'number' && Array.isArray(parsed.files)) {
                this.data = {
                    version: parsed.version,
                    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
                    files: parsed.files.filter(
                        (f: any) => f && typeof f.name === 'string' && typeof f.entryId === 'string'
                    ),
                };
            }
        } catch (e) {
            // Fresh vault or corrupt file — the first refresh builds the index.
            console.debug('[PdfIndex] no cached index (fresh or corrupt):', e);
            this.data = null;
        }
        const total = this.data?.files.length ?? 0;
        const associated = this.data?.files.filter(f => f.entryId).length ?? 0;
        console.log(`[PdfIndex] load: ${total} files, ${associated} associated`);
        this.buildById();
    }

    /**
     * Register the full id list (from allEntryMeta). Must be called before
     * any recompute: it lets recomputeFiles keep associations for entries
     * that are not loaded (their legacy patterns are not in the trie yet).
     * The normalized idSet is built lazily (first recompute, which runs in
     * the background) so startup stays fast.
     */
    setIds(ids: string[]): void {
        this.ids = ids;
        this.idSet = null;
    }

    /**
     * Set entry IDs on the index, reusing an already-scanned metadata list
     * when available to avoid a duplicate walk of the entries/ directory tree.
     *
     * Primary path: when `meta` is provided and non-empty, it is the result
     * of `ensureEntryMeta()` (which uses vault.getFiles(), in-memory), so we
     * reuse its id list directly — no extra I/O.
     *
     * Fallback: when `meta` is missing or empty (vault.getFiles() returned
     * [] during early init), independently scan the entries/ directory via
     * `_scanEntryIds()`. This is critical: an empty id list would make
     * `recomputeFiles()` treat every persisted entryId as "deleted" and wipe
     * all associations on the first background refresh.
     */
    async scanIds(meta?: { id: string }[]): Promise<void> {
        if (meta && meta.length > 0) {
            this.setIds(meta.map(m => m.id));
            return;
        }
        const { ids } = await this._scanEntryIds();
        this.setIds(ids);
    }

    /** Whether the loaded index has at least one file with a non-empty entryId. */
    hasAssociations(): boolean {
        return this.data?.files.some(f => f.entryId) ?? false;
    }

    /** Build the normalized id set on first use. */
    private ensureIdSet(): void {
        if (!this.idSet) this.idSet = new Set(this.ids.map(id => toIndexKey(id)));
    }

    /** List all PDF filenames in the papers/ directory. */
    private async listPdfFiles(): Promise<string[]> {
        const papersPath = this.paths.papers;
        if (!(await this.app.vault.adapter.exists(papersPath))) return [];
        const result = await this.app.vault.adapter.list(papersPath);
        return (result.files as string[])
            .filter((f: string) => /\.pdf$/i.test(f))
            .map((f: string) => f.split('/').pop() || '')
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b));
    }

    /**
     * Independent full initialization: match ALL PDFs with ALL entries.
     *
     * This method is self-contained — it scans the `entries/` directory
     * directly to obtain the full entry ID list (filenames without `.md`
     * extension) and the `pdfs/` directory for PDF filenames. It does NOT
     * depend on `LiteratureStorage.allEntryMeta` or any cached state.
     *
     * Strategy:
     *   Phase 1 — ID-based matching (fast, covers ~99% of files):
     *     Scan `entries/{year}/{id}.md` → build trie from IDs only.
     *     Match each PDF filename against this trie. Most PDFs use the
     *     `{id}.pdf` naming scheme and resolve directly.
     *
     *   Phase 2 — Legacy pattern matching (slow, covers the remaining <1%):
     *     For PDFs that did NOT match by ID, read the entries that MIGHT
     *     match them (year-author-page pattern). Only entries matching the
     *     year prefix of unmatched PDFs are read, keeping this phase tight.
     */
    async fullInitialize(
        readEntry: (id: string, year: string | null) => Promise<{
            id: string; year: number | null; authors: string[]; pages: string;
        } | null>,
    ): Promise<void> {
        // Phase 1: Scan entries/ directory for ID + year (no file content reads).
        const { ids, idYearMap } = await this._scanEntryIds();
        this.ids = ids;
        this.idSet = null;

        // List PDFs and build ID-only trie
        const pdfNames = await this.listPdfFiles();
        this.data = {
            version: 0,
            updatedAt: Date.now(),
            files: pdfNames.map(name => ({ name, entryId: '' })),
        };

        // Build ID-only trie (no entry reads)
        this._buildIdTrie(ids);

        // Match ID-based patterns
        const matchResults = this._matchAllPdfs();
        const matched = new Set<string>();
        for (const { name, entryId } of matchResults) {
            if (entryId) {
                matched.add(name);
                const f = this.data!.files.find(x => x.name === name);
                if (f) f.entryId = entryId;
            }
        }

        // Phase 2: For unmatched PDFs, try legacy year-author-page patterns
        const unmatched = this.data!.files.filter(f => !matched.has(f.name));
        if (unmatched.length > 0) {
            await this._matchLegacyPattern(unmatched, ids, idYearMap, readEntry);
        }

        // Rebuild byId map and save
        this.rebuildById();
        await this.save();
        // Association may have changed for every file — same contract as refresh().
        this.onRefresh?.();
    }

    /** Indexed file count and how many of them are matched to an entry. */
    getStats(): { files: number; associated: number } {
        const files = this.data?.files ?? [];
        return { files: files.length, associated: files.filter(f => f.entryId).length };
    }

    /**
     * Scan the `entries/` directory to extract all entry IDs and their years.
     * Entry files are at `entries/{year}/{id}.md` (or `entries/_unknown/{id}.md`
     * when year is null). The filename (without `.md`) IS the entry ID.
     *
     * This is the authoritative source of entry IDs — independent of any
     * cached metadata in LiteratureStorage.
     */
    private async _scanEntryIds(): Promise<{
        ids: string[];
        idYearMap: Map<string, string | null>;
    }> {
        const entriesPath = this.paths.entries;
        const ids: string[] = [];
        const idYearMap = new Map<string, string | null>();

        if (!(await this.app.vault.adapter.exists(entriesPath))) {
            return { ids, idYearMap };
        }

        // List year subdirectories: entries/{year}/
        const yearDirs = await this.app.vault.adapter.list(entriesPath);
        for (const dirPath of yearDirs.folders as string[]) {
            const dirName = dirPath.split('/').pop() || '';
            const year = dirName === '_unknown' ? null : dirName;

            // List .md files in each year directory: entries/{year}/{id}.md
            const yearFiles = await this.app.vault.adapter.list(dirPath);
            for (const filePath of yearFiles.files as string[]) {
                if (!filePath.endsWith('.md')) continue;
                const fileName = filePath.split('/').pop() || '';
                const id = fileName.replace(/\.md$/, '');
                if (!id) continue;
                ids.push(id);
                idYearMap.set(id, year);
            }
        }

        return { ids, idYearMap };
    }

    /** Phase 1 trie: only entry IDs — handles `{id}.pdf` naming. */
    private _buildIdTrie(ids: string[]): void {
        const trie: TrieNode = { children: new Map() };
        const insert = (key: string, id: string) => {
            if (!key) return;
            let node = trie;
            for (const ch of key) {
                let next = node.children.get(ch);
                if (!next) { next = { children: new Map() }; node.children.set(ch, next); }
                node = next;
            }
            node.owner = { id, key };
        };
        for (const id of ids) insert(toIndexKey(id), id);
        this.trie = trie;
        this.ambiguous = new Set();
        this.trieBuilt = true;
    }

    /** Match all PDFs against the current trie. Returns per-file match results. */
    private _matchAllPdfs(): { name: string; entryId: string | null }[] {
        if (!this.data || !this.data.files.length) return [];
        this.ensureIdSet();
        const idSet = this.idSet!;
        return this.data.files.map(f => {
            if (f.entryId && idSet.has(toIndexKey(f.entryId))) {
                return { name: f.name, entryId: f.entryId };
            }
            const key = toIndexKey(f.name.replace(/\.pdf$/i, ''));
            const match = longestMatch(this.trie, key);
            if (!match) return { name: f.name, entryId: null };
            const remainder = key.slice(match.matchedLen);
            const isMatch = remainder.length === 0 || remainder.startsWith('-') || remainder.startsWith('_');
            return { name: f.name, entryId: isMatch ? match.id : null };
        });
    }

    /** Phase 2: For unmatched PDFs, build legacy patterns from candidate entries and retry. */
    private async _matchLegacyPattern(
        unmatched: PdfFileInfo[],
        allIds: string[],
        idYearMap: Map<string, string | null>,
        readEntry: (id: string, year: string | null) => Promise<{
            id: string; year: number | null; authors: string[]; pages: string;
        } | null>,
    ): Promise<void> {
        // Extract unique year prefixes from unmatched PDFs
        const yearPrefixes = new Set<string>();
        for (const f of unmatched) {
            const m = f.name.match(/^(\d{4})/);
            if (m) yearPrefixes.add(m[1]);
        }
        if (yearPrefixes.size === 0) return;

        // Find entries whose year matches any prefix
        const candidateIds: { id: string; year: string | null }[] = [];
        for (const id of allIds) {
            const year = idYearMap.get(id) ?? null;
            if (year && yearPrefixes.has(year)) {
                candidateIds.push({ id, year });
            }
        }
        if (candidateIds.length === 0) return;

        // Read minimal data for candidates
        const candidates = await this._readCandidates(candidateIds, readEntry);

        // Build legacy pattern trie
        const legacyTrie = this._buildLegacyTrie(candidates);

        // Match unmatched PDFs
        this.data = this.data as PdfIndexData;
        for (const f of this.data.files) {
            if (f.entryId) continue;  // already matched by ID
            const key = toIndexKey(f.name.replace(/\.pdf$/i, ''));
            const match = longestMatch(legacyTrie, key);
            if (!match) continue;
            const remainder = key.slice(match.matchedLen);
            const isMatch = remainder.length === 0 || remainder.startsWith('-') || remainder.startsWith('_');
            if (isMatch) f.entryId = match.id;
        }
    }

    /** Read candidate entries concurrently for legacy pattern building. */
    private async _readCandidates(
        candidates: { id: string; year: string | null }[],
        readEntry: (id: string, year: string | null) => Promise<{
            id: string; year: number | null; authors: string[]; pages: string;
        } | null>,
    ): Promise<{ id: string; pattern: string | null; loosePattern: string | null }[]> {
        const results: { id: string; pattern: string | null; loosePattern: string | null }[] = [];
        const batchSize = 16;
        for (let i = 0; i < candidates.length; i += batchSize) {
            const batch = candidates.slice(i, i + batchSize);
            const batchResults = await Promise.all(
                batch.map(async ({ id, year }) => {
                    try {
                        const mini = await readEntry(id, year);
                        if (!mini) return null;
                        return {
                            id: mini.id,
                            pattern: this._buildPattern(mini),
                            loosePattern: this._buildLoosePattern(mini),
                        };
                    } catch {
                        return null;
                    }
                }),
            );
            for (const r of batchResults) {
                if (r && (r.pattern || r.loosePattern)) results.push(r);
            }
        }
        return results;
    }

    /** Build a secondary trie with legacy year-author-page patterns. */
    private _buildLegacyTrie(candidates: { id: string; pattern: string | null; loosePattern: string | null }[]): TrieNode {
        const trie: TrieNode = { children: new Map() };
        const insert = (key: string, id: string) => {
            if (!key) return;
            let node = trie;
            for (const ch of key) {
                let next = node.children.get(ch);
                if (!next) { next = { children: new Map() }; node.children.set(ch, next); }
                node = next;
            }
            node.owner = { id, key };
        };
        for (const c of candidates) {
            if (c.pattern) insert(toIndexKey(c.pattern), c.id);
            if (c.loosePattern && c.loosePattern !== c.pattern) {
                insert(toIndexKey(c.loosePattern), c.id);
            }
        }
        return trie;
    }

    /** Build year-author-page pattern from minimal entry data. */
    private _buildPattern(mini: { id: string; year: number | null; authors: string[]; pages: string }): string | null {
        if (!mini.year || !mini.authors?.length || !mini.pages) return null;
        const year = String(mini.year);
        const firstAuthor = extractFirstAuthorLastName(mini.authors[0]);
        const firstPage = extractFirstPage(mini.pages);
        if (!year || !firstAuthor || !firstPage) return null;
        const sanitizedAuthor = sanitizeForFilename(firstAuthor);
        if (!sanitizedAuthor) return null;
        return `${year}-${sanitizedAuthor}-p${firstPage}`;
    }

    /** Build loose pattern (hyphen-preserving) for legacy filenames. */
    private _buildLoosePattern(mini: { id: string; year: number | null; authors: string[]; pages: string }): string | null {
        if (!mini.year || !mini.authors?.length || !mini.pages) return null;
        const year = String(mini.year);
        const firstAuthor = extractFirstAuthorLastName(mini.authors[0]);
        const firstPage = extractFirstPage(mini.pages);
        if (!year || !firstAuthor || !firstPage) return null;
        return `${year}-${firstAuthor}-p${firstPage}`;
    }

    /** Rebuild the byId ownership map from data.files after matching. */
    private rebuildById(): void {
        const byId = new Map<string, PdfFile[]>();
        for (const f of this.data?.files ?? []) {
            if (!f.entryId) continue;
            const byKey = toIndexKey(f.entryId);
            let files = byId.get(byKey);
            if (!files) { files = []; byId.set(byKey, files); }
            files.push({
                name: f.name,
                path: `${this.paths.papers}/${f.name}`,
            });
        }
        this.byId = byId;
    }

    /** Auto-save the association. Failures are silent — retried on next change. */
    async save(): Promise<void> {
        if (!this.data) return;
        try {
            await this.app.vault.adapter.write(this.paths.pdfIndexFile(), JSON.stringify(this.data, null, 2));
        } catch (e) {
            console.debug('[PdfIndex] save failed (retried on next change):', e);
        }
    }

    /**
     * Rebuild the association after entry changes (save/update/delete).
     * When not force, skips if ids+entries unchanged. When force, reads
     * minimal data from changed entries to rebuild legacy patterns.
     *
     * This method uses a fingerprint to skip redundant rebuilds and only
     * rebuilds the legacy patterns for entries that are currently loaded.
     * For full coverage, use fullInitialize() instead.
     */
    async rebuild(ids: string[], entries: LiteratureEntry[], force = false): Promise<void> {
        const key = `${this.data?.version ?? 0}\n` + ids.join('\n') + '\n' + entries.map(e => e.id).join('\n');
        if (!force && this.trieBuilt && key === this.lastRebuildKey) return;
        this.lastRebuildKey = key;
        this.ids = ids;
        this.idSet = null;
        this.entries = entries;

        if (!this.data) {
            const names = await this.listPdfFiles();
            this.data = {
                version: 0,
                updatedAt: Date.now(),
                files: names.map(name => ({ name, entryId: '' })),
            };
        }

        // Build trie: IDs from all ids, legacy patterns from loaded entries only
        this.buildTrie();
        this.recomputeFiles();
        void this.save();
    }

    /** Build the trie over all entry ids + legacy patterns (strict and loose). */
    private buildTrie(): void {
        const trie: TrieNode = { children: new Map() };
        const ambiguous = new Set<string>();
        const insert = (key: string, id: string) => {
            let node = trie;
            for (const ch of key) {
                let next = node.children.get(ch);
                if (!next) {
                    next = { children: new Map() };
                    node.children.set(ch, next);
                }
                node = next;
            }
            // Same key owned by a different entry ⇒ ambiguous pattern.
            if (node.owner && node.owner.id !== id) ambiguous.add(key);
            node.owner = { id, key };
        };

        for (const id of this.ids) insert(toIndexKey(id), id);
        for (const entry of this.entries) {
            const pattern = buildYearAuthorPagePattern(entry);
            if (pattern) insert(toIndexKey(pattern), entry.id);
            // Loose variant: hyphenated/space-separated author filenames
            // ("Yamaguchi-Shinozaki-p331") resolve via this key.
            const loose = buildLoosePattern(entry);
            if (loose && loose !== pattern) insert(toIndexKey(loose), entry.id);
        }

        this.trie = trie;
        this.ambiguous = ambiguous;
        this.trieBuilt = true;
    }

    /** Ensure the trie exists (guards refresh before the first rebuild). */
    private ensureTrie(): void {
        if (!this.trieBuilt) this.buildTrie();
    }

    /** O(1) lookup of the PDF files attached to an entry. */
    getFiles(id: string): PdfFile[] {
        return this.byId.get(toIndexKey(id)) || [];
    }

    /** Register a callback invoked after each finished refresh. */
    setOnRefresh(cb: () => void): void {
        this.onRefresh = cb;
    }

    /** Debounce vault file events, then refresh during idle time. */
    scheduleRefresh(): void {
        if (this.refreshScheduled) return;
        this.refreshScheduled = true;
        setTimeout(() => {
            const idle = (window as any).requestIdleCallback?.bind(window)
                || ((cb: () => void) => setTimeout(cb, 200));
            idle(() => {
                this.refreshScheduled = false;
                void this.refresh();
            });
        }, 1000);
    }

    /**
     * Register PDF files that were just written to disk outside the vault
     * adapter (the add-PDF path copies with raw `fs`, so no vault event
     * reaches `scheduleRefresh` in time). Matching the new names against the
     * existing trie and rebuilding byId makes them visible to the very next
     * `getFiles()` call — a panel re-render no longer has to wait for the
     * debounced idle refresh. Names already indexed are ignored.
     *
     * Falls back to a full `refresh()` when no index has been loaded yet.
     */
    async addFiles(names: string[]): Promise<void> {
        if (!this.data) {
            await this.refresh();
            return;
        }
        const known = new Set(this.data.files.map(f => f.name));
        const added = names.filter(n => n && !known.has(n));
        if (added.length === 0) return;

        this.ensureTrie();
        this.data = {
            version: this.data.version + 1,
            updatedAt: Date.now(),
            files: [...this.data.files, ...added.map(name => ({ name, entryId: '' }))],
        };
        this.recomputeFiles();
        await this.save();
        this.onRefresh?.();
    }

    /**
     * Re-list pdfs/, recompute the association for every file and auto-save.
     * The trie must be built (rebuild) before the first refresh — the storage
     * init order guarantees it (load → loadLatestEntries → rebuild).
     */
    async refresh(): Promise<void> {
        try {
            this.ensureTrie();
            const papersPath = this.paths.papers;
            let names: string[];
            if (!(await this.app.vault.adapter.exists(papersPath))) {
                names = [];
            } else {
                const result = await this.app.vault.adapter.list(papersPath);
                names = (result.files as string[])
                    .filter((f: string) => /\.pdf$/i.test(f))
                    .map((f: string) => f.split('/').pop() || '')
                    .filter(Boolean)
                    .sort((a, b) => a.localeCompare(b));
            }
            const existing = new Map((this.data?.files ?? []).map(f => [f.name, f]));
            this.data = {
                version: (this.data?.version ?? 0) + 1,
                updatedAt: Date.now(),
                files: names.map(name => existing.get(name) ?? { name, entryId: '' }),
            };
            // Always recompute: persisted associations may have empty entryIds
            // (fresh vault, or prior interrupted recomputation). The trie is
            // already built at this point, so matching is O(n) and cheap.
            // When nothing changed, this is still needed to populate byId.
            this.recomputeFiles();
            await this.save();
            this.onRefresh?.();
        } catch (e) {
            console.error('[PdfIndex] refresh failed:', e);
        }
    }

    /**
     * Recompute the entry association for every file from the trie, then
     * refresh byId.
     *
     * Keep-on-miss policy: a file whose trie lookup fails KEEPS its persisted
     * entryId as long as that entry still exists (idSet has it). This is what
     * makes startup cheap and safe — with only the latest 200 entries loaded,
     * the trie lacks most legacy patterns, so a full overwrite would wipe the
     * associations of unloaded entries on every launch. Full recomputation
     * still happens when the whole library is loaded (ensureFullLoaded).
     */
    recomputeFiles(): void {
        if (!this.data) return;
        this.ensureTrie();
        this.ensureIdSet();
        const idSet = this.idSet!;
        const files = this.data.files.map(f => {
            // Entry deleted? Drop its association regardless of trie results.
            // Guard: when idSet is empty (ids not yet populated — e.g. early
            // init before scanIds completes), skip this check entirely.
            // Otherwise every persisted association is wiped on the first
            // refresh, and save() persists the empty state — corrupting the
            // index file irrecoverably.
            if (f.entryId && idSet.size > 0 && !idSet.has(toIndexKey(f.entryId))) {
                return { ...f, entryId: '' };
            }
            const key = toIndexKey(f.name.replace(/\.pdf$/i, ''));
            const match = longestMatch(this.trie, key);
            if (!match) return f; // keep valid persisted association
            const remainder = key.slice(match.matchedLen);
            // A match counts when the file name is exactly the key (main) or
            // continues with `-`/`_` (supplement); anything else is unrelated.
            const isMatch = remainder.length === 0 || remainder.startsWith('-') || remainder.startsWith('_');
            return isMatch ? { name: f.name, entryId: match.id } : f;
        });
        this.data = { ...this.data, files };
        this.buildById();
    }

    /** Rebuild the byId ownership map from the persisted associations. */
    private buildById(): void {
        // Ambiguity hints need the trie; right after load() it is not built
        // yet, so skip the per-file normalization in the startup path.
        const ambiguous = this.trieBuilt ? this.ambiguous : null;
        const byId = new Map<string, PdfFile[]>();
        for (const f of this.data?.files ?? []) {
            if (!f.entryId) continue;
            const byKey = toIndexKey(f.entryId);
            let files = byId.get(byKey);
            if (!files) {
                files = [];
                byId.set(byKey, files);
            }
            files.push({
                name: f.name,
                path: `${this.paths.papers}/${f.name}`,
                ambiguous: ambiguous?.has(byKey) || undefined,
            });
        }
        this.byId = byId;
    }
}
