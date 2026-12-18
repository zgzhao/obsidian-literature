import { TFile } from 'obsidian';
import { LiteratureEntry, LiteratureGroup, LiteratureTag, LiteratureTemplate, LiteratureSettings, PdfFile, DataFolderFile, NewLiteratureInput, SearchScope, MAX_LITERATURE_RANK, SaveOcrTextOptions, NEW_MODIFIED_GROUP_ID } from '../types';
import { generateId } from '../utils/idGenerator';
import { matchGroups } from '../utils/groupMatcher';
import { parseQuery, evaluateQuery, evaluateScopedQuery, extractAllKeywords, getEntryText, keywordsHaveRegex, queryHasRegex, type QueryNode, detectLiteratureId, findEntryById } from '../utils/queryParser';
import { ensureGroupsFile, ensureTagsFile } from '../utils/setDefaults';
import { ensureOllamaPromptsFile } from '../utils/ollamaPrompts';
import { LiteratureMarkdown } from './LiteratureMarkdown';
import { LiteraturePaths } from './LiteraturePaths';
import { PdfIndex } from './PdfIndex';
import { RipgrepSearcher } from './RipgrepSearcher';

export class LiteratureStorage {
    app: any;
    settings: LiteratureSettings;
    literature: LiteratureEntry[];

    /**
     * Centralized vault-relative path definitions.
     * Used internally by this class and exposed publicly so view/modal
     * components can reference paths directly.
     */
    readonly paths = new LiteraturePaths();

    /**
     * Lightweight metadata (ID + year + mtime) for ALL entry files —
     * populated from vault.getFiles() (no disk I/O).
     * Year is extracted from the entries/{year}/{id}.md directory structure.
     *
     * The array is the source of truth for iteration/mapping/sorting.
     * A parallel Map (metaMap) provides O(1) id-based lookups.
     */
    allEntryMeta: { id: string; year: string | null; mtime: number }[];
    /** O(1) id-based metadata lookup — built from allEntryMeta. */
    private metaMap: Map<string, { year: string | null; mtime: number }>;
    /** Whether literature[] holds ALL entries (vs. a subset like the latest 200) */
private isFullLoaded: boolean;
    private groups: LiteratureGroup[];
    private tags: LiteratureTag[];
    private readonly markdown: LiteratureMarkdown;
    private readonly rgSearcher: RipgrepSearcher;
    /** Cache of group entries keyed by group ID, cleared when entries or groups change. */
    private groupEntriesCache: Map<string, LiteratureEntry[]>;
    /**
     * Shared entry cache across group-index builds and group entry loads.
     * The rg pre-filter typically returns ~20× more candidates than exact
     * group matches; caching the loaded entries lets a group switch resolve
     * without re-reading those files (27324 reads → 0).
     */
    private groupEntryCache: Map<string, LiteratureEntry>;
    /** Cache of search results keyed by query string, cleared when entries change. */
    private searchCache: Map<string, LiteratureEntry[]>;
    /**
     * Reverse group-match index: groupId → set of matching entry ids.
     * Top-level groups are indexed with their own keywords; sub-groups are
     * indexed by child.id but built with effective keywords (parent + child).
     * Built asynchronously (forcing rg when any keyword contains regex), and
     * queried synchronously by getMatchedGroupsSync/getDisplayGroups so the
     * table sort comparator can stay synchronous. Null until first build.
     */
    private groupMatchIndex: Map<string, Set<string>> | null = null;
    private groupIndexDirty = true;
    private groupIndexPromise: Promise<void> | null = null;
    /** Bumped whenever group definitions change, so an in-flight build drops its result. */
    private groupIndexGeneration = 0;

    /**
     * Persisted PDF attachment index: manifest auto-saved to
     * literatures/config/pdfIndex.json, loaded at startup, refreshed in the
     * background on vault file events (see PdfIndex).
     */
    private readonly pdfIndex: PdfIndex;
    /**
     * Cached note/data/ocr id sets derived from vault.getFiles().
     * Invalidated on any vault file change under literatures/.
     */
    private attachmentMetaCache: { note: Set<string>; data: Set<string>; ocr: Set<string> } | null = null;

    /**
     * Baseline mtimes of entries at the start of this Obsidian run, for the
     * "New / Modified" pseudo-group. An entry counts as new/modified when its
     * id was not in the baseline (new file) or its mtime differs from the
     * baseline. The map lives on `window` so a plugin reload during the same
     * Obsidian run keeps the original baseline; an app restart starts fresh.
     * (Comparing to a captured snapshot avoids depending on the unit/clock of
     * `TFile.stat.mtime` and on whether vault events fire at startup.)
     */
    private sessionBaseline: Record<string, number> | null = null;
    /** Entry ids written by the plugin in this session (in-memory). */
    private sessionModifiedIds: Set<string> = new Set();

    private static readonly SESSION_BASELINE_KEY = '__obsidianLiteratureSessionBaseline';

    private getSessionBaseline(): Record<string, number> | null {
        if (this.sessionBaseline) return this.sessionBaseline;
        const canCapture = this.allEntryMeta.length > 0
            && this.allEntryMeta.every(m => typeof m.mtime === 'number' && m.mtime > 0);
        let g: any = null;
        try {
            g = typeof window !== 'undefined' ? window : null;
        } catch {
            g = null;
        }
        if (g) {
            const stored = g[LiteratureStorage.SESSION_BASELINE_KEY];
            if (stored && typeof stored === 'object') {
                this.sessionBaseline = stored as Record<string, number>;
                return this.sessionBaseline;
            }
            if (!canCapture) return null;  // metadata not ready yet — try again later
            const base: Record<string, number> = {};
            for (const m of this.allEntryMeta) base[m.id] = m.mtime;
            g[LiteratureStorage.SESSION_BASELINE_KEY] = base;
            this.sessionBaseline = base;
            return base;
        }
        if (!canCapture) return null;
        const base: Record<string, number> = {};
        for (const m of this.allEntryMeta) base[m.id] = m.mtime;
        this.sessionBaseline = base;
        return base;
    }

    constructor(app: any, settings: LiteratureSettings) {
        this.app = app;
        this.settings = settings;
        this.literature = [];
        this.allEntryMeta = [];
        this.metaMap = new Map();
        this.isFullLoaded = false;
        this.groups = [];
        this.tags = [];
        this.markdown = new LiteratureMarkdown(app);
        this.rgSearcher = new RipgrepSearcher(settings.rgPath);
        this.groupEntriesCache = new Map();
        this.groupEntryCache = new Map();
        this.searchCache = new Map();
        this.pdfIndex = new PdfIndex(app, this.paths);
    }

    async init(): Promise<void> {
        await this.loadGroups();
        await this.loadTags();
        await this.ensureOllamaPrompts();
        await this.ensureDirectories();

        // Phase 1: Scan all entries (directory-level, no file reads) → metadata
        // Used by LiteratureStorage for its own operations (lazy load, search).
        await this.ensureEntryMeta();
        // Snapshot the mtimes now — the baseline for the "New / Modified" group.
        this.getSessionBaseline();

        // Phase 2: PDF↔entry matching — load persisted index if present, else
        // scan disk and build it. The persisted manifest stores, per PDF file,
        // the matched entry id — loading it is O(files) (~7 ms for 10k) and
        // needs no trie/entry reads. Only a fresh, missing, or wiped index
        // triggers the full disk scan (entries/ + pdfs/, ~380 ms).
        const readEntryMini = async (id: string, year: string | null) => {
            return this.markdown.readEntryMini(this.paths.entryFile(year, id));
        };
        const indexExists = await this.app.vault.adapter.exists(this.paths.pdfIndexFile());
        if (indexExists) {
            await this.pdfIndex.load();
            if (this.pdfIndex.hasAssociations()) {
                // Reuse allEntryMeta (populated above by ensureEntryMeta) as
                // the id source — avoids a duplicate walk of entries/. When
                // allEntryMeta is empty (early init where vault.getFiles()
                // returns []), scanIds falls back to an independent scan
                // rather than passing an empty list. This is critical: an
                // empty id list would make the background refresh's
                // recomputeFiles() treat every entryId as deleted and wipe
                // all associations — then save() persists the empty state,
                // irrecoverably corrupting the index.
                await this.pdfIndex.scanIds(this.allEntryMeta);
            } else {
                // File exists but has zero associations — either a fresh vault
                // with no matches yet, or the index was wiped by a prior bug.
                // Regenerate via full scan to recover legacy-pattern matches.
                console.log('[Literature] pdfIndex.json has no associations — regenerating');
                await this.pdfIndex.fullInitialize(readEntryMini);
            }
        } else {
            // Fresh vault: PdfIndex scans the entries/ directory ITSELF to get
            // entry IDs (does not use allEntryMeta), lists pdfs/, builds a trie
            // from IDs, matches PDFs, and only reads entry content for the
            // handful of unmatched legacy PDFs. Result is saved to disk.
            await this.pdfIndex.fullInitialize(readEntryMini);
        }

        // Phase 3: Load the latest 200 entries for the view (UI performance).
        await this.loadLiteratureFromEntries();

        // Background verification: re-list pdfs/ and recompute associations
        // if the file set changed since initialization. On the load() path
        // this also lazily builds the trie (ensureTrie) the first time.
        void this.pdfIndex.scheduleRefresh();
    }

    /**
     * Rebuild the PDF ownership index from the full id list + loaded entries.
     * `force` bypasses the dedup fingerprint — used when entry *content*
     * changed (save/update/delete) so legacy patterns refresh even if the
     * id set is unchanged.
     */
    private async rebuildPdfIndex(force = false): Promise<void> {
        await this.pdfIndex.rebuild(this.allEntryMeta.map(m => m.id), this.literature, force);
    }

    /**
     * Manually rebuild `config/pdfIndex.json` from disk (toolbar 🔄 button).
     *
     * Uses the authoritative full scan (entries/ + pdfs/ via
     * `fullInitialize`) — the same path taken when the index is missing.
     * Unlike the debounced idle refresh, whose trie only knows the loaded
     * entries, this recovers legacy year-author-page matches for the whole
     * library. Also notifies PdfIndex listeners, so attachment columns and
     * the detail panel re-render from the new association.
     *
     * @returns indexed file count and how many are matched to an entry
     */
    async updatePdfIndex(): Promise<{ files: number; associated: number }> {
        const readEntryMini = async (id: string, year: string | null) => {
            return this.markdown.readEntryMini(this.paths.entryFile(year, id));
        };
        await this.pdfIndex.fullInitialize(readEntryMini);
        return this.pdfIndex.getStats();
    }

