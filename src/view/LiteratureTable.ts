import { Menu } from 'obsidian';
import { LiteratureEntry, LiteratureGroup, MAX_LITERATURE_RANK } from '../types';
import { matchGroups } from '../utils/groupMatcher';
import { ViewContext, ViewCallbacks } from './types';
import { BaseComponent } from './BaseComponent';
import { layoutSettings } from '../settings/layoutSettings';

export class LiteratureTable extends BaseComponent {
    private callbacks: Pick<ViewCallbacks, 'onLiteratureSelect' | 'onSelectionChange' | 'onLiteratureAction' | 'onColumnWidthsChange'>;
    private selectedIds: Set<string> = new Set();
    private lastClickedId: string | null = null;
    private sortConfig: { field: string; asc: boolean }[] = [{ field: 'journal', asc: true }];
    private allLiterature: LiteratureEntry[] = [];
    private attachmentMap: Map<string, { note: boolean; pdf: boolean; data: boolean; ocr: boolean }> = new Map();
    private displayCount: number = 50;
    private loadMoreCount: number = 50;
    private isLoading: boolean = false;
    private _isColumnResizing: boolean = false;
    private filterHasAttachment: boolean = false;
    /**
     * The currently focused literature row (highlighted with .active). Kept
     * in sync by render() and setCurrentLiterature() so internal re-renders
     * (loadMore, sort, filter) keep highlighting the same row.
     */
    private currentLiterature: LiteratureEntry | null = null;
    /**
     * Id set of the last rendered list, used to detect "same view" re-renders
     * (identical list, deletions, or filter narrowing) so the scroll position
     * and loaded-row count survive background re-renders (group-index rebuild,
     * entry-change refresh) instead of jumping back to the top.
     */
    private previousIds: Set<string> = new Set();
    
    constructor(context: ViewContext, container: HTMLElement, callbacks: Pick<ViewCallbacks, 'onLiteratureSelect' | 'onSelectionChange' | 'onLiteratureAction' | 'onColumnWidthsChange'>) {
        super(context, container);
        this.callbacks = callbacks;
    }

    /**
     * Update the current literature row (highlight). Called by the view on
     * row clicks and selection changes; also applied by render(). Updates the
     * stored value AND the DOM highlight immediately so the table never shows
     * a stale .active row between renders.
     */
    setCurrentLiterature(lit: LiteratureEntry | null): void {
        this.currentLiterature = lit;
        const rows = this.container.querySelectorAll('.literature-table-row');
        rows.forEach((row: Element) => {
            const id = (row as HTMLElement).dataset.id || '';
            if (lit && id === lit.id) {
                row.classList.add('active');
            } else {
                row.classList.remove('active');
            }
        });
    }

    /**
     * Return the entry adjacent to the given deleted id(s) in the DISPLAYED
     * (sorted + filtered) list — the previous row if any, else the next one.
     * The view calls this BEFORE an async delete so the snapshot reflects
     * exactly what the user saw, immune to view-state rebuilds that happen
     * during the delete's awaits.
     */
    getAdjacentEntry(deletedIds: Set<string>): LiteratureEntry | null {
        const idx = this.allLiterature.findIndex(l => deletedIds.has(l.id));
        if (idx === -1) return null;
        return this.allLiterature[idx - 1] ?? this.allLiterature[idx + 1] ?? null;
    }
    
