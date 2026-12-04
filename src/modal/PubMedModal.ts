import { Modal, Notice, requestUrl, ButtonComponent, TextComponent } from 'obsidian';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { PubMedParser, PubMedResultRaw, EsearchHistoryResult } from '../parser/PubMedParser';
import { MedlineParser } from '../parser/MedlineParser';
import { generateId } from '../utils/idGenerator';
import { t as translate } from '../lang';

const ESEARCH_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi';
const EFETCH_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi';

// ── Search history ─────────────────────────────────────────────

const HISTORY_STORAGE_KEY = 'literature-pubmed-search-history';
const MAX_HISTORY = 50;

function loadSearchHistory(): string[] {
    try {
        const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
        const arr: string[] = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.slice(-MAX_HISTORY) : [];
    } catch {
        return [];
    }
}

function saveSearchHistory(history: string[]): void {
    try {
        const trimmed = history.slice(-MAX_HISTORY);
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
        // Silently ignore storage errors (e.g. quota exceeded)
    }
}

function addToHistory(history: string[], query: string): string[] {
    const trimmed = query.trim();
    if (!trimmed) return history;
    // Remove existing occurrence so it moves to the end (most recent)
    const filtered = history.filter(h => h !== trimmed);
    const updated = [...filtered, trimmed];
    return updated.slice(-MAX_HISTORY);
}

export class PubMedModal extends Modal {
    private storage: LiteratureStorage;
    private onImport: () => void;
    private t: (key: string) => string;
    private searchResults: PubMedResultRaw[] = [];
    private selectedIds: Set<string> = new Set();
    private isSearching: boolean = false;
    private isImporting: boolean = false;
    private apiKey: string;

    private searchInput!: TextComponent;
    private searchBtn!: ButtonComponent;
    private selectAllBtn!: HTMLButtonElement;
    private importBtn!: HTMLButtonElement;
    private resultsContainer!: HTMLElement;

    // Search history navigation
    private history: string[] = [];
    private historyIndex: number = -1;
    private draftValue: string = '';

    constructor(app: any, storage: LiteratureStorage, onImport: () => void, apiKey: string = '') {
        super(app);
        this.storage = storage;
        this.onImport = onImport;
        this.apiKey = apiKey;
        this.t = (key: string) => translate(this.app, key);
        this.history = loadSearchHistory();
    }