    // ── PDF-index rebuild batching ─────────────────────────────
    // A full rebuild (trie over all ids + recompute over all PDFs + disk
    // save) per mutation is wasteful for batch operations (BibTeX/PubMed
    // import, batch delete). Mutations inside withPdfRebuildBatch only set a
    // pending flag; the index rebuilds exactly once when the outermost batch
    // completes. Mutations outside any batch keep the immediate rebuild.
    private pdfRebuildDepth = 0;
    private pdfRebuildNeeded = false;
    private pdfRebuildForce = false;

    /**
     * Wrap a burst of entry mutations (batch import / batch delete) so the
     * PDF index rebuilds exactly once when the batch completes, instead of
     * once per mutation. Nested batches are supported; the outermost batch
     * performs the single rebuild.
     */
    async withPdfRebuildBatch<T>(fn: () => Promise<T>): Promise<T> {
        this.pdfRebuildDepth++;
        try {
            return await fn();
        } finally {
            this.pdfRebuildDepth--;
            if (this.pdfRebuildDepth === 0 && this.pdfRebuildNeeded) {
                this.pdfRebuildNeeded = false;
                const force = this.pdfRebuildForce;
                this.pdfRebuildForce = false;
                await this.rebuildPdfIndex(force);
            }
        }
    }

    /** Request a PDF-index rebuild; coalesced while inside a mutation batch. */
    private async requestPdfIndexRebuild(force: boolean): Promise<void> {
        if (this.pdfRebuildDepth > 0) {
            this.pdfRebuildNeeded = true;
            this.pdfRebuildForce = this.pdfRebuildForce || force;
            return;
        }
        await this.rebuildPdfIndex(force);
    }

    /** Rebuild the O(1) lookup map from the allEntryMeta array. */
    private rebuildMetaMap(): void {
        this.metaMap.clear();
        for (const m of this.allEntryMeta) {
            this.metaMap.set(m.id, { year: m.year, mtime: m.mtime });
        }
    }

    /** O(1) lookup of entry metadata by id. */
    getEntryMetaById(id: string): { year: string | null; mtime: number } | undefined {
        return this.metaMap.get(id);
    }

    /**
     * Run async tasks with a fixed concurrency limit.
     * Returns results in the same order as input tasks.
     * Failed tasks return undefined (log the error, don't throw).
     */
    private static readonly LOAD_CONCURRENCY = 8;
    private static readonly SEARCH_CONCURRENCY = 12;
    private static readonly GROUP_CONCURRENCY = 16;

    private async _withConcurrency<T>(
        tasks: (() => Promise<T> | T)[],
        concurrency: number,
    ): Promise<T[]> {
        const results = new Array<T>(tasks.length) as T[];
        let cursor = 0;

        const next = async (): Promise<void> => {
            const i = cursor++;
            if (i >= tasks.length) return;
            try {
                results[i] = await tasks[i]();
            } catch (e) {
                console.error(`[Literature] Concurrent task ${i} failed:`, e);
            }
            return next();
        };

        const workers = Array.from(
            { length: Math.min(concurrency, tasks.length) },
            () => next(),
        );
        await Promise.all(workers);
        return results;
    }

    /**
     * Vault file events (registered in main.ts): invalidate attachment caches
     * and schedule an idle refresh when a PDF under literatures/pdfs/ changes.
     */
    onVaultFileChanged(path: string): void {
        this.attachmentMetaCache = null;
        if (path.startsWith(this.paths.papers + '/')) {
            this.pdfIndex.scheduleRefresh();
        }
    }

    /** Remember an entry id as changed during this session ("New / Modified" group). */
    private markSessionModified(id: string): void {
        if (id) this.sessionModifiedIds.add(id);
    }