    render(literature: LiteratureEntry[], currentLiterature: LiteratureEntry | null, selectedIds: Set<string>, listFontSize: number, tableHeight: number, attachmentMap?: Map<string, { note: boolean; pdf: boolean; data: boolean; ocr: boolean }>, preservedScrollTop?: number): void {
        const { t } = this.context;
        const yearHeader = t('year');
        const authorHeader = t('author');
        const titleHeader = t('title');
        const journalHeader = t('journal');
        const groupsHeader = t('groups');
        const filesHeader = t('attachments');
        const rankHeader = t('rank');
        const filterLabel = t('filterAttachments');

        this.attachmentMap = attachmentMap || new Map();
        this.selectedIds = new Set(selectedIds);
        this.currentLiterature = currentLiterature;
        this.allLiterature = [...literature];
        this.applySort(this.allLiterature);

        // Same-view detection: every id in the new list was already in the
        // previously rendered list (identical re-render, delete, or filter
        // narrowing). Only then is the scroll position / row count preserved;
        // a genuinely different list (search, group switch, entry added)
        // starts fresh at the top.
        const idSet = new Set(literature.map(l => l.id));
        const sameView = idSet.size <= this.previousIds.size && [...idSet].every(id => this.previousIds.has(id));
        this.previousIds = idSet;

        const filtered = this.getFilteredList();
        if (!sameView) {
            this.displayCount = Math.min(50, filtered.length);
        }

        this.container.style.fontSize = `${listFontSize}px`;
        this.container.style.height = `${tableHeight}%`;
        this.container.innerHTML = `
            <div class="literature-table-wrapper">
                <table class="literature-table">
                    <thead>
                        <tr>
                            <th class="literature-th-index">#</th>
                            <th class="literature-th-year" data-field="year">${yearHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-author" data-field="author">${authorHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-title" data-field="title">${titleHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-journal" data-field="journal">${journalHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-files">
                                <span>${filesHeader}</span>
                                <label class="literature-filter-checkbox" title="${filterLabel}">
                                    <input type="checkbox" id="literature-filter-attach" ${this.filterHasAttachment ? 'checked' : ''}/>
                                </label>
                            </th>
                            <th class="literature-th-rank" data-field="rank">${rankHeader}<span class="sort-indicator"></span></th>
                        </tr>
                    </thead>
                    <tbody id="literature-table-body"></tbody>
                </table>
            </div>
            <div class="literature-pagination" id="literature-pagination"></div>
        `;

        const tbody = this.container.querySelector('#literature-table-body');
        if (tbody && filtered.length > 0) {
            this.renderItems(filtered.slice(0, this.displayCount), tbody as HTMLElement, currentLiterature);
        }

        this.bindSortEvents();
        this.refreshSortHeaders();
        this.bindFilterCheckbox();

        this.applyColumnWidths();
        this.attachResizeHandles();

        this.bindKeyEvents();

        if (filtered.length > this.displayCount) {
            this.bindScrollEvent();
        }

        // Restore the scroll position captured before the re-render (the view
        // passes it in). Clamped so a list that shrank (delete) still fits.
        if (sameView && preservedScrollTop !== undefined && filtered.length > 0) {
            const newWrapper = this.container.querySelector('.literature-table-wrapper') as HTMLElement | null;
            if (newWrapper && newWrapper.scrollHeight > newWrapper.clientHeight) {
                newWrapper.scrollTop = Math.min(preservedScrollTop, newWrapper.scrollHeight - newWrapper.clientHeight);
            }
        }
    }

    /**
     * Incrementally update the attachments cell of one row (no re-render).
     * Called by the async PDF matching path once the association is ready.
     */
    updateAttachmentCell(id: string, att: { note: boolean; pdf: boolean; data: boolean; ocr: boolean }): void {
        this.attachmentMap.set(id, att);
        const row = this.container.querySelector(`tr.literature-table-row[data-id="${CSS.escape(id)}"]`) as HTMLElement | null;
        if (!row) return;
        const cell = row.querySelector('.literature-td-files') as HTMLElement | null;
        if (!cell) return;
        cell.empty();
        LiteratureTable.appendAttachmentIcons(cell, att, this.context.t);
    }

    /** Append note/pdf/data/ocr icons into a cell based on attachment status. */
    private static appendAttachmentIcons(
        cell: HTMLElement,
        att: { note: boolean; pdf: boolean; data: boolean; ocr: boolean },
        t: (key: string) => string,
    ): void {
        if (att.note) {
            const icon = document.createElement('span');
            icon.className = 'attachment-icon attachment-icon-note';
            icon.textContent = '📌';
            icon.title = t('hasNote');
            cell.appendChild(icon);
        }
        if (att.pdf) {
            const icon = document.createElement('span');
            icon.className = 'attachment-icon attachment-icon-pdf';
            icon.textContent = '📎';
            icon.title = t('hasPdf');
            cell.appendChild(icon);
        }
        if (att.data) {
            const icon = document.createElement('span');
            icon.className = 'attachment-icon attachment-icon-data';
            icon.textContent = '📁';
            icon.title = t('hasData');
            cell.appendChild(icon);
        }
        if (att.ocr) {
            const icon = document.createElement('span');
            icon.className = 'attachment-icon attachment-icon-ocr';
            icon.textContent = '📝';
            icon.title = t('hasOcrText');
            cell.appendChild(icon);
        }
    }

    /**
     * Rank of an entry as a 0–5 star count. Entries without the property
     * (never ranked) count as 0, and any out-of-range value is clamped so a
     * hand-edited file can never break the rendering.
     */
    private static getRank(lit: LiteratureEntry): number {
        const rank = lit.rank;
        if (typeof rank !== 'number' || !Number.isFinite(rank)) return 0;
        return Math.max(0, Math.min(MAX_LITERATURE_RANK, Math.round(rank)));
    }