    /** Append api_key parameter to URL when configured */
    private _url(base: string, params: string): string {
        const url = `${base}?${params}`;
        if (this.apiKey) {
            return `${url}&api_key=${encodeURIComponent(this.apiKey)}`;
        }
        return url;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass('literature-modal-content');

        contentEl.createEl('h2', { text: this.t('pubmedSearch'), cls: 'literature-modal-title' });

        // ── Search input area ────────────────────────────────────
        const searchArea = contentEl.createDiv('literature-pubmed-search-area');
        this.searchInput = new TextComponent(searchArea)
            .setPlaceholder(this.t('pubmedSearchPlaceholder'));
        this.searchInput.inputEl.addClass('literature-search');

        this.searchBtn = new ButtonComponent(searchArea)
            .setButtonText(this.t('pubmedSearchBtn'))
            .setCta()
            .onClick(() => this.handleSearch());

        // Enter triggers search; Up/Down navigate history
        this.searchInput.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.handleSearch();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                this._navigateHistory(-1);
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                this._navigateHistory(1);
            }
        });

        // ── Results container ────────────────────────────────────
        this.resultsContainer = contentEl.createDiv('literature-pubmed-results');

        // ── Bottom action bar ────────────────────────────────────
        const actions = contentEl.createDiv('literature-pubmed-actions');

        this.selectAllBtn = actions.createEl('button', {
            cls: 'literature-btn',
        });
        this.selectAllBtn.textContent = this.t('pubmedSelectAll');
        this.selectAllBtn.addEventListener('click', () => this.toggleSelectAll());
        this.selectAllBtn.disabled = true;

        this.importBtn = actions.createEl('button', {
            cls: 'literature-btn',
        });
        this.importBtn.textContent = this.t('pubmedImportSelected').replace('{n}', '0');
        this.importBtn.addEventListener('click', () => this.handleImport());
        this.importBtn.disabled = true;

        // Show initial prompt
        const tip = contentEl.createEl('p', { cls: 'literature-pubmed-tip' });
        tip.textContent = this.t('pubmedSearchPrompt');
    }

    // ── Helpers ────────────────────────────────────────────────

    private _sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    private _progressText(start: number, end: number, total: number): string {
        return this.t('pubmedFetchProgress')
            .replace('{start}', String(start))
            .replace('{end}', String(end))
            .replace('{total}', String(total));
    }

    // ── Search history navigation ──────────────────────────────

    private _navigateHistory(direction: -1 | 1): void {
        if (this.history.length === 0) return;

        // Save current input as draft on first navigation
        if (this.historyIndex === -1) {
            this.draftValue = this.searchInput.getValue();
        }

        if (direction === -1) {
            // ArrowUp: from newest → older (decreasing index)
            if (this.historyIndex === -1) {
                this.historyIndex = this.history.length - 1; // most recent
            } else if (this.historyIndex > 0) {
                this.historyIndex--;
            } else {
                // Past the oldest — restore draft
                this.historyIndex = -1;
                this.searchInput.setValue(this.draftValue);
                const inputEl = this.searchInput.inputEl;
                inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
                return;
            }
        } else {
            // ArrowDown: from older → newest (increasing index)
            if (this.historyIndex === -1 || this.historyIndex >= this.history.length - 1) {
                // Already at/past newest — restore draft
                this.historyIndex = -1;
                this.searchInput.setValue(this.draftValue);
                const inputEl = this.searchInput.inputEl;
                inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
                return;
            }
            this.historyIndex++;
        }

        this.searchInput.setValue(this.history[this.historyIndex]);
        const inputEl = this.searchInput.inputEl;
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    }

    // ── Search with usehistory + batch efetch ─────────────────

    private async handleSearch(): Promise<void> {
        const query = this.searchInput.getValue().trim();
        if (!query) return;

        if (this.isSearching) return;
        this.isSearching = true;
        this.searchBtn.setDisabled(true);
        this.searchBtn.setButtonText(this.t('pubmedSearching'));

        // Show loading status
        this.resultsContainer.empty();

        const statusEl = this.resultsContainer.createDiv('literature-pubmed-status');
        statusEl.textContent = this.t('pubmedSearching');

        this.selectedIds.clear();
        this.selectAllBtn.disabled = true;
        this.importBtn.disabled = true;
        this.importBtn.textContent = this.t('pubmedImportSelected').replace('{n}', '0');

        try {
            // ── Step 1: esearch with usehistory ──────────────────
            const searchUrl = this._url(ESEARCH_URL,
                `db=pubmed&term=${encodeURIComponent(query)}&usehistory=y&retmode=json`);
            const searchResp = await requestUrl({ url: searchUrl, method: 'GET' });
            const searchJson = typeof searchResp.json === 'function'
                ? searchResp.json
                : JSON.parse(searchResp.text);

            const history: EsearchHistoryResult =
                PubMedParser.parseSearchResponseWithHistory(searchJson);

            this.resultsContainer.empty();

            if (history.count === 0) {
                const empty = this.resultsContainer.createEl('p', { cls: 'literature-pubmed-empty' });
                empty.textContent = this.t('pubmedNoResults');
                return;
            }

            if (history.count > 3000) {
                const empty = this.resultsContainer.createEl('p', { cls: 'literature-pubmed-empty' });
                empty.textContent = this.t('pubmedTooManyResults').replace('{n}', String(history.count));
                new Notice(this.t('pubmedTooManyResults').replace('{n}', String(history.count)));
                return;
            }

            if (!history.webEnv || !history.queryKey) {
                console.error('[PubMed] No webEnv/queryKey in esearch response');
                const empty = this.resultsContainer.createEl('p', { cls: 'literature-pubmed-empty' });
                empty.textContent = this.t('pubmedSearchError');
                return;
            }

            // ── Step 2: batch efetch medline text ────────────────
            const allResults: PubMedResultRaw[] = [];
            const BATCH = 1000;
            let retstart = 0;

            while (retstart < history.count) {
                const end = Math.min(retstart + BATCH, history.count);

                // Update progress
                statusEl.textContent = this._progressText(retstart + 1, end, history.count);

                const efetchUrl = this._url(EFETCH_URL,
                    `db=pubmed&WebEnv=${encodeURIComponent(history.webEnv)}&query_key=${history.queryKey}` +
                    `&retstart=${retstart}&retmax=${BATCH}&rettype=medline&retmode=text`);

                const resp = await requestUrl({ url: efetchUrl, method: 'GET' });
                const batch = MedlineParser.parse(resp.text);
                allResults.push(...batch);

                retstart += BATCH;

                // 5-second delay between batches (not after the last one)
                if (retstart < history.count) {
                    await this._sleep(5000);
                }
            }

            if (allResults.length === 0) {
                const empty = this.resultsContainer.createEl('p', { cls: 'literature-pubmed-empty' });
                empty.textContent = this.t('pubmedNoResults');
                return;
            }

            // Drop records that can't be meaningfully imported (no title/journal/
            // authors, or no stable ID); they only pollute the library
            const validResults = allResults.filter(PubMedParser.isValidResult);
            const filtered = allResults.length - validResults.length;
            if (validResults.length === 0) {
                const empty = this.resultsContainer.createEl('p', { cls: 'literature-pubmed-empty' });
                empty.textContent = this.t('pubmedNoResults');
                return;
            }
            if (filtered > 0) {
                new Notice(this.t('pubmedFiltered').replace('{n}', String(filtered)));
            }

            this.searchResults = validResults;

            // Save the successful query to search history
            this.history = addToHistory(this.history, query);
            saveSearchHistory(this.history);
            this.historyIndex = -1;
            this.draftValue = '';

            this.renderResults();
        } catch (e) {
            console.error('[PubMed] Search / fetch failed:', e);
            new Notice(this.t('pubmedFetchError'));
            this.resultsContainer.empty();
            const empty = this.resultsContainer.createEl('p', { cls: 'literature-pubmed-empty' });
            empty.textContent = this.t('pubmedFetchError');
        } finally {
            this.isSearching = false;
            this.searchBtn.setDisabled(false);
            this.searchBtn.setButtonText(this.t('pubmedSearchBtn'));
            this.updateActionButtons();
        }
    }

    // ── Render results ──────────────────────────────────────────

    private renderResults(): void {
        this.resultsContainer.empty();

        for (const result of this.searchResults) {
            const entry = this.resultsContainer.createDiv('literature-pubmed-result');
            const isSelected = this.selectedIds.has(result.pmid);

            // Checkbox
            const checkbox = entry.createEl('input', { attr: { type: 'checkbox' } });
            checkbox.addClass('literature-pubmed-checkbox');
            checkbox.checked = isSelected;
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) {
                    this.selectedIds.add(result.pmid);
                } else {
                    this.selectedIds.delete(result.pmid);
                }
                entry.classList.toggle('selected', checkbox.checked);
                this.updateActionButtons();
            });

            // Content area
            const contentDiv = entry.createDiv('literature-pubmed-result-content');

            // Title
            const titleEl = contentDiv.createDiv('literature-pubmed-result-title');
            titleEl.textContent = result.title;

            // Authors + meta
            const authorStr = result.authors.length > 0
                ? result.authors.slice(0, 3).join(', ') + (result.authors.length > 3 ? ' et al.' : '')
                : '';
            const parts: string[] = [];
            if (authorStr) parts.push(authorStr);
            if (result.year) parts.push(String(result.year));
            if (result.journal) parts.push(result.journal);

            const metaEl = contentDiv.createDiv('literature-pubmed-result-meta');
            metaEl.textContent = parts.join(' · ');

            // PMID / DOI
            const idLine: string[] = [];
            if (result.pmid) idLine.push(`PMID: ${result.pmid}`);
            if (result.doi) idLine.push(`DOI: ${result.doi}`);
            if (idLine.length > 0) {
                const idEl = contentDiv.createDiv('literature-pubmed-result-id');
                idEl.textContent = idLine.join('  ·  ');
            }

            // Click row to toggle
            entry.addEventListener('click', (e) => {
                if ((e.target as HTMLElement).tagName === 'INPUT') return;
                checkbox.checked = !checkbox.checked;
                checkbox.dispatchEvent(new Event('change'));
            });
        }

        this.updateActionButtons();
    }

    // ── Import ──────────────────────────────────────────────────

    private async handleImport(): Promise<void> {
        if (this.selectedIds.size === 0 || this.isImporting) return;

        this.isImporting = true;
        this.importBtn.textContent = this.t('pubmedImporting');
        this.importBtn.disabled = true;
        this.selectAllBtn.disabled = true;

        try {
            // Filter searchResults to those selected by the user
            const selectedResults = this.searchResults.filter(r => this.selectedIds.has(r.pmid));

            if (selectedResults.length === 0) {
                new Notice(this.t('pubmedImportError'));
                return;
            }

            // Refresh entry metadata for duplicate checking
            this.storage.refreshAllEntryMeta();

            let imported = 0;
            let skipped = 0;
            const allIds = new Set(this.storage.allEntryMeta.map(m => m.id));
            // Batch scope: the PDF index rebuilds once after the whole import,
            // not once per entry.
            await this.storage.withPdfRebuildBatch(async () => {
                for (const result of selectedResults) {
                    try {
                        // Skip if already in library by PMID
                        const pmid = result.pmid || '';
                        if (pmid && this.storage.findByPmid(pmid)) {
                            skipped++;
                            continue;
                        }
                        // Skip if already in library by DOI (only when PMID is absent)
                        const doi = result.doi || '';
                        if (!pmid && doi && this.storage.findByDoi(doi)) {
                            skipped++;
                            continue;
                        }
                        // Skip if the generated ID matches an existing entry file
                        const generatedId = generateId(result.authors, result.year, result.doi, result.pmid, result.pages);
                        if (allIds.has(generatedId)) {
                            skipped++;
                            continue;
                        }

                        await this.storage.addLiterature(PubMedParser.toLiteratureInput(result));
                        imported++;
                    } catch (e) {
                        console.error('[PubMed] Failed to import:', e);
                    }
                }
            });

            if (imported > 0) {
                const msgSuffix = skipped > 0
                    ? ` (${this.t('pubmedSkipped').replace('{n}', String(skipped))})`
                    : '';
                new Notice(this.t('pubmedImported').replace('{n}', String(imported)) + msgSuffix);
                this.onImport();
                this.close();
            } else {
                new Notice(skipped > 0
                    ? this.t('pubmedAllDuplicate').replace('{n}', String(skipped))
                    : this.t('pubmedImportError'));
            }
        } catch (e) {
            console.error('[PubMed] Import failed:', e);
            new Notice(this.t('pubmedImportError'));
        } finally {
            this.isImporting = false;
            this.updateActionButtons();
        }
    }

    // ── Select all toggle ───────────────────────────────────────

    private toggleSelectAll(): void {
        const allSelected = this.selectedIds.size === this.searchResults.length;

        if (allSelected) {
            this.selectedIds.clear();
        } else {
            this.selectedIds = new Set(this.searchResults.map(r => r.pmid));
        }

        // Update all checkboxes
        const checkboxes = this.resultsContainer.querySelectorAll('.literature-pubmed-checkbox') as NodeListOf<HTMLInputElement>;
        checkboxes.forEach((cb, i) => {
            cb.checked = this.selectedIds.has(this.searchResults[i]?.pmid);
            const row = cb.closest('.literature-pubmed-result');
            if (row) row.classList.toggle('selected', cb.checked);
        });

        this.updateActionButtons();
    }

    private updateActionButtons(): void {
        const count = this.selectedIds.size;
        this.selectAllBtn.disabled = this.searchResults.length === 0;
        this.selectAllBtn.textContent = count === this.searchResults.length && this.searchResults.length > 0
            ? this.t('pubmedDeselectAll')
            : this.t('pubmedSelectAll');
        this.importBtn.disabled = count === 0 || this.isImporting;
        this.importBtn.textContent = this.t('pubmedImportSelected').replace('{n}', String(count));
    }
}