    /**
     * Entries imported or modified since this Obsidian run started: ids not in
     * the session baseline (new files), entries whose mtime differs from the
     * baseline (edited on disk or by the plugin), and ids the plugin wrote in
     * this session (add/update/star). Sorted by mtime, newest first.
     */
    async getSessionModifiedEntries(): Promise<LiteratureEntry[]> {
        await this.ensureEntryMeta();
        const base = this.getSessionBaseline();
        const metas = this.allEntryMeta
            .filter(m => this.sessionModifiedIds.has(m.id)
                || (base !== null && (base[m.id] === undefined || base[m.id] !== m.mtime)))
            .sort((a, b) => b.mtime - a.mtime);
        if (metas.length === 0) return [];

        const tasks = metas.map(meta => async (): Promise<LiteratureEntry | null> => {
            const cached = this.literature.find(l => l.id === meta.id) || this.groupEntryCache.get(meta.id);
            if (cached) return cached;
            try {
                const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, meta.id));
                if (entry) this.cacheGroupEntry(meta.id, entry);
                return entry;
            } catch (e) {
                console.error(`[Literature] Failed to load modified entry ${meta.id}:`, e);
                return null;
            }
        });
        const raw = await this._withConcurrency(tasks, LiteratureStorage.LOAD_CONCURRENCY);
        return raw.filter((e): e is LiteratureEntry => e !== null && this.isValidLiteratureEntry(e));
    }

    /** Access the PDF index (used by main.ts for event registration decisions). */
    getPdfIndex(): PdfIndex {
        return this.pdfIndex;
    }

    /** Whether the group-match index is missing or stale (needs a rebuild). */
    isGroupIndexStale(): boolean {
        return this.groupIndexDirty || !this.groupMatchIndex;
    }

    /** Cache a group-matched entry (bounded: cleared wholesale when too large). */
    private cacheGroupEntry(id: string, entry: LiteratureEntry): void {
        if (this.groupEntryCache.size > 8000) this.groupEntryCache.clear();
        this.groupEntryCache.set(id, entry);
    }

    /** Remove one entry (by id) from a cached entry array. */
    private removeFromArray(arr: LiteratureEntry[], id: string): void {
        const idx = arr.findIndex(e => e.id === id);
        if (idx !== -1) arr.splice(idx, 1);
    }

    /**
     * Incrementally refresh group/search caches for ONE entry whose content
     * or membership changed (added or updated). Evaluates the entry against
     * every cached group and every cached search query IN MEMORY — no rg, no
     * full rebuild. The entry must already be present in this.literature.
     *
     * groupMatchIndex is updated only when it is fresh; a missing or dirty
     * index (e.g. after group-definition changes) is rebuilt wholesale by the
     * usual background path and must not be half-updated here.
     */
    private updateCachesForEntry(entry: LiteratureEntry): void {
        // 1. groupMatchIndex — only when fresh
        if (this.groupMatchIndex && !this.groupIndexDirty) {
            for (const group of this.groups) {
                const effective = this.getEffectiveGroup(group.id);
                if (!effective) continue;
                const idSet = this.groupMatchIndex.get(group.id);
                if (!idSet) continue;
                if (matchGroups(entry, [effective]).length > 0) {
                    idSet.add(entry.id);
                } else {
                    idSet.delete(entry.id);
                }
            }
        }

        // 2. groupEntriesCache — drop stale copy, re-add when it matches
        for (const [gid, arr] of this.groupEntriesCache) {
            const effective = this.getEffectiveGroup(gid);
            if (!effective) continue;
            this.removeFromArray(arr, entry.id);
            if (matchGroups(entry, [effective]).length > 0) {
                arr.push(entry);
            }
        }

        // 3. searchCache (field-scope / all results). Cache key is
        //    `${scope}:${query}`; keys without a ':' predate the scope
        //    prefix and are treated as 'all'.
        for (const [key, arr] of this.searchCache) {
            const sep = key.indexOf(':');
            const scope = (sep === -1 ? 'all' : key.slice(0, sep)) as SearchScope;
            const query = sep === -1 ? key : key.slice(sep + 1);
            // ID fast-path caches hold exact-match results — an incremental
            // substring evaluation could corrupt their exact semantics.
            if (detectLiteratureId(query)) continue;
            this.removeFromArray(arr, entry.id);
            const node = parseQuery(query);
            if (node && evaluateScopedQuery(node, entry, scope)) {
                arr.push(entry);
            }
        }
    }

    /** Remove one entry id from every group/search cache (deletion path). */
    private removeEntryFromCaches(id: string): void {
        if (this.groupMatchIndex) {
            for (const idSet of this.groupMatchIndex.values()) {
                idSet.delete(id);
            }
        }
        for (const arr of this.groupEntriesCache.values()) {
            this.removeFromArray(arr, id);
        }
        for (const arr of this.searchCache.values()) {
            this.removeFromArray(arr, id);
        }
    }

    /** Subscribers notified after a PdfIndex refresh (association may have changed). */
    private pdfIndexListeners: (() => void)[] = [];
    onPdfIndexUpdated(cb: () => void): void {
        if (this.pdfIndexListeners.length === 0) {
            this.pdfIndex.setOnRefresh(() => {
                for (const l of this.pdfIndexListeners) l();
            });
        }
        this.pdfIndexListeners.push(cb);
    }

    async ensureOllamaPrompts(): Promise<void> {
        try {
            await ensureOllamaPromptsFile(this.app);
        } catch (e) {
            console.error('Failed to ensure ollama prompts:', e);
        }
    }

    getRootPath(): string {
        return this.app.vault.getRoot().path;
    }

    getPapersPath(): string {
        return this.paths.papers;
    }

    getNotesPath(): string {
        return this.paths.notes;
    }

    getEntriesPath(): string {
        return this.paths.entries;
    }

    getEntryPath(year: string | number | null | undefined, id: string): string {
        return this.paths.entryFile(year, id);
    }

    getDataPath(): string {
        return this.paths.data;
    }

    getConfigPath(): string {
        return this.paths.config;
    }

    async ensureDirectories(): Promise<void> {
        const dirs = [
            this.getPapersPath(),
            this.getEntriesPath(),
            this.getNotesPath(),
            this.getDataPath(),
            this.getConfigPath(),
        ];

        for (const dir of dirs) {
            if (!(await this.app.vault.adapter.exists(dir))) {
                await this.app.vault.createFolder(dir);
            }
        }
    }

    // ── Entry metadata & lazy loading ────────────────────────────────

    /**
     * Refresh lightweight metadata (ID + year + mtime) for ALL entry files using
     * vault.getFiles() — no disk I/O since Obsidian caches file stats.
     *
     * Expects entry files at entries/{year}/{id}.md (entries/_unknown/{id}.md when year is null).
     */
    refreshAllEntryMeta(): void {
        const entriesPath = this.getEntriesPath().replace(/^\/+/, '') + '/';
        const entryFiles = this.app.vault.getFiles().filter(
            (f: any) => f.path.startsWith(entriesPath) && f.path.endsWith('.md')
        );
        // Use a Map to deduplicate by ID (keep latest mtime if duplicate)
        const localMetaMap = new Map<string, { year: string | null; mtime: number }>();
        for (const f of entryFiles as any[]) {
            // Relative to the entries dir: {year}/{id}.md — exactly 2 segments
            const parts = f.path.slice(entriesPath.length).split('/');
            if (parts.length !== 2) continue;
            const id = parts[1].replace('.md', '');
            if (!id) continue;
            const yearStr = parts[0];
            const year = yearStr === '_unknown' ? null : yearStr;
            const mtime = f.stat?.mtime || 0;
            const existing = localMetaMap.get(id);
            if (existing === undefined || mtime > existing.mtime) {
                localMetaMap.set(id, { year, mtime });
            }
        }
        this.allEntryMeta = Array.from(localMetaMap.entries()).map(([id, { year, mtime }]) => ({ id, year, mtime }));
        this.metaMap = localMetaMap;
    }

    /**
     * Fallback: list entry files via vault.adapter (slower but always available).
     * Used when vault.getFiles() returns nothing unexpected at init time.
     *
     * `adapter.list()` is non-recursive, so we must list each year subdirectory
     * separately. Returns absolute paths in `entries/{year}/{id}.md` form.
     */
    private async _listEntryFilesAdapter(): Promise<string[]> {
        try {
            const entriesPath = this.getEntriesPath();
            if (!(await this.app.vault.adapter.exists(entriesPath))) return [];
            const result: string[] = [];
            const yearDirs = await this.app.vault.adapter.list(entriesPath);
            for (const dirPath of yearDirs.folders as string[]) {
                const yearFiles = await this.app.vault.adapter.list(dirPath);
                for (const f of yearFiles.files as string[]) {
                    if (f.endsWith('.md')) result.push(f);
                }
            }
            return result;
        } catch {
            return [];
        }
    }

    /** Ensure allEntryMeta is populated — uses vault.getFiles() first, falls back to adapter. */
    async ensureEntryMeta(): Promise<void> {
        if (this.allEntryMeta.length > 0) return;  // Already populated
        this.refreshAllEntryMeta();
        if (this.allEntryMeta.length === 0) {
            // vault.getFiles() may be empty during early init — try adapter as fallback
            const files = await this._listEntryFilesAdapter();
            if (files.length > 0) {
                // Deduplicate by ID, extracting year from entries/{year}/{id}.md
                const localMetaMap = new Map<string, { year: string | null; mtime: number }>();
                for (const f of files) {
                    const parts = f.split('/');
                    const id = parts.pop()?.replace('.md', '') || '';
                    if (!id) continue;
                    const yearStr = parts.pop() || '';
                    const year = yearStr === '_unknown' ? null : yearStr;
                    if (!localMetaMap.has(id)) {
                        localMetaMap.set(id, { year, mtime: 0 });
                    }
                }
                this.allEntryMeta = Array.from(localMetaMap.entries()).map(([id, { year, mtime }]) => ({ id, year, mtime }));
                this.metaMap = localMetaMap;
            }
        }
    }

    /** Reload a single entry from disk and update it in-place in the literature array */
    async reloadEntry(id: string): Promise<LiteratureEntry | null> {
        const meta = this.getEntryMetaById(id);
        if (!meta) return null;
        const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
        if (!entry) return null;
        const idx = this.literature.findIndex(l => l.id === id);
        if (idx !== -1) {
            this.literature[idx] = entry;
        } else {
            this.literature.push(entry);
        }
        this.groupEntryCache.set(id, entry);
        return entry;
    }

    /** Total number of entry files on disk */
    getTotalCount(): number {
        return this.allEntryMeta.length;
    }

    /** Load a specific set of entry IDs into memory (replaces literature[], deduplicates). */
    private async _loadByIds(metas: { id: string; year: string | null }[]): Promise<void> {
        // Deduplicate first, then load concurrently
        const uniqueMetas: { id: string; year: string | null }[] = [];
        const seen = new Set<string>();
        for (const m of metas) {
            if (!m.id || seen.has(m.id)) continue;
            seen.add(m.id);
            uniqueMetas.push(m);
        }

        if (uniqueMetas.length === 0) {
            this.literature = [];
            return;
        }

        const tasks = uniqueMetas.map(meta => async (): Promise<LiteratureEntry | null> => {
            try {
                const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, meta.id));
                if (!entry) return null;
                if (!this.isValidLiteratureEntry(entry)) {
                    console.warn(`[Literature] Skipping entry ${meta.id}: missing required fields`);
                    return null;
                }
                this.groupEntryCache.set(meta.id, entry);
                return entry;
            } catch (e) {
                console.error(`[Literature] Failed to load entry ${meta.id}:`, e);
                return null;
            }
        });

        const raw = await this._withConcurrency(tasks, LiteratureStorage.LOAD_CONCURRENCY);
        this.literature = raw.filter((e): e is LiteratureEntry => e !== null);
    }

    private isValidLiteratureEntry(entry: LiteratureEntry): boolean {
        return entry.title.trim() !== '' &&
               entry.authors.length > 0 &&
               entry.year !== null && entry.year !== undefined &&
               typeof entry.journal === 'string' &&
               typeof entry.abstract === 'string';
    }

    /** mtime snapshot of the latest load — skips redundant reloads on re-render. */
    private latestMtime = new Map<string, number>();

    /** Load the latest `count` entries by file modification time. */
    async loadLatestEntries(count: number): Promise<void> {
        await this.ensureEntryMeta();
        const sorted = [...this.allEntryMeta].sort((a, b) => b.mtime - a.mtime);
        const metas = sorted.slice(0, count);
        // Incremental: skip the reload when the same selection is already in
        // memory with unchanged mtimes (re-renders from layout/keyword changes
        // hit this). mtime updates flow in via handleEntryModified/refreshAllEntryMeta.
        if (this.literature.length === metas.length
            && metas.every(m => this.latestMtime.get(m.id) === m.mtime)) {
            this.isFullLoaded = false;
            return;
        }
        console.log(`[Literature] Loading latest ${metas.length} entries (of ${this.allEntryMeta.length} total)`);
        await this._loadByIds(metas.map(m => ({ id: m.id, year: m.year })));
        this.latestMtime = new Map(metas.map(m => [m.id, m.mtime]));
        this.isFullLoaded = false;
        // No pdfIndex rebuild here: the persisted association already covers
        // the whole library, and a rebuild with only 200 loaded entries would
        // drop legacy associations of unloaded entries.
    }

    /**
     * Ensure ALL entries are loaded into literature[].
     * Called lazily when group matching or other operations need the full set.
     */
    async ensureFullLoaded(): Promise<void> {
        if (this.isFullLoaded) return;
        await this.ensureEntryMeta();
        const metas = this.allEntryMeta.map(e => ({ id: e.id, year: e.year }));
        console.log(`[Literature] Loading ALL ${metas.length} entries (was partial)`);
        await this._loadByIds(metas);
        this.isFullLoaded = true;
        await this.rebuildPdfIndex();
    }

    /** Rebuild the in-memory literature list — now loads only the latest 200 (full set is lazy). */
    async loadLiteratureFromEntries(): Promise<void> {
        try {
            const entriesPath = this.getEntriesPath();
            if (!(await this.app.vault.adapter.exists(entriesPath))) return;

            await this.ensureEntryMeta();
            const totalCount = this.allEntryMeta.length;
            console.log(`[Literature] Found ${totalCount} entry files`);

            if (totalCount === 0) {
                this.literature = [];
                this.isFullLoaded = false;
                return;
            }

            await this.loadLatestEntries(200);
        } catch (e) {
            console.error('[Literature] Failed to scan entries directory:', e);
            this.literature = [];
            this.isFullLoaded = false;
        }
    }

    getGroupsFilePath(): string {
        return this.paths.groupsFile();
    }

    getTagsFilePath(): string {
        return this.paths.tagsFile();
    }

    getViewsFilePath(): string {
        return this.paths.viewsFile();
    }

    getSettingsFilePath(): string {
        return this.paths.settingsFile();
    }

    async loadGroups(): Promise<void> {
        try {
            this.groups = await ensureGroupsFile(this.app);
            await this.repairGroups();
        } catch (e) {
            console.error('Failed to load groups:', e);
            this.groups = [];
        }
    }

    async saveGroups(): Promise<void> {
        this.groupEntriesCache.clear();
        // The index is a projection of the *current* group definitions, so drop it
        // rather than leave a stale one that later searches would keep returning.
        this.groupMatchIndex = null;
        this.groupIndexDirty = true;
        this.groupIndexGeneration++;
        this.searchCache.clear();
        try {
            const filePath = this.getGroupsFilePath();
            await this.app.vault.adapter.write(filePath, JSON.stringify({ groups: this.groups }, null, 2));
        } catch (e) {
            console.error('Failed to save groups:', e);
        }
    }

    async loadTags(): Promise<void> {
        try {
            this.tags = await ensureTagsFile(this.app);
        } catch (e) {
            console.error('Failed to load tags:', e);
            this.tags = [];
        }
    }

    async saveTags(): Promise<void> {
        try {
            const filePath = this.getTagsFilePath();
            await this.app.vault.adapter.write(filePath, JSON.stringify({ tags: this.tags }, null, 2));
        } catch (e) {
            console.error('Failed to save tags:', e);
        }
    }

    async addLiterature(entry: NewLiteratureInput | Partial<LiteratureEntry>): Promise<LiteratureEntry> {
        const now = new Date().toISOString();
        const id = generateId(
            entry.authors || [],
            entry.year || null,
            entry.doi || null,
            entry.pmid || null,
            entry.pages || ''
        );

        const literature: LiteratureEntry = {
            id: id,
            title: entry.title || '',
            authors: entry.authors || [],
            year: entry.year || null,
            journal: entry.journal || '',
            journalFull: entry.journalFull || '',
            volume: entry.volume || '',
            issue: entry.issue || '',
            pages: entry.pages || '',
            doi: entry.doi || null,
            pmid: entry.pmid || null,
            institution: entry.institution || '',
            issn: entry.issn || '',
            abstract: entry.abstract || '',
            keywords: entry.keywords || [],
            pubtype: entry.pubtype || [],
            url: entry.url || '',
            fund: entry.fund || '',
        };

        this.literature.push(literature);

        // Ensure the year-based subdirectory exists before writing
        const yearDir = this.paths.entryYearDir(literature.year);
        if (!(await this.app.vault.adapter.exists(yearDir))) {
            await this.app.vault.createFolder(yearDir);
        }

        const yearStr = literature.year?.toString() ?? null;
        const mtime = Date.now();
        // Keep allEntryMeta AND metaMap in sync — getEntryMetaById (used by
        // group/slug/ID queries) only reads metaMap, so a missing entry here
        // would make freshly imported literature unreachable until a later
        // refreshAllEntryMeta call.
        this.allEntryMeta.push({ id, year: yearStr, mtime });
        this.metaMap.set(id, { year: yearStr, mtime });
        this.markSessionModified(id);
        // Incremental cache maintenance: evaluate the new entry against every
        // cached group/search query in memory — no wholesale invalidation, no rg.
        this.groupEntryCache.set(id, literature);
        this.updateCachesForEntry(literature);
        await this.markdown.saveLiterature(this.paths.entryFile(literature.year, id), literature);
        await this.requestPdfIndexRebuild(true);

        return literature;
    }

    async updateLiterature(id: string, updates: Partial<LiteratureEntry>): Promise<LiteratureEntry | null> {
        const index = this.literature.findIndex(l => l.id === id);
        if (index === -1) return null;

        const oldEntry = this.literature[index];
        const oldYear = oldEntry.year;
        this.markSessionModified(id);

        this.literature[index] = {
            ...oldEntry,
            ...updates
        };

        const newEntry = this.literature[index];
        const newYear = newEntry.year;

        // If the year changed, ensure the new year directory exists
        // and delete the old entry file before writing the new one.
        if (oldYear !== newYear) {
            const newYearDir = this.paths.entryYearDir(newYear);
            if (!(await this.app.vault.adapter.exists(newYearDir))) {
                await this.app.vault.createFolder(newYearDir);
            }
            // Remove old file (ignore if it doesn't exist)
            await this.markdown.deleteLiterature(this.paths.entryFile(oldYear, id));

            // Update year in allEntryMeta + metaMap
            const newYearStr = newEntry.year?.toString() ?? null;
            const meta = this.getEntryMetaById(id);
            if (meta) meta.year = newYearStr;
            const arrIdx = this.allEntryMeta.findIndex(m => m.id === id);
            if (arrIdx !== -1) this.allEntryMeta[arrIdx].year = newYearStr;
        }

        // Incremental cache maintenance: drop the stale membership of the old
        // content, then re-evaluate the updated entry in memory.
        this.groupEntryCache.set(id, newEntry);
        this.updateCachesForEntry(newEntry);
        await this.markdown.saveLiterature(this.paths.entryFile(newYear, id), newEntry);
        await this.requestPdfIndexRebuild(true);
        return newEntry;
    }

    /**
     * Persist the star rank (0–5) of one entry, mutating it in place.
     *
     * Deliberately leaner than updateLiterature: the star widget writes on
     * every click, while rank affects neither the entry path, the group
     * matching nor the PDF index — those extra passes would be pure
     * overhead. Mutating in place (rather than replacing the object) is what
     * lets the view and the table — which hold references to this very
     * object — show the new stars without a re-render.
     */
    async setRank(id: string, rank: number): Promise<LiteratureEntry | null> {
        // Entries outside the loaded window (lazy load) are pulled in first.
        const entry = this.literature.find(l => l.id === id) ?? await this.reloadEntry(id);
        if (!entry) return null;

        entry.rank = Math.max(0, Math.min(MAX_LITERATURE_RANK, Math.round(rank)));
        this.markSessionModified(id);
        this.groupEntryCache.set(id, entry);
        await this.markdown.saveLiterature(this.paths.entryFile(entry.year, id), entry);
        return entry;
    }

    async deleteLiterature(id: string): Promise<boolean> {
        // Try in-memory cache first; fall back to allEntryMeta + disk load
        let entry = this.literature.find(l => l.id === id);
        if (!entry) {
            const meta = this.getEntryMetaById(id);
            if (!meta) return false;
            const loaded = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
            if (!loaded) return false;
            entry = loaded;
        }

        const pdfFiles = await this.getPdfFiles(id, entry);
        if (pdfFiles.length > 0) {
            return false;
        }

        const dataFiles = await this.getDataFolderFiles(id);
        if (dataFiles.length > 0) {
            return false;
        }

        // Remove from in-memory cache if present
        const idx = this.literature.findIndex(l => l.id === id);
        if (idx !== -1) {
            this.literature.splice(idx, 1);
        }
        this.allEntryMeta = this.allEntryMeta.filter(m => m.id !== id);
        this.sessionModifiedIds.delete(id);
        this.rebuildMetaMap();
        this.groupEntryCache.delete(id);
        // Incremental cache maintenance: drop the id from every cached set/array.
        this.removeEntryFromCaches(id);
        await this.markdown.deleteLiterature(this.paths.entryFile(entry.year, id));
        await this.requestPdfIndexRebuild(true);
        return true;
    }

    /**
     * Handle a vault 'modify' event for entry files.
     * Extracts the year from the file path (entries/{year}/{id}.md),
     * updates allEntryMeta, reloads the entry, and refreshes caches
     * incrementally with the new content (no wholesale invalidation, no rg).
     */
    async handleEntryModified(file: any): Promise<void> {
        if (!file.path.startsWith(this.getEntriesPath())) return;
        const id = file.name?.replace('.md', '');
        if (!id || !file.stat) return;

        // Extract year from entries/{year}/{id}.md
        const parts = file.path.split('/');
        const yearStr = parts.length >= 3 ? parts[parts.length - 2] : null;
        const year = (yearStr && yearStr !== '_unknown') ? yearStr : null;

        const existing = this.getEntryMetaById(id);
        if (existing) {
            existing.mtime = file.stat.mtime;
            if (year) existing.year = year;
            // Sync the array entry too
            const arrItem = this.allEntryMeta.find(m => m.id === id);
            if (arrItem) {
                arrItem.mtime = file.stat.mtime;
                if (year) arrItem.year = year;
            }
        } else {
            this.allEntryMeta.push({ id, year, mtime: file.stat.mtime });
            this.metaMap.set(id, { year, mtime: file.stat.mtime });
        }

        // Reload the entry (1 file read even when it was outside the loaded
        // window), then refresh caches incrementally with the new content.
        const wasInMemory = this.isFullLoaded || this.literature.some(l => l.id === id);
        const reloaded = await this.reloadEntry(id);
        if (reloaded) {
            this.updateCachesForEntry(reloaded);
        } else {
            // Could not be loaded (e.g. file removed) — drop it from caches.
            this.removeEntryFromCaches(id);
        }
        if (!wasInMemory) {
            // Preserve the original window refresh for edits outside the window.
            await this.loadLatestEntries(200);
        }
    }

    getLiteratureById(id: string): LiteratureEntry | undefined {
        return this.literature.find(l => l.id === id);
    }

    /** Find a literature entry by PMID in the in-memory cache */
    findByPmid(pmid: string): LiteratureEntry | undefined {
        if (!pmid) return undefined;
        return this.literature.find(l => l.pmid === pmid);
    }

    /** Find a literature entry by DOI in the in-memory cache */
    findByDoi(doi: string): LiteratureEntry | undefined {
        if (!doi) return undefined;
        return this.literature.find(l => l.doi === doi);
    }

    getAllLiterature(): LiteratureEntry[] {
        return this.literature;
    }

    getGroups(): LiteratureGroup[] {
        return this.groups;
    }

    /** Return direct children of a given parent group */
    getChildren(parentId: string): LiteratureGroup[] {
        return this.groups.filter(g => g.parentId === parentId);
    }

    /**
     * For a sub-group, combine parent keywords + own keywords (intersection logic).
     * For a top-level group, return the group as-is.
     * Returns null if the group ID is not found.
     */
    getEffectiveGroup(groupId: string): LiteratureGroup | null {
        const group = this.groups.find(g => g.id === groupId);
        if (!group) return null;
        if (!group.parentId) return group;
        const parent = this.groups.find(g => g.id === group.parentId);
        if (!parent) return group;
        return {
            ...group,
            keywords: [...parent.keywords, ...group.keywords],
        };
    }

    /**
     * Get matched groups for display: sub-groups use effective (parent+child) keywords
     * and are shown as "Parent: Child". Parent is not shown separately when a child matches.
     */
    getDisplayGroups(entry: LiteratureEntry): { group: LiteratureGroup; displayName: string; color: string }[] {
        const result: { group: LiteratureGroup; displayName: string; color: string }[] = [];
        const topGroups = this.groups.filter(g => !g.parentId);
        const childMap = new Map<string, LiteratureGroup[]>();
        for (const g of this.groups) {
            if (g.parentId) {
                const arr = childMap.get(g.parentId) || [];
                arr.push(g);
                childMap.set(g.parentId, arr);
            }
        }

        for (const parent of topGroups) {
            const children = childMap.get(parent.id) || [];
            let childMatched: LiteratureGroup | null = null;

            for (const child of children) {
                const effective: LiteratureGroup = {
                    ...child,
                    keywords: [...parent.keywords, ...child.keywords],
                };
                // child.id is indexed with effective keywords (parent + child)
                if (this.groupMatchesSync(child.id, entry, effective)) {
                    childMatched = child;
                    break;
                }
            }

            if (childMatched) {
                result.push({
                    group: childMatched,
                    displayName: `${parent.name}: ${childMatched.name}`,
                    color: childMatched.color || parent.color,
                });
            } else if (this.groupMatchesSync(parent.id, entry, parent)) {
                result.push({
                    group: parent,
                    displayName: parent.name,
                    color: parent.color,
                });
            }
        }

        return result;
    }

    /**
     * Synchronous group-membership check. Queries the prebuilt groupMatchIndex
     * when available; otherwise falls back to in-memory JS RegExp matching
     * against `fallbackGroup`. Keeps the table sort comparator and the
     * detail/canvas renderers synchronous.
     */
    private groupMatchesSync(groupId: string, entry: LiteratureEntry, fallbackGroup: LiteratureGroup): boolean {
        if (this.groupMatchIndex) {
            return this.groupMatchIndex.get(groupId)?.has(entry.id) === true;
        }
        return matchGroups(entry, [fallbackGroup]).length > 0;
    }

    /**
     * Synchronous lookup of all groups an entry belongs to, via the index.
     * Falls back to matchGroups when the index is not yet built.
     */
    getMatchedGroupsSync(entry: LiteratureEntry): LiteratureGroup[] {
        if (this.groupMatchIndex) {
            return this.groups.filter(g => this.groupMatchIndex!.get(g.id)?.has(entry.id) === true);
        }
        return matchGroups(entry, this.groups);
    }

    /**
     * Ensure the group-match index is built and ready for synchronous queries.
     * Idempotent and concurrency-safe: parallel callers share one build.
     */
    async ensureGroupIndexReady(): Promise<void> {
        if (!this.groupIndexDirty && this.groupMatchIndex) return;
        if (this.groupIndexPromise) return this.groupIndexPromise;
        this.groupIndexPromise = this.buildGroupMatchIndex().finally(() => {
            this.groupIndexPromise = null;
        });
        return this.groupIndexPromise;
    }

    /**
     * Build the reverse group-match index. For each group (sub-groups use
     * effective parent+child keywords), when any keyword contains regex and rg
     * is available, force the rg path (OR pre-filter over entries dir → load
     * entry → matchGroups re-eval). Otherwise match in memory. rg-unavailable
     * falls back to in-memory JS RegExp (regex still works, just not via rg).
     */
    private async buildGroupMatchIndex(): Promise<void> {
        const index = new Map<string, Set<string>>();
        const generation = this.groupIndexGeneration;
        if (this.groups.length === 0) {
            this.groupMatchIndex = index;
            this.groupIndexDirty = false;
            return;
        }

        const adapter = this.app.vault.adapter as any;
        const vaultFsPath: string = adapter.getBasePath?.() || adapter.basePath || '';
        const isRgAvailable = vaultFsPath ? await this.rgSearcher.isAvailable() : false;
        const entriesDir = vaultFsPath ? require('path').join(vaultFsPath, this.paths.entries) : '';

        for (const group of this.groups) {
            // Sub-groups use effective keywords (parent + own, AND semantics).
            let keywords = group.keywords;
            if (group.parentId) {
                const parent = this.groups.find(g => g.id === group.parentId);
                if (parent) keywords = [...parent.keywords, ...group.keywords];
            }
            const idSet = new Set<string>();
            const effectiveGroup: LiteratureGroup = { ...group, keywords };

            if (isRgAvailable && entriesDir) {
                // rg path (regex and plain keywords alike): collect leaf
                // keywords, OR pre-filter, then re-eval with matchGroups.
                // No full library load — only files rg hit are read.
                const leafKeywords: string[] = [];
                for (const kwExpr of keywords) {
                    const node = parseQuery(kwExpr);
                    if (node) leafKeywords.push(...extractAllKeywords(node));
                }
                if (leafKeywords.length > 0) {
                    const matchedFiles = await this.rgSearcher.searchFiles(leafKeywords, entriesDir);
                    const seen = new Set<string>();
                    const fileMetas: { id: string; year: number | null }[] = [];
                    for (const file of matchedFiles) {
                        const parts = file.split('/');
                        const fileName = parts.pop() || '';
                        if (!fileName.endsWith('.md')) continue;
                        const id = fileName.replace(/\.md$/, '');
                        if (seen.has(id)) continue;
                        seen.add(id);
                        const yearStr = parts.pop() || '';
                        let year: number | null = null;
                        if (yearStr && yearStr !== '_unknown') {
                            const yearNum = parseInt(yearStr, 10);
                            if (!isNaN(yearNum)) year = yearNum;
                        }
                        fileMetas.push({ id, year });
                    }

                    // Concurrent load + evaluate
                    const loadTasks = fileMetas.map(({ id, year }) => async (): Promise<LiteratureEntry | null> => {
                        const cached = this.literature.find(l => l.id === id) || this.groupEntryCache.get(id);
                        if (cached) return cached;
                        const loaded = await this.markdown.loadLiterature(this.paths.entryFile(year, id));
                        if (loaded) this.cacheGroupEntry(id, loaded);
                        return loaded;
                    });
                    const loaded = await this._withConcurrency(loadTasks, LiteratureStorage.GROUP_CONCURRENCY);
                    for (const entry of loaded) {
                        if (entry && matchGroups(entry, [effectiveGroup]).length > 0) {
                            idSet.add(entry.id);
                        }
                    }
                }
            } else {
                // Fallback: rg unavailable or path unresolvable — load
                // everything into memory and match (large-vault worst case).
                if (!this.isFullLoaded) {
                    await this.ensureFullLoaded();
                }
                for (const entry of this.literature) {
                    if (matchGroups(entry, [effectiveGroup]).length > 0) {
                        idSet.add(entry.id);
                    }
                }
            }
            index.set(group.id, idSet);
        }

        // Groups were edited while this build was running: the id sets mix old and
        // new definitions, so discard them and stay dirty for the next build.
        if (generation !== this.groupIndexGeneration) {
            console.debug('[Literature] buildGroupMatchIndex: superseded by a group edit, result dropped');
            this.groupIndexDirty = true;
            return;
        }

        this.groupMatchIndex = index;
        this.groupIndexDirty = false;
        console.debug(`[Literature] buildGroupMatchIndex: ${index.size} groups indexed, rgAvailable=${isRgAvailable}`);
    }

    /**
     * Generate a unique group ID from a name, avoiding collisions with existing IDs.
     * Unicode letters/digits are preserved, so CJK names keep a readable ID
     * ("碳汇" → "碳汇"); the fallback below keeps the ID non-empty for names that
     * reduce to nothing (e.g. "★★★"), which would otherwise collide.
     * @param excludeId - If set, this ID is excluded from collision checks (self-comparison during migration).
     */
    generateUniqueGroupId(name: string, excludeId?: string): string {
        const baseId = name.toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '') || 'group';
        const existingIds = new Set(this.groups.map(g => g.id));
        if (excludeId) existingIds.delete(excludeId);
        if (!existingIds.has(baseId)) return baseId;
        let counter = 2;
        while (existingIds.has(`${baseId}-${counter}`)) {
            counter++;
        }
        return `${baseId}-${counter}`;
    }

    /**
     * Repair group data on load — legacy IDs and an invalid parent chain. Both
     * only ever trigger on hand-edited or historically-broken files; the UI
     * never produces either shape. Written back only when something changed.
     */
    private async repairGroups(): Promise<void> {
        const idsRepaired = this.migrateLegacyGroupIds();
        const hierarchyRepaired = this.normalizeGroupHierarchy();
        if (idsRepaired || hierarchyRepaired) {
            await this.saveGroups();
        }
    }

    /**
     * One-time repair for legacy group IDs. The old generator stripped every
     * non-ASCII character, so CJK names produced an empty ID and then "-2",
     * "-3", ... An empty ID also shadowed the "no parent" option in the parent
     * dropdown (it was keyed by ''), which is why that option showed a group
     * name instead. Only those exact shapes are rewritten — DEFAULT_GROUPS
     * (ml/dm/review) and hand-edited IDs are left alone.
     *
     * IDs are reassigned in place so that uniqueness sees the already-updated
     * array; `parentId` is remapped afterwards, once `idMap` is complete.
     * @returns whether anything changed
     */
    private migrateLegacyGroupIds(): boolean {
        const isLegacyId = (id: string) => id === '' || /^-\d+$/.test(id);
        if (!this.groups.some(g => isLegacyId(g.id))) return false;

        const idMap = new Map<string, string>();
        for (const group of this.groups) {
            if (!isLegacyId(group.id)) continue;
            const oldId = group.id;
            const newId = this.generateUniqueGroupId(group.name, oldId);
            if (newId === oldId) continue;
            group.id = newId;
            idMap.set(oldId, newId);
        }
        // Remap children last: an empty parentId is a real reference here
        // (a sub-group created while its parent still had the legacy empty ID),
        // so it must not be skipped by a truthiness check.
        for (const group of this.groups) {
            if (group.parentId !== undefined && idMap.has(group.parentId)) {
                group.parentId = idMap.get(group.parentId);
            }
        }

        if (idMap.size === 0) return false;
        console.debug('[Literature] migrated legacy group ids:', [...idMap.entries()].map(([o, n]) => `${o || '(empty)'}→${n}`).join(', '));
        return true;
    }

    /**
     * Enforce the two-level structure at the data layer: a parent must exist,
     * must be a top-level group itself and must not be the group's own id.
     * Everything else — a dangling reference to a deleted group, a third
     * level, a self/cyclic link — is flattened to top-level. This keeps the
     * one-level-up assumptions in getEffectiveGroup / buildGroupMatchIndex /
     * getDisplayGroups sound, and keeps the group reachable in the sidebar
     * (a group with a parentId is only rendered under that parent).
     * @returns whether anything changed
     */
    private normalizeGroupHierarchy(): boolean {
        const byId = new Map(this.groups.map(g => [g.id, g]));
        let changed = false;
        for (const group of this.groups) {
            const parentId = group.parentId;
            if (parentId === undefined) continue;
            if (parentId === '') {
                // '' is falsy everywhere else (i.e. already read as top-level)
                delete group.parentId;
                changed = true;
                continue;
            }
            const parent = byId.get(parentId);
            if (!parent || parent === group || parent.parentId !== undefined) {
                delete group.parentId;
                changed = true;
            }
        }
        if (changed) {
            console.debug('[Literature] normalized invalid group parents to top-level');
        }
        return changed;
    }

    addGroup(group: LiteratureGroup): void {
        this.groups.push(group);
    }

    removeGroup(groupId: string): void {
        // Remove the group itself and all its children (sub-groups)
        const idsToRemove = new Set<string>([groupId]);
        this.groups.forEach(g => {
            if (g.parentId === groupId) idsToRemove.add(g.id);
        });
        this.groups = this.groups.filter(g => !idsToRemove.has(g.id));
    }

    setRgPath(path: string): void {
        this.settings.rgPath = path;
        this.rgSearcher.setRgPath(path);
    }

    async searchLiterature(query: string, scope: SearchScope = 'all'): Promise<LiteratureEntry[]> {
        if (!query?.trim()) return this.literature;

        // Scope participates in the cache key so switching the dropdown never
        // serves a result computed for a different scope.
        const cacheKey = `${scope}:${query.trim()}`;
        const cached = this.searchCache.get(cacheKey);
        if (cached) return cached;

        const totalCount = this.allEntryMeta.length;
        console.debug(`[Literature] searchLiterature: query="${query}", scope=${scope}, totalCount=${totalCount}, isFullLoaded=${this.isFullLoaded}`);

        // ── Fast path: check if query matches a literature ID pattern ──
        // Only meaningful for the 'all' scope — IDs live in the entry md file.
        const idInfo = scope === 'all' ? detectLiteratureId(query.trim()) : null;
        if (idInfo) {
            console.debug(`[Literature] search: detected ${idInfo.type} pattern, using fast ID lookup`);
            
            if (idInfo.type === 'id') {
                // For exact ID match, we can use metadata only (no need to load full entries)
                await this.ensureEntryMeta();
                const metaOnly = this.getEntryMetaById(idInfo.value);
                if (metaOnly) {
                    // Load the full entry for this ID
                    const entryId = idInfo.value;
                    if (!this.isFullLoaded) {
                        const entry = await this.markdown.loadLiterature(
                            this.paths.entryFile(metaOnly.year, entryId)
                        );
                        if (entry) {
                            const results = [entry];
                            this.searchCache.set(cacheKey, results);
                            return results;
                        }
                    } else {
                        const entry = this.literature.find(e => e.id === entryId);
                        if (entry) {
                            const results = [entry];
                            this.searchCache.set(cacheKey, results);
                            return results;
                        }
                    }
                }
                this.searchCache.set(cacheKey, []);
                return [];
            } else {
                // For PMID/DOI match, we need full entries
                if (!this.isFullLoaded) {
                    await this.ensureFullLoaded();
                }
                const matched = findEntryById(this.literature, idInfo);
                const results = matched ? [matched] : [];
                this.searchCache.set(cacheKey, results);
                return results;
            }
        }

        let results: LiteratureEntry[];

        const hasRegex = queryHasRegex(query.trim());

        // Small vault without regex: load into memory and search.
        // When the query contains regex, force the rg path regardless of vault
        // size (rg's regex engine + two-stage re-eval), falling back to
        // in-memory when rg is unavailable.
        if (totalCount < 5000 && !hasRegex) {
            console.debug('[Literature] search: small vault, using in-memory search');
            if (!this.isFullLoaded) {
                await this.ensureFullLoaded();
            }
            results = this.searchLiteratureInMemory(query.trim(), scope);
        } else {
            // Large vault, or regex query: prefer ripgrep
            const isRgAvailable = await this.rgSearcher.isAvailable();
            console.debug(`[Literature] search: large/regex vault, rgAvailable=${isRgAvailable}, isFullLoaded=${this.isFullLoaded}, hasRegex=${hasRegex}`);
            if (isRgAvailable && (!this.isFullLoaded || hasRegex)) {
                results = await this.searchLiteratureWithRg(query.trim(), scope);
            } else if (isRgAvailable && this.isFullLoaded) {
                console.debug('[Literature] search: data already in memory from previous operation, using in-memory');
                results = this.searchLiteratureInMemory(query.trim(), scope);
            } else {
                // Fallback: ripgrep unavailable — load everything and search in memory
                console.debug('[Literature] search: rg unavailable, falling back to in-memory');
                if (!this.isFullLoaded) {
                    await this.ensureFullLoaded();
                }
                results = this.searchLiteratureInMemory(query.trim(), scope);
            }
        }

        this.searchCache.set(cacheKey, results);
        return results;
    }

    private async searchLiteratureWithRg(query: string, scope: SearchScope = 'all'): Promise<LiteratureEntry[]> {
        const entriesPath = this.getEntriesPath();

        // Resolve the vault's absolute filesystem path from the adapter.
        // On Obsidian Desktop, adapter is FileSystemAdapter; on Mobile it is not.
        const adapter = this.app.vault.adapter as any;
        const vaultFsPath: string = adapter.getBasePath?.() || adapter.basePath || '';
        if (!vaultFsPath) {
            console.warn('[Literature] searchWithRg: cannot resolve vault filesystem path, falling back to in-memory');
            if (!this.isFullLoaded) {
                await this.ensureFullLoaded();
            }
            return this.searchLiteratureInMemory(query, scope);
        }

        const fullEntriesPath = require('path').join(vaultFsPath, entriesPath);
        console.debug(`[Literature] searchWithRg: query="${query}", scope=${scope}, entriesDir="${fullEntriesPath}"`);

        // Parse the boolean expression — all leaf keywords are passed to rg (OR),
        // then the full AST is re-evaluated in memory to eliminate false positives.
        const node = parseQuery(query);
        const allKeywords = node ? extractAllKeywords(node) : [query.trim()];
        console.debug(`[Literature] searchWithRg: parsed AST (${(allKeywords || []).length} keywords): ${allKeywords?.join(', ')}`);

        // rg pre-filters on the WHOLE file (rg cannot target one multi-line
        // frontmatter field reliably); field precision comes from the
        // scoped re-evaluation below.
        const matchedFiles = await this.rgSearcher.searchFiles(allKeywords || [query.trim()], fullEntriesPath);
        console.debug(`[Literature] searchWithRg: rg returned ${matchedFiles.length} files`);

        if (matchedFiles.length === 0) return [];

        const results: LiteratureEntry[] = [];
        const seen = new Set<string>();

        for (const file of matchedFiles) {
            const parts = file.split('/');
            const fileName = parts.pop() || '';
            const yearStr = parts.pop() || '';

            if (!fileName.endsWith('.md')) continue;

            const id = fileName.replace('.md', '');

            let year: number | null = null;
            if (yearStr && yearStr !== '_unknown') {
                const yearNum = parseInt(yearStr, 10);
                if (!isNaN(yearNum)) {
                    year = yearNum;
                }
            }

            if (seen.has(id)) continue;
            seen.add(id);

            // Try cache first — avoid disk I/O if already in memory
            const cached = this.literature.find(l => l.id === id);
            if (cached) {
                // Re-evaluate full AST against the scoped field text — rg only did OR across keywords
                if (node && !evaluateScopedQuery(node, cached, scope)) continue;
                results.push(cached);
                continue;
            }

            const entryPath = this.paths.entryFile(year, id);
            const entry = await this.markdown.loadLiterature(entryPath);
            if (entry) {
                // Re-evaluate full AST
                if (node && !evaluateScopedQuery(node, entry, scope)) continue;
                results.push(entry);
            }
        }

        console.debug(`[Literature] searchWithRg: returning ${results.length} results`);
        return results;
    }

    /**
     * Search ONLY the reading-note files (kind='notes',
     * notes/{id}@notes-{n}.md plus the legacy notes/{id}@notes.md) or ONLY the
     * OCR full-text files (kind='ocr', notes/{id}@ocr.md) under notes/.
     * Returns the literature entries whose corresponding file matches the
     * query; an entry with several notes matches when ANY one note matches.
     * Same boolean-query semantics as searchLiterature: rg OR pre-filter
     * (kind-specific glob), then full AST re-evaluation per file. Falls back
     * to an adapter directory scan when rg is unavailable.
     */
    async searchNoteFiles(query: string, kind: 'notes' | 'ocr'): Promise<LiteratureEntry[]> {
        if (!query?.trim()) return [];
        const node = parseQuery(query);
        if (!node) return [];

        const adapter = this.app.vault.adapter as any;
        const vaultFsPath: string = adapter.getBasePath?.() || adapter.basePath || '';
        const rgAvailable = vaultFsPath ? await this.rgSearcher.isAvailable() : false;

        let ids: string[];
        if (rgAvailable) {
            // rg OR pre-filter over the notes directory, restricted to the
            // file kind so notes/full-text scopes never leak into each other.
            // '*@notes*.md' covers both the numbered and the legacy names;
            // names it over-matches are dropped by the id parse below.
            const fullNotesPath = require('path').join(vaultFsPath, this.paths.notes);
            const glob = kind === 'notes' ? '*@notes*.md' : '*@ocr.md';
            const files = await this.rgSearcher.searchFiles(extractAllKeywords(node), fullNotesPath, { caseInsensitive: true, glob });
            ids = files.map(f => this._idFromNoteFileName(f.split('/').pop() || '')).filter(Boolean) as string[];
        } else {
            // Fallback: full adapter scan of notes/ filtered by kind (works without rg)
            ids = await this._listNoteFileIds(kind);
        }
        return this._loadAndEvaluateNoteIds(ids, node, kind);
    }

    /** Map a notes file name back to its entry id: 'xxx@notes-1.md'/'xxx@notes.md'/'xxx@ocr.md' → 'xxx'; other names → null. */
    private _idFromNoteFileName(name: string): string | null {
        return LiteraturePaths.noteIdFromFileName(name);
    }

    /** List note-file ids under notes/ via the adapter (fallback when rg is unavailable). */
    private async _listNoteFileIds(kind?: 'notes' | 'ocr'): Promise<string[]> {
        try {
            if (!(await this.app.vault.adapter.exists(this.paths.notes))) return [];
            const res = await this.app.vault.adapter.list(this.paths.notes);
            return (res.files as string[]).map(f => f.split('/').pop() || '').filter(name => {
                if (kind === 'notes') return LiteraturePaths.isNoteFileName(name);
                if (kind === 'ocr') return name.endsWith('@ocr.md');
                return LiteraturePaths.isNoteFileName(name) || name.endsWith('@ocr.md');
            }).map(name => this._idFromNoteFileName(name)).filter(Boolean) as string[];
        } catch {
            return [];
        }
    }

    /**
     * Dedupe ids → load entries (memory cache first, skip when no meta) →
     * re-evaluate the AST against the single file's text (notes or OCR,
     * per kind) to drop OR pre-filter misses.
     * Loading is concurrent; note-text evaluation stays sequential (fast in-memory).
     */
    private async _loadAndEvaluateNoteIds(ids: string[], node: QueryNode, kind: 'notes' | 'ocr'): Promise<LiteratureEntry[]> {
        const seen = new Set<string>();
        const uniqueIds: string[] = [];
        for (const id of ids) {
            if (seen.has(id)) continue;
            seen.add(id);
            uniqueIds.push(id);
        }

        // Phase 1: load entries concurrently (cache hits are free)
        const tasks = uniqueIds.map(id => async (): Promise<LiteratureEntry | null> => {
            const cached = this.literature.find(l => l.id === id);
            if (cached) return cached;
            const meta = this.getEntryMetaById(id);
            if (!meta) return null;
            const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
            if (entry) this.groupEntryCache.set(id, entry);
            return entry;
        });

        const loaded = await this._withConcurrency(tasks, LiteratureStorage.SEARCH_CONCURRENCY);

        // Phase 2: re-evaluate the file text sequentially (fast, in-memory).
        // Every note of an entry is evaluated on its own, so 'a and b' only
        // matches when one single note contains both — never across two notes.
        const noteIndex = kind === 'notes' ? this.noteFileIndex() : null;
        const results: LiteratureEntry[] = [];
        for (const entry of loaded) {
            if (!entry) continue;
            const paths = noteIndex
                ? (noteIndex.get(entry.id) ?? []).map(e => e.path)
                : [this.paths.ocrTextFile(entry.id)];
            let hit = false;
            for (const path of paths) {
                if (evaluateQuery(node, await this._readPathText(path))) {
                    hit = true;
                    break;
                }
            }
            if (!hit) continue;
            results.push(entry);
        }
        return results;
    }

    /** Read a file under notes/ by vault-relative path ('' when missing or unreadable). */
    private async _readPathText(path: string): Promise<string> {
        const adapter = this.app.vault.adapter as any;
        try {
            if (await adapter.exists(path)) return (await adapter.read(path)) || '';
        } catch (e) {
            console.warn(`[Literature] Failed to read ${path}:`, e);
        }
        return '';
    }

    private searchLiteratureInMemory(query: string, scope: SearchScope = 'all'): LiteratureEntry[] {
        const node = parseQuery(query);
        if (!node) return this.literature;
        return this.literature.filter(l => evaluateScopedQuery(node, l, scope));
    }

    /**
     * Use ripgrep to find entries whose file content matches ALL keywords of a group (AND logic).
     * Searches sequentially, intersecting results keyword by keyword.
     * Falls back to in-memory search when rg is unavailable or vault is small.
     */
    async searchGroupEntries(group: LiteratureGroup): Promise<LiteratureEntry[]> {
        // Return cached entries if available (invalidated when entries or groups change)
        const cached = this.groupEntriesCache.get(group.id);
        if (cached) return cached;

        const totalCount = this.allEntryMeta.length;
        const isSmallVault = totalCount < 5000;
        const isRgAvailable = await this.rgSearcher.isAvailable();
        const hasRegex = keywordsHaveRegex(group.keywords);

        // Small vault without regex, or rg unavailable: use in-memory matching.
        // When keywords contain regex, force the rg path even for small vaults.
        if ((isSmallVault && !hasRegex) || !isRgAvailable) {
            if (!this.isFullLoaded) {
                await this.ensureFullLoaded();
            }
            const results = this.literature.filter(l => matchGroups(l, [group]).length > 0);
            this.groupEntriesCache.set(group.id, results);
            return results;
        }

        // Prefer the precise id set from the group-match index (already built
        // via rg + re-eval in the background). This avoids re-running rg and
        // re-reading every pre-filter candidate (typically ~20× the exact
        // matches) — only the exact hits are loaded, from cache when possible.
        // A dirty index predates the current group definitions (e.g. right after
        // an edit in GroupInputModal), so it must not answer this query.
        const indexed = this.groupIndexDirty ? undefined : this.groupMatchIndex?.get(group.id);
        if (indexed && this.groupMatchIndex) {
            const ids = Array.from(indexed);
            const tasks = ids.map(id => async (): Promise<LiteratureEntry | null> => {
                let entry: LiteratureEntry | null | undefined = this.literature.find(l => l.id === id) || this.groupEntryCache.get(id);
                if (entry) return entry;
                const meta = this.getEntryMetaById(id);
                if (!meta) return null;
                const loaded = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
                if (loaded) this.cacheGroupEntry(id, loaded);
                return loaded;
            });
            const raw = await this._withConcurrency(tasks, LiteratureStorage.GROUP_CONCURRENCY);
            const results = raw.filter((e): e is LiteratureEntry => e !== null);
            this.groupEntriesCache.set(group.id, results);
            return results;
        }

        // Large vault with rg: sequential keyword search + intersection (AND logic)
        const adapter = this.app.vault.adapter as any;
        const vaultFsPath: string = adapter.getBasePath?.() || adapter.basePath || '';
        if (!vaultFsPath) {
            if (!this.isFullLoaded) {
                await this.ensureFullLoaded();
            }
            return this.literature.filter(l => matchGroups(l, [group]).length > 0);
        }

        const entriesDir = require('path').join(vaultFsPath, this.paths.entries);
        const keywords = group.keywords;
        if (keywords.length === 0) return [];

        console.debug(`[Literature] searchGroupEntries: group="${group.name}", ${keywords.length} keyword expressions, AND logic`);

        // Extract all leaf keywords from all boolean expressions for rg pre-filter.
        // rg does OR across -e flags, so this finds files containing ANY keyword.
        const allLeafKeywords: string[] = [];
        const expressionNodes: { node: QueryNode }[] = [];
        for (const kwExpr of keywords) {
            const node = parseQuery(kwExpr);
            if (!node) continue;
            expressionNodes.push({ node });
            allLeafKeywords.push(...extractAllKeywords(node));
        }
        if (allLeafKeywords.length === 0) return [];

        const matchedFiles = await this.rgSearcher.searchFiles(allLeafKeywords, entriesDir);
        console.debug(`[Literature] searchGroupEntries: rg returned ${matchedFiles.length} candidate files`);

        // Parse + deduplicate file list
        const fileMetas: { id: string; year: number | null }[] = [];
        const seenIds = new Set<string>();
        for (const file of matchedFiles) {
            const parts = file.split('/');
            const fileName = parts.pop() || '';
            const yearStr = parts.pop() || '';
            if (!fileName.endsWith('.md')) continue;
            const id = fileName.replace('.md', '');
            if (seenIds.has(id)) continue;
            seenIds.add(id);
            let year: number | null = null;
            if (yearStr && yearStr !== '_unknown') {
                const yearNum = parseInt(yearStr, 10);
                if (!isNaN(yearNum)) year = yearNum;
            }
            fileMetas.push({ id, year });
        }

        // Load entries concurrently, then evaluate sequentially
        const tasks = fileMetas.map(({ id, year }) => async (): Promise<LiteratureEntry | null> => {
            const cached = this.literature.find(l => l.id === id);
            if (cached) return cached;
            const entry = await this.markdown.loadLiterature(this.paths.entryFile(year, id));
            if (entry) this.groupEntryCache.set(id, entry);
            return entry;
        });

        const loaded = await this._withConcurrency(tasks, LiteratureStorage.GROUP_CONCURRENCY);

        const results: LiteratureEntry[] = [];
        for (const entry of loaded) {
            if (!entry) continue;
            const text = getEntryText(entry);
            const allMatch = expressionNodes.every(({ node }) => evaluateQuery(node, text));
            if (allMatch) {
                results.push(entry);
            }
        }

        console.debug(`[Literature] searchGroupEntries: returning ${results.length} entries`);
        this.groupEntriesCache.set(group.id, results);
        return results;
    }

    /**
     * PDF files attached to an entry — O(1) lookup into the persisted PdfIndex
     * (no disk I/O). The `entry` parameter is kept for API compatibility; the
     * index already covers id patterns for the full library and legacy
     * year-author-page patterns for loaded entries.
     */
    async getPdfFiles(id: string, _entry?: LiteratureEntry): Promise<PdfFile[]> {
        try {
            return this.pdfIndex.getFiles(id);
        } catch (e) {
            console.error('Failed to get PDF files:', e);
            return [];
        }
    }

    /**
     * Register PDF files that were just written to pdfs/ by a caller that
     * bypasses the vault adapter (the add-PDF flow copies with raw `fs`).
     * Makes them visible to the next `getPdfFiles()` immediately, instead of
     * after the debounced idle vault-event refresh — so a panel re-render
     * triggered right after the copy shows the new files.
     */
    async registerAddedPdfFiles(names: string[]): Promise<void> {
        if (names.length === 0) return;
        await this.pdfIndex.addFiles(names);
    }

    /**
     * Attachment status map (note/pdf/data/ocr) for the table's attachment
     * column. PDF status comes from the index (O(1) per entry); note/ocr/data
     * sets come from a cached single vault.getFiles() pass, invalidated on
     * vault file changes. No O(n×m) matching, no per-render rebuild.
     */
    async getAttachmentMap(entries: LiteratureEntry[]): Promise<Map<string, { note: boolean; pdf: boolean; data: boolean; ocr: boolean }>> {
        await this.ensureAttachmentMeta();
        const meta = this.attachmentMetaCache!;
        const map = new Map<string, { note: boolean; pdf: boolean; data: boolean; ocr: boolean }>();
        for (const lit of entries) {
            const id = lit.id;
            map.set(id, {
                note: meta.note.has(id),
                pdf: this.pdfIndex.getFiles(id).length > 0,
                data: meta.data.has(id),
                ocr: meta.ocr.has(id),
            });
        }
        return map;
    }

    /** Build (once per vault change) the note/data/ocr id sets. */
    private async ensureAttachmentMeta(): Promise<void> {
        if (this.attachmentMetaCache) return;
        const allFiles = this.app.vault.getFiles() as any[];
        const note = new Set<string>();
        const data = new Set<string>();
        const ocr = new Set<string>();
        const dataPrefix = this.paths.data + '/';
        const notesPrefix = this.paths.notes + '/';
        for (const f of allFiles) {
            const path: string = f.path;
            if (path.startsWith(notesPrefix)) {
                // Any numbered or legacy reading note lights the note icon.
                const name = path.split('/').pop() || '';
                if (LiteraturePaths.isNoteFileName(name)) {
                    const id = LiteraturePaths.noteIdFromFileName(name);
                    if (id) note.add(id);
                } else if (name.endsWith('@ocr.md')) {
                    const id = LiteraturePaths.noteIdFromFileName(name);
                    if (id) ocr.add(id);
                }
            } else if (path.startsWith(dataPrefix)) {
                const rel = path.slice(dataPrefix.length);
                const id = rel.split('/')[0];
                if (id) data.add(id);
            }
        }
        this.attachmentMetaCache = { note, data, ocr };
    }

    /**
     * Every reading note of one entry, vault-relative, ordered legacy-first
     * then by ascending number. Reads the vault's in-memory file list — no
     * disk I/O — and parses names (rather than glob-matching) so an id that is
     * a prefix of another id can never collide.
     */
    getNoteFiles(id: string): string[] {
        const entries = this.noteFileIndex().get(id);
        return entries ? entries.map(e => e.path) : [];
    }

    /** Numbers of an entry's numbered reading notes, ascending (legacy note excluded). */
    getNoteNumbers(id: string): number[] {
        const entries = this.noteFileIndex().get(id) ?? [];
        return entries.filter(e => e.number > 0).map(e => e.number);
    }

    /** Next free reading-note number for an entry (1 when it has none). */
    nextNoteNumber(id: string): number {
        const numbers = this.getNoteNumbers(id);
        return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
    }

    /** One pass over vault.getFiles() → reading notes grouped by entry id, ascending. */
    private noteFileIndex(): Map<string, { path: string; number: number }[]> {
        const index = new Map<string, { path: string; number: number }[]>();
        const prefix = this.paths.notes + '/';
        for (const f of this.app.vault.getFiles() as any[]) {
            const path: string = f.path;
            if (!path.startsWith(prefix)) continue;
            const name = path.split('/').pop() || '';
            if (!LiteraturePaths.isNoteFileName(name)) continue;
            const id = LiteraturePaths.noteIdFromFileName(name);
            if (!id) continue;
            const entry = { path, number: LiteraturePaths.noteNumber(name) ?? 0 };
            const list = index.get(id);
            if (list) list.push(entry);
            else index.set(id, [entry]);
        }
        for (const list of index.values()) list.sort((a, b) => a.number - b.number);
        return index;
    }

    /**
     * Migrate the legacy single note (`{id}@notes.md`) to the numbered scheme
     * (`{id}@notes-1.md`). Idempotent and non-destructive: when #1 is already
     * taken the legacy file is left untouched — it still shows up in the note
     * menu under its own name, and nothing is ever overwritten.
     *
     * Called lazily (first note menu / note creation / AI append for an entry),
     * never as a startup scan over the whole library.
     */
    async migrateLegacyNote(id: string): Promise<void> {
        try {
            const legacy = this.paths.legacyNoteFile(id);
            const file = this.findNoteFile(legacy);
            if (!file) return;
            const target = this.paths.noteFile(id, 1);
            if (this.findNoteFile(target)) return;
            await this.app.vault.rename(file, target);
        } catch (e) {
            console.error('Failed to migrate legacy note:', e);
        }
    }

    /**
     * Ensure an entry's notes follow the numbered scheme (migrating the legacy
     * note if needed) and return their paths, ascending. Used by the note menu
     * so an entry is migrated the moment the user first reaches for its notes.
     */
    async resolveNoteFiles(id: string): Promise<string[]> {
        await this.migrateLegacyNote(id);
        return this.getNoteFiles(id);
    }

    /**
     * The note AI output is appended to: the highest-numbered existing note,
     * or a freshly created #1 when the entry has none.
     */
    async getOrCreateActiveNote(id: string, template?: LiteratureTemplate): Promise<TFile | null> {
        await this.migrateLegacyNote(id);
        const path = this.getNoteFiles(id).pop();
        if (path) return this.findNoteFile(path);
        return this.createNote(id, template);
    }

    /** Resolve a vault-relative note path to its file (index first, then a scan). */
    private findNoteFile(path: string): TFile | null {
        const file = this.app.vault.getFileByPath?.(path) ?? this.app.vault.getAbstractFileByPath(path);
        return (file as TFile) ?? null;
    }

    getDefaultTemplate(): LiteratureTemplate | undefined {
        return this.settings.templates.find(t => t.isDefault);
    }

    getTemplateById(id: string): LiteratureTemplate | undefined {
        return this.settings.templates.find(t => t.id === id);
    }

    /**
     * Create a reading note for an entry.
     *
     * @param template   Note template; the default template when omitted.
     * @param noteNumber Target number; the next free one when omitted.
     * @returns the created file, the existing file when that number is already
     *          taken, or null when the entry is unknown / creation failed.
     */
    async createNote(id: string, template?: LiteratureTemplate, noteNumber?: number): Promise<TFile | null> {
        try {
            // A legacy note becomes #1 first, so creating a note never silently
            // reuses (or collides with) its number.
            await this.migrateLegacyNote(id);

            const notePath = this.paths.noteFile(id, noteNumber ?? this.nextNoteNumber(id));
            const existing = this.findNoteFile(notePath);
            if (existing) return existing;
            // Disk truth as well: never overwrite a file the vault has not
            // indexed yet (created externally, or seconds ago).
            if (await this.app.vault.adapter.exists(notePath)) return this.findNoteFile(notePath);

            let lit = this.getLiteratureById(id);
            if (!lit) {
                // The lit may not be in memory cache (e.g. when opened from search results).
                // Try loading from disk using allEntryMeta.
                const meta = this.getEntryMetaById(id);
                if (meta) {
                    const loaded = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
                    if (loaded) lit = loaded;
                }
            }
            if (!lit) return null;

            const selectedTemplate = template || this.getDefaultTemplate();
            const content = this.markdown.generateNoteContent(lit, selectedTemplate?.content);
            try {
                return await this.app.vault.create(notePath, content);
            } catch (e) {
                // Two creations racing for the same number: the other one won.
                const raced = this.findNoteFile(notePath);
                if (raced) return raced;
                throw e;
            }
        } catch (e) {
            console.error('Failed to create note:', e);
            return null;
        }
    }

    getDataFolderPath(id: string): string {
        return this.paths.dataFolder(id);
    }

    async createDataFolder(literature: LiteratureEntry): Promise<void> {
        try {
            const folderPath = this.getDataFolderPath(literature.id);
            if (!(await this.app.vault.adapter.exists(folderPath))) {
                await this.app.vault.createFolder(folderPath);
            }
        } catch (e) {
            console.error('Failed to create data folder:', e);
        }
    }

    async getDataFolderFiles(id: string): Promise<DataFolderFile[]> {
        try {
            const folderPath = this.getDataFolderPath(id);
            if (!(await this.app.vault.adapter.exists(folderPath))) return [];

            const result = await this.app.vault.adapter.list(folderPath);
            return [
                ...(result.files as string[]).map(f => ({
                    name: f.split('/').pop() || '',
                    isDirectory: false
                })),
                ...(result.folders as string[]).map(f => ({
                    name: f.split('/').pop() || '',
                    isDirectory: true
                }))
            ];
        } catch (e) {
            console.error('Failed to get data folder files:', e);
            return [];
        }
    }

    // ── OCR text helpers ──────────────────────────────────────────

    /**
     * Save OCR-extracted text for a literature entry.
     *
     * With `{ mode: 'append' }` the existing file content is kept and the new
     * text is appended below a `separator` marker; this is how a second
     * extraction of a different page range is added to the same OCR file.
     * Appending without a readable, non-blank existing file degrades to a plain
     * overwrite (so a vanished file can never produce an orphan separator, and a
     * failure while reading never truncates the file to the separator alone).
     *
     * @param id Literature entry ID
     * @param pdfFileName Original PDF filename (unused — kept for API compatibility)
     * @param text The extracted text content
     * @param opts Merge mode and optional separator (see {@link SaveOcrTextOptions})
     */
    async saveOcrTextFile(id: string, pdfFileName: string, text: string, opts?: SaveOcrTextOptions): Promise<void> {
        const filePath = this.paths.ocrTextFile(id);
        let content = text;

        if (opts?.mode === 'append') {
            const existing = await this.readOcrTextFile(id, pdfFileName);
            const head = existing?.replace(/\s+$/, '') ?? '';
            if (head) {
                const separator = opts.separator?.trim();
                content = separator ? `${head}\n\n${separator}\n\n${text}` : `${head}\n\n${text}`;
            }
        }

        await this.app.vault.adapter.write(filePath, content);
    }

    /**
     * Read a previously extracted OCR text file for a literature entry.
     * @param id Literature entry ID
     * @param pdfFileName Original PDF filename (unused — kept for API compatibility)
     * @returns The text content, or null if not found
     */
    async readOcrTextFile(id: string, pdfFileName: string): Promise<string | null> {
        const filePath = this.paths.ocrTextFile(id);

        try {
            if (await this.app.vault.adapter.exists(filePath)) {
                return await this.app.vault.adapter.read(filePath);
            }
            return null;
        } catch (e) {
            console.error('Failed to read OCR text file:', e);
            return null;
        }
    }

    /**
     * Delete the OCR text file for a literature entry.
     */
    async deleteOcrTextFile(id: string, pdfFileName: string): Promise<void> {
        const filePath = this.paths.ocrTextFile(id);

        try {
            if (await this.app.vault.adapter.exists(filePath)) {
                await this.app.vault.adapter.remove(filePath);
            }
        } catch (e) {
            console.error('Failed to delete OCR text file:', e);
        }
    }

    // ── Keyword helpers ──────────────────────────────────────────

    /**
     * Return the top-N most frequent keywords from the given entries (or all loaded entries).
     * Counts are aggregated from entry keywords.
     */
    async getTopKeywords(limit: number = 10, entries?: LiteratureEntry[]): Promise<{ keyword: string; count: number }[]> {
        const freq: Record<string, number> = {};
        const targetEntries = entries ?? this.literature;

        for (const lit of targetEntries) {
            for (const kw of lit.keywords || []) {
                freq[kw] = (freq[kw] || 0) + 1;
            }
        }

        return Object.entries(freq)
            .sort((a, b) => b[1] - a[1])
            .slice(0, limit)
            .map(([keyword, count]) => ({ keyword, count }));
    }
}