    /**
     * Build the star cell of one row.
     *
     * Stars up to the current rank are always visible; the remaining ones are
     * revealed while the row is hovered (see styles.css), so an unranked
     * entry shows nothing at rest and every row offers all five stars to
     * click on hover.
     */
    private appendRankCell(cell: HTMLElement, lit: LiteratureEntry): void {
        const rank = LiteratureTable.getRank(lit);
        const rating = document.createElement('span');
        rating.className = 'literature-star-rating';
        rating.dataset.id = lit.id;

        for (let value = 1; value <= MAX_LITERATURE_RANK; value++) {
            const star = document.createElement('span');
            star.className = 'literature-star' + (value <= rank ? ' is-on' : '');
            star.dataset.value = String(value);
            star.textContent = '★';
            star.setAttribute('title', this.rankTooltip(value, rank));
            rating.appendChild(star);
        }

        rating.addEventListener('click', (e: MouseEvent) => {
            // Rating is not navigation: keep the click away from the row
            // handler (which would select the row and switch the detail panel).
            e.preventDefault();
            e.stopPropagation();
            const value = parseInt((e.target as HTMLElement).dataset.value || '', 10);
            if (!Number.isFinite(value)) return;
            // Clicking the star that is already set clears the rank again.
            // Read the rank off the entry (not the value captured at render
            // time) so repeated clicks keep working without a re-render.
            const current = LiteratureTable.getRank(lit);
            this.applyRank(lit, value === current ? 0 : value);
        });
        // Double-clicking a star must not toggle the row's batch selection.
        rating.addEventListener('dblclick', (e: MouseEvent) => e.stopPropagation());

        cell.appendChild(rating);
    }

    /** Tooltip for one star: "set to N" normally, "clear" on the current rank. */
    private rankTooltip(value: number, rank: number): string {
        const { t } = this.context;
        return value === rank ? t('rankClear') : t('rankSet').replace('{n}', String(value));
    }

    /**
     * Apply a rank picked in the UI: repaint the row immediately (no
     * re-render, no selection change) and let the view persist it.
     */
    private applyRank(lit: LiteratureEntry, rank: number): void {
        // The table, the view list and the storage entry share this object,
        // so the value is consistent everywhere without a re-render.
        lit.rank = rank;
        this.refreshRankCell(lit.id, rank);
        this.callbacks.onLiteratureAction?.('setRank', lit, rank);
    }

    /** Repaint a single rank cell in place (used after a star click). */
    private refreshRankCell(id: string, rank: number): void {
        const rating = this.container.querySelector(`.literature-star-rating[data-id="${CSS.escape(id)}"]`);
        if (!rating) return;
        rating.querySelectorAll('.literature-star').forEach((node: Element) => {
            const star = node as HTMLElement;
            const value = parseInt(star.dataset.value || '', 10);
            star.classList.toggle('is-on', value <= rank);
            star.setAttribute('title', this.rankTooltip(value, rank));
        });
    }

    renderItems(items: LiteratureEntry[], tbody: HTMLElement, currentLiterature: LiteratureEntry | null, offset = 0): void {
        const { t } = this.context;
        const frag = document.createDocumentFragment();

        for (let i = 0; i < items.length; i++) {
            const lit = items[i];
            const row = document.createElement('tr');
            row.className = 'literature-table-row' +
                (currentLiterature?.id === lit.id ? ' active' : '') +
                (this.selectedIds.has(lit.id) ? ' selected' : '');
            row.dataset.id = lit.id;

            const idxCell = document.createElement('td');
            idxCell.className = 'literature-td-index';
            idxCell.textContent = (offset + i + 1).toString();

            const yearCell = document.createElement('td');
            yearCell.className = 'literature-td-year';
            yearCell.textContent = lit.year?.toString() || '';
            
            const authorCell = document.createElement('td');
            authorCell.className = 'literature-td-author';
            authorCell.textContent = lit.authors[0] || '';
            authorCell.title = lit.authors[0] || '';
            
            const titleCell = document.createElement('td');
            titleCell.className = 'literature-td-title';
            titleCell.textContent = lit.title || '';
            titleCell.title = lit.title || '';
            
            const journalCell = document.createElement('td');
            journalCell.className = 'literature-td-journal';
            journalCell.textContent = lit.journal || '';
            journalCell.title = lit.journal || '';
            
            // Attachments column: note / pdf / data / ocr icons
            const filesCell = document.createElement('td');
            filesCell.className = 'literature-td-files';
            const att = this.attachmentMap.get(lit.id);
            if (att) {
                LiteratureTable.appendAttachmentIcons(filesCell, att, t);
            }

            // Rank (star) column: always the last column of the row
            const rankCell = document.createElement('td');
            rankCell.className = 'literature-td-rank';
            this.appendRankCell(rankCell, lit);

            row.appendChild(idxCell);
            row.appendChild(yearCell);
            row.appendChild(authorCell);
            row.appendChild(titleCell);
            row.appendChild(journalCell);
            row.appendChild(filesCell);
            row.appendChild(rankCell);
            
            row.addEventListener('click', (e: MouseEvent) => {
                this.handleRowClick(e, lit);
            });
            
            row.addEventListener('contextmenu', (e: MouseEvent) => {
                e.preventDefault();
                this.callbacks.onLiteratureSelect?.(lit);
                this.showRowContextMenu(e.clientX, e.clientY, lit);
            });

            row.addEventListener('dblclick', (e: MouseEvent) => {
                e.preventDefault();
                if (this.selectedIds.has(lit.id)) {
                    this.selectedIds.delete(lit.id);
                } else {
                    this.selectedIds.add(lit.id);
                }
                this.lastClickedId = lit.id;
                this.updateSelection();
            });
            
            frag.appendChild(row);
        }
        tbody.appendChild(frag);
    }

    /**
     * Asynchronous batched rendering — yields to the browser between chunks
     * so large renders (e.g. after a group search returns 200+ entries)
     * don't block the main thread.
     */
    async renderItemsAsync(
        items: LiteratureEntry[],
        tbody: HTMLElement,
        currentLiterature: LiteratureEntry | null,
        chunkSize = 50,
        offset = 0,
    ): Promise<void> {
        if (items.length <= chunkSize) {
            this.renderItems(items, tbody, currentLiterature, offset);
            return;
        }
        const { t } = this.context;

        let pos = offset;
        let chunkIdx = 0;
        while (chunkIdx < items.length) {
            const chunk = items.slice(chunkIdx, chunkIdx + chunkSize);
            const frag = document.createDocumentFragment();
            for (let i = 0; i < chunk.length; i++) {
                frag.appendChild(this._createRow(chunk[i], currentLiterature, pos + i, t));
            }
            tbody.appendChild(frag);
            pos += chunk.length;
            chunkIdx += chunkSize;
            // Yield to browser for next frame to keep UI responsive
            if (chunkIdx < items.length) {
                await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
            }
        }
    }

    private _createRow(
        lit: LiteratureEntry,
        currentLiterature: LiteratureEntry | null,
        index: number,
        t: (key: string) => string,
    ): HTMLElement {
        const row = document.createElement('tr');
        row.className = 'literature-table-row' +
            (currentLiterature?.id === lit.id ? ' active' : '') +
            (this.selectedIds.has(lit.id) ? ' selected' : '');
        row.dataset.id = lit.id;

        const idxCell = document.createElement('td');
        idxCell.className = 'literature-td-index';
        idxCell.textContent = index.toString();

        const yearCell = document.createElement('td');
        yearCell.className = 'literature-td-year';
        yearCell.textContent = lit.year?.toString() || '';

        const authorCell = document.createElement('td');
        authorCell.className = 'literature-td-author';
        authorCell.textContent = lit.authors[0] || '';
        authorCell.title = lit.authors[0] || '';

        const titleCell = document.createElement('td');
        titleCell.className = 'literature-td-title';
        titleCell.textContent = lit.title || '';
        titleCell.title = lit.title || '';

        const journalCell = document.createElement('td');
        journalCell.className = 'literature-td-journal';
        journalCell.textContent = lit.journal || '';
        journalCell.title = lit.journal || '';

        const filesCell = document.createElement('td');
        filesCell.className = 'literature-td-files';
        const att = this.attachmentMap.get(lit.id);
        if (att) {
            LiteratureTable.appendAttachmentIcons(filesCell, att, t);
        }

        const rankCell = document.createElement('td');
        rankCell.className = 'literature-td-rank';
        this.appendRankCell(rankCell, lit);

        row.appendChild(idxCell);
        row.appendChild(yearCell);
        row.appendChild(authorCell);
        row.appendChild(titleCell);
        row.appendChild(journalCell);
        row.appendChild(filesCell);
        row.appendChild(rankCell);

        row.addEventListener('click', (e: MouseEvent) => {
            this.handleRowClick(e, lit);
        });
        row.addEventListener('contextmenu', (e: MouseEvent) => {
            e.preventDefault();
            this.callbacks.onLiteratureSelect?.(lit);
            this.showRowContextMenu(e.clientX, e.clientY, lit);
        });
        row.addEventListener('dblclick', (e: MouseEvent) => {
            e.preventDefault();
            if (this.selectedIds.has(lit.id)) {
                this.selectedIds.delete(lit.id);
            } else {
                this.selectedIds.add(lit.id);
            }
            this.lastClickedId = lit.id;
            this.updateSelection();
        });

        return row;
    }
    
    private handleRowClick(e: MouseEvent, lit: LiteratureEntry): void {
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            e.stopPropagation();
            if (this.selectedIds.has(lit.id)) {
                this.selectedIds.delete(lit.id);
            } else {
                this.selectedIds.add(lit.id);
            }
            this.lastClickedId = lit.id;
            this.updateSelection();
        } else if (e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            if (this.lastClickedId) {
                const rows = Array.from(this.container.querySelectorAll('.literature-table-row'));
                const lastIndex = rows.findIndex((r: Element) => (r as HTMLElement).dataset.id === this.lastClickedId);
                const currentIndex = rows.findIndex((r: Element) => (r as HTMLElement).dataset.id === lit.id);
                
                if (lastIndex !== -1 && currentIndex !== -1) {
                    const start = Math.min(lastIndex, currentIndex);
                    const end = Math.max(lastIndex, currentIndex);
                    
                    for (let i = start; i <= end; i++) {
                        const id = (rows[i] as HTMLElement).dataset.id;
                        if (id) this.selectedIds.add(id);
                    }
                }
            } else {
                this.selectedIds.add(lit.id);
            }
            this.lastClickedId = lit.id;
            this.updateSelection();
        } else {
            this.lastClickedId = lit.id;
            this.callbacks.onLiteratureSelect?.(lit);
        }
    }
    
    updateSelection(selectedIds?: Set<string>): void {
        if (selectedIds) {
            this.selectedIds = new Set(selectedIds);
        }
        const rows = this.container.querySelectorAll('.literature-table-row');
        rows.forEach((row: Element) => {
            const id = (row as HTMLElement).dataset.id || '';
            if (this.selectedIds.has(id)) {
                row.classList.add('selected');
            } else {
                row.classList.remove('selected');
            }
        });
        this.callbacks.onSelectionChange?.(new Set(this.selectedIds));
    }
    
    refreshSortHeaders(): void {
        const headers = this.container.querySelectorAll('th[data-field]');
        headers.forEach((th: Element) => {
            const field = (th as HTMLElement).dataset.field || '';
            const indicator = th.querySelector('.sort-indicator') as HTMLElement;
            if (!indicator) return;
            const sc = this.sortConfig.find(s => s.field === field);
            if (sc) {
                const order = this.sortConfig.indexOf(sc) + 1;
                indicator.textContent = sc.asc ? ` ▲${order}` : ` ▼${order}`;
            } else {
                indicator.textContent = '';
            }
        });
    }
    
    bindSortEvents(): void {
        const thead = this.container.querySelector('thead');
        if (!thead) return;

        thead.addEventListener('click', (e: Event) => {
            // Ignore clicks during column resize
            if (this._isColumnResizing) return;

            const th = (e.target as HTMLElement).closest('th[data-field]') as HTMLElement;
            if (!th) return;
            const field = th.dataset.field || '';
            this.handleSort(field, (e as MouseEvent).shiftKey);
        });
    }
    
    private handleSort(field: string, shiftKey: boolean): void {
        field = this.getSortField(field);
        const idx = this.sortConfig.findIndex(s => s.field === field);
        
        if (shiftKey) {
            if (idx !== -1) {
                // Toggle the direction of an existing sort (primary or secondary) independently
                this.sortConfig[idx].asc = !this.sortConfig[idx].asc;
            } else {
                this.sortConfig.push({ field, asc: true });
            }
        } else {
            if (idx === 0) {
                if (this.sortConfig[0].asc) {
                    this.sortConfig[0].asc = false;
                } else {
                    this.sortConfig.shift();
                }
            } else if (idx > 0) {
                this.sortConfig.splice(idx, 1);
            } else {
                this.sortConfig = [{ field, asc: true }];
            }
        }
        
        this.refreshSortHeaders();
        if (this.allLiterature.length > 0) {
            this.applySort(this.allLiterature);
            const filtered = this.getFilteredList();
            this.displayCount = Math.min(50, filtered.length);
            const tbody = this.container.querySelector('#literature-table-body') as HTMLElement;
            if (tbody) {
                tbody.innerHTML = '';
                if (filtered.length > 0) {
                    this.renderItems(filtered.slice(0, this.displayCount), tbody, this.currentLiterature);
                }
            }
        }
    }

    /**
     * Returns the sorted literature list, filtered by attachment checkbox if active.
     * Entries whose attachment status is not yet known (matchAttachments still
     * running) are included rather than excluded — they'll be narrowed down
     * once refreshAttachmentFilter() is called after matching completes.
     */
    private getFilteredList(): LiteratureEntry[] {
        if (!this.filterHasAttachment) return this.allLiterature;
        return this.allLiterature.filter(lit => {
            const att = this.attachmentMap.get(lit.id);
            if (!att) return true;  // unknown → include (conservative)
            return att.note || att.pdf || att.data || att.ocr;
        });
    }

    /** Bind the attachment-filter checkbox change event. */
    private bindFilterCheckbox(): void {
        const cb = this.container.querySelector('#literature-filter-attach') as HTMLInputElement | null;
        if (!cb) return;
        cb.addEventListener('change', () => {
            this.filterHasAttachment = cb.checked;
            this.rerenderFiltered();
        });
    }

    /** Re-render the table body with the current filter applied. */
    private rerenderFiltered(): void {
        const filtered = this.getFilteredList();
        this.displayCount = Math.min(50, filtered.length);
        const tbody = this.container.querySelector('#literature-table-body') as HTMLElement;
        if (tbody) {
            tbody.innerHTML = '';
            if (filtered.length > 0) {
                this.renderItems(filtered.slice(0, this.displayCount), tbody, this.currentLiterature);
            }
        }
        if (filtered.length > this.displayCount) {
            this.bindScrollEvent();
        }
    }

    /**
     * Called by LiteratureView after background attachment matching completes.
     * If the attachment filter is active, re-applies the filter so entries
     * whose status just became known are correctly shown/hidden.
     */
    refreshAttachmentFilter(): void {
        if (this.filterHasAttachment) {
            this.rerenderFiltered();
        }
    }
    
    private getSortField(field: string): 'year' | 'author' | 'title' | 'journal' | 'groups' | 'rank' {
        const valid = ['year', 'author', 'title', 'journal', 'groups', 'rank'];
        return valid.includes(field) ? field as any : 'year';
    }
    
    private applySort(literature: LiteratureEntry[]): void {
        if (this.sortConfig.length === 0) return;
        LiteratureTable.applySortTo(literature, this.sortConfig, this.context.storage);
    }

    /** Public: sort any literature array with a given multi-column sort config. */
    static applySortTo(
        literature: LiteratureEntry[],
        sortConfig: { field: string; asc: boolean }[],
        storage: any,
    ): void {
        if (sortConfig.length === 0) return;
        const validFields = ['year', 'author', 'title', 'journal', 'groups', 'rank'];
        literature.sort((a, b) => {
            for (const s of sortConfig) {
                const field = validFields.includes(s.field) ? s.field : 'year';
                const dir = s.asc ? 1 : -1;
                const valA = LiteratureTable._entryValue(a, field, storage);
                const valB = LiteratureTable._entryValue(b, field, storage);
                if (valA < valB) return -1 * dir;
                if (valA > valB) return 1 * dir;
            }
            return 0;
        });
    }

    private static _entryValue(
        entry: LiteratureEntry,
        field: string,
        storage: any,
    ): string | number {
        switch (field) {
            case 'year':
                return entry.year ?? -Infinity;
            case 'author':
                return (entry.authors[0] || '').toLowerCase();
            case 'title':
                return entry.title.toLowerCase();
            case 'journal':
                return entry.journal.toLowerCase();
            case 'rank':
                // Entries without a rank sort as 0 stars.
                return entry.rank ?? 0;
            case 'groups': {
                const groups: LiteratureGroup[] = storage?.getMatchedGroupsSync?.(entry) || matchGroups(entry, storage?.getGroups?.() || []);
                return groups.map(g => g.name).join(', ');
            }
            default:
                return 0;
        }
    }

    /** Expose current sort config so the view can re-apply it on refresh. */
    getSortConfig(): { field: string; asc: boolean }[] {
        return this.sortConfig;
    }

    // ── Column width resize ───────────────────────────────────

    private static readonly COLUMN_KEYS: Record<string, string> = {
        'literature-th-index': 'index',
        'literature-th-year': 'year',
        'literature-th-author': 'author',
        'literature-th-title': 'title',
        'literature-th-journal': 'journal',
        'literature-th-files': 'files',
        'literature-th-rank': 'rank',
    };

    private static readonly MIN_COL_WIDTH = 40;

    private getColumnKey(th: HTMLElement): string {
        const field = th.dataset.field;
        if (field) return field;
        for (const [cls, key] of Object.entries(LiteratureTable.COLUMN_KEYS)) {
            if (th.classList.contains(cls)) return key;
        }
        return '';
    }

    private applyColumnWidths(): void {
        const widths = this.context.settings.columnWidths || {};
        const headers = this.container.querySelectorAll<HTMLElement>('th');
        headers.forEach((th) => {
            const key = this.getColumnKey(th);
            if (key && widths[key]) {
                th.style.width = `${widths[key]}px`;
            }
        });
    }

    private attachResizeHandles(): void {
        const headers = this.container.querySelectorAll<HTMLElement>('th');
        headers.forEach((th) => {
            // Skip if handle already exists
            if (th.querySelector('.literature-resize-handle')) return;

            const handle = document.createElement('div');
            handle.className = 'literature-resize-handle';
            th.appendChild(handle);

            handle.addEventListener('mousedown', (e: MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
                this._isColumnResizing = true;
                this.startColumnResize(e, th);
            });

            // Stop click from bubbling to th → thead sort handler
            handle.addEventListener('click', (e: MouseEvent) => {
                e.stopPropagation();
            });
        });
    }

    private startColumnResize(e: MouseEvent, th: HTMLElement): void {
        const startX = e.clientX;
        const startWidth = th.offsetWidth;
        document.body.classList.add('literature-resizing');

        const onMouseMove = (ev: MouseEvent) => {
            const delta = ev.clientX - startX;
            const newWidth = Math.max(LiteratureTable.MIN_COL_WIDTH, startWidth + delta);
            th.style.width = `${newWidth}px`;
        };

        const onMouseUp = () => {
            document.body.classList.remove('literature-resizing');
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            this.persistColumnWidths();
            // Defer flag reset so any click event fires first
            setTimeout(() => { this._isColumnResizing = false; }, 0);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    }

    private persistColumnWidths(): void {
        const widths: Record<string, number> = {};
        const headers = this.container.querySelectorAll<HTMLElement>('th');
        headers.forEach((th) => {
            const key = this.getColumnKey(th);
            if (key) {
                widths[key] = th.offsetWidth;
            }
        });
        this.context.settings.columnWidths = widths;
        this.callbacks.onColumnWidthsChange?.(widths);
        layoutSettings.set('columnWidths', widths).catch(console.error);
    }

    private bindScrollEvent(): void {
        const tableWrapper = this.container.querySelector('.literature-table-wrapper') as HTMLElement;
        if (!tableWrapper) return;

        tableWrapper.addEventListener('scroll', () => {
            if (this.isLoading) return;
            const { scrollTop, scrollHeight, clientHeight } = tableWrapper;
            if (scrollTop + clientHeight >= scrollHeight - 50) {
                this.loadMore();
            }
        });
    }

    /**
     * Make the panel focusable and bind its keyboard shortcuts: row
     * navigation, Del (delete) and Esc (drop the selection).
     *
     * Bound on every render, not only when the list paginates — panel keys
     * must not depend on there being more than `displayCount` rows. Only the
     * scroll listener stays conditional (bindScrollEvent).
     */
    private bindKeyEvents(): void {
        const tableWrapper = this.container.querySelector('.literature-table-wrapper') as HTMLElement;
        if (!tableWrapper) return;

        tableWrapper.tabIndex = 0;

        tableWrapper.addEventListener('keydown', (e: KeyboardEvent) => {
            const rows = this.container.querySelectorAll('.literature-table-row');
            if (rows.length === 0) return;

            if (e.key === 'Delete') {
                // A control inside the panel (e.g. the attachment-filter
                // checkbox) keeps its own key handling — Del must not delete
                // literature while one of them holds the focus.
                const target = e.target as HTMLElement | null;
                if (target && (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))) {
                    return;
                }
                e.preventDefault();
                this.deleteByKeyboard();
                return;
            }

            if (e.key === 'Escape') {
                if (this.selectedIds.size > 0) {
                    e.preventDefault();
                    this.clearSelection();
                }
                return;
            }

            const activeIndex = Array.from(rows).findIndex((row: Element) => (row as HTMLElement).classList.contains('active'));
            let newIndex = activeIndex;

            switch (e.key) {
                case 'ArrowDown':
                    newIndex = Math.min(rows.length - 1, (activeIndex === -1 ? 0 : activeIndex + 1));
                    break;
                case 'ArrowUp':
                    newIndex = Math.max(0, (activeIndex === -1 ? 0 : activeIndex - 1));
                    break;
                case 'PageDown':
                    newIndex = Math.min(rows.length - 1, (activeIndex === -1 ? 0 : activeIndex + 10));
                    break;
                case 'PageUp':
                    newIndex = Math.max(0, (activeIndex === -1 ? 0 : activeIndex - 10));
                    break;
                case 'Home':
                    newIndex = 0;
                    break;
                case 'End':
                    newIndex = rows.length - 1;
                    break;
                default:
                    return;
            }

            if (newIndex !== activeIndex) {
                (rows[newIndex] as HTMLElement).click();
                (rows[newIndex] as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
    }

    /**
     * Del key: hand the gesture to the view, which owns the authoritative
     * selection and current-row state and decides between "delete the
     * selection" and "delete the current row". The entry passed here only
     * satisfies the callback signature.
     */
    private deleteByKeyboard(): void {
        const target = this.currentLiterature
            ?? this.allLiterature.find(l => this.selectedIds.has(l.id))
            ?? null;
        if (target) {
            this.callbacks.onLiteratureAction?.('deleteSelection', target);
        }
    }

    /** Drop the multi-selection (Esc); the view is notified via onSelectionChange. */
    private clearSelection(): void {
        this.selectedIds.clear();
        this.updateSelection();
    }

    /**
     * Refocus the panel. render() replaces the wrapper element, which drops
     * the focus the keyboard shortcuts depend on, so the view calls this after
     * a keyboard-driven re-render to keep chained key presses working.
     */
    focusPanel(): void {
        const tableWrapper = this.container.querySelector('.literature-table-wrapper') as HTMLElement | null;
        tableWrapper?.focus({ preventScroll: true });
    }
    
    private async loadMore(): Promise<void> {
        const filtered = this.getFilteredList();
        if (this.isLoading || this.displayCount >= filtered.length) return;
        
        this.isLoading = true;
        const newCount = Math.min(this.displayCount + this.loadMoreCount, filtered.length);
        const newItems = filtered.slice(this.displayCount, newCount);

        // Yield to browser before rendering to keep scroll smooth
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

        const tbody = this.container.querySelector('#literature-table-body') as HTMLElement;
        if (tbody) {
            // Pass the current displayCount as offset so the index column
            // continues sequentially (e.g. 51, 52, ...) instead of restarting.
            // The current row is passed too so it stays highlighted even when
            // it falls inside the appended chunk.
            this.renderItems(newItems, tbody, this.currentLiterature, this.displayCount);
        }
        
        this.displayCount = newCount;
        this.isLoading = false;
    }
    
    private showRowContextMenu(x: number, y: number, lit: LiteratureEntry): void {
        const { t, storage } = this.context;
        const menu = new Menu();
        
        menu.addItem((item) => {
            item.setTitle(t('batchOperations').replace('{n}', String(this.selectedIds.size)))
                .setDisabled(true);
        });
        
        if (this.selectedIds.size < 1) {
            // Single-row action: only offered while nothing is batch-selected
            // (with a selection the menu operates on that batch instead).
            menu.addItem((item) => {
                item.setTitle(t('edit'))
                    .setIcon('pencil')
                    .onClick(() => {
                        this.callbacks.onLiteratureAction?.('edit', lit);
                    });
            });

            menu.addItem((item) => {
                item.setTitle(t('selectItem'))
                    .setIcon('check')
                    .onClick(() => {
                        this.selectedIds.add(lit.id);
                        this.updateSelection();
                    });
            });
        }
        if (this.selectedIds.size > 0) {
            if (this.selectedIds.has(lit.id)) {
                menu.addItem((item) => {
                    item.setTitle(t('deselectItem'))
                        .setIcon('x')
                        .onClick(() => {
                            this.selectedIds.delete(lit.id);
                            this.updateSelection();
                        });
                });
                menu.addItem((item) => {
                    item.setTitle(t('deselectAllItem'))
                        .setIcon('x-square')
                        .onClick(() => {
                            this.clearSelection();
                        });
                });
            } else {
                menu.addItem((item) => {
                    item.setTitle(t('selectItem'))
                        .setIcon('check')
                        .onClick(() => {
                            this.selectedIds.add(lit.id);
                            this.updateSelection();
                        });
                });
            }
	}
        
        menu.addItem((item) => {
            item.setTitle(t('selectAllItem'))
                .setIcon('check-square')
                .onClick(() => {
                    this.callbacks.onLiteratureAction?.('selectAll', lit);
                });
        });

        if (this.selectedIds.size > 0) {
            menu.addItem((item) => {
                item.setTitle(t('generateGraph'))
                    .setIcon('layout-dashboard')
                    .onClick(() => {
                        this.callbacks.onLiteratureAction?.('batchGenerateGraph', lit);
                    });
            });

            menu.addItem((item) => {
                item.setTitle(t('exportAttachments'))
                    .setIcon('download')
                    .onClick(() => {
                        this.callbacks.onLiteratureAction?.('batchExportPdfs', lit);
                    });
            });

            menu.addItem((item) => {
                item.setTitle(t('exportToVault'))
                    .setIcon('folder-symlink')
                    .onClick(() => {
                        this.callbacks.onLiteratureAction?.('exportToVault', lit);
                    });
            });
        }

        // Destructive group. "Delete this literature" always targets the
        // right-clicked row, regardless of what else is selected; the batch
        // variant only exists while a selection does.
        menu.addSeparator();

        menu.addItem((item) => {
            item.setTitle(t('deleteThisTitle'))
                .setIcon('trash-2')
                .setWarning(true)
                .onClick(() => {
                    this.callbacks.onLiteratureAction?.('deleteThis', lit);
                });
        });

        if (this.selectedIds.size > 0) {
            menu.addItem((item) => {
                item.setTitle(t('batchDeleteTitle'))
                    .setIcon('trash-2')
                    .setWarning(true)
                    .onClick(() => {
                        this.callbacks.onLiteratureAction?.('batchDelete', lit);
                    });
            });
        }
        
        menu.showAtPosition({ x, y });
    }
}
