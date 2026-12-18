import { ItemView, Notice } from 'obsidian';
import { LiteratureEntry, LiteratureSettings, SearchScope, NEW_MODIFIED_GROUP_ID } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { LiteratureActions, LiteratureActionContext } from '../utils/literatureActions';
import { parseQuery, evaluateScopedQuery } from '../utils/queryParser';
import { layoutSettings } from '../settings/layoutSettings';
import { settingsFile } from '../settings/settingsFile';
import { t as translate } from '../lang';
import { LiteratureToolbar } from './LiteratureToolbar';
import { LiteratureTable } from './LiteratureTable';
import { literatureSelection, SelectionChange, SelectionSnapshot } from './literatureSelection';
import { LiteratureMisc } from './LiteratureMisc';
import { LiteratureDetails } from './LiteratureDetails';
import { PubMedModal } from '../modal/PubMedModal';
import { SettingsModal } from '../settings/SettingsModal';
import { ViewContext } from './types';

export class LiteratureView extends ItemView {
    app: any;
    storage: LiteratureStorage;
    settings: LiteratureSettings;
    
    searchQuery: string = '';
    /** Search scope of the toolbar dropdown (session-only, defaults to all fields). */
    searchScope: SearchScope = 'all';
    /**
     * Group / keyword selection mirrors. The shared store is the source of
     * truth (the docked sidebar view owns the picking UI); these fields are
     * written only by the subscription below and read everywhere else.
     */
    selectedGroup: string | null = null;
    selectedKeyword: string | null = null;
    /**
     * Id of the row that should receive focus after a delete (snapshotted
     * from the displayed table BEFORE the async delete). The next render's
     * detail-sync looks it up in the rebuilt list by id, so it survives
     * concurrent rebuilds that happen during the delete's awaits.
     */
    private pendingFocusId: string | null = null;
    /**
     * When set, the next render unconditionally focuses the first row —
     * used by group switches so no previous selection (or a selection made
     * by a concurrent render during the switch's awaits) survives.
     */
    private forceFirstRowOnNextRender = false;
    
    allLiterature: LiteratureEntry[] = [];
    currentLiterature: LiteratureEntry | null = null;
    selectedIds: Set<string> = new Set();
    
    tableHeight: number = 40;
    miscPanelWidth: number = 200;
    detailFontSize: number = 14;
    listFontSize: number = 14;
    showRightPanel: boolean = true;

    private toolbar: LiteratureToolbar | null = null;
    private table: LiteratureTable | null = null;
    private detailLeft: LiteratureDetails | null = null;
    private detail: LiteratureMisc | null = null;
    /** Unsubscribes from the shared group / keyword selection (see onOpen). */
    private unsubscribeSelection: (() => void) | null = null;

    /**
     * Attachment status shown in the current table render. Rendered
     * immediately (possibly stale); the background matcher refreshes it and
     * updates only the changed rows via LiteratureTable.updateAttachmentCell.
     */
    private attachmentStatus: Map<string, { note: boolean; pdf: boolean; data: boolean; ocr: boolean }> | null = null;
    /** Guards concurrent background matches — only the newest result is applied. */
    private attachmentMatchToken = 0;
    /** Guards the background group-index build against re-entry. */
    private groupIndexBuilding = false;

    private onFileModified: ((file: any) => Promise<void>) | null = null;
    private _sortClickHandler: ((e: Event) => void) | null = null;
    private actionHandler: LiteratureActions;
    /**
     * Entry ids this view wrote itself (star clicks) → timestamp. The vault
     * 'modify' event a write produces is then ignored, because the storage
     * entry and the row already show the new value: re-rendering here would
     * flash the loading skeleton on every click.
     */
    private selfWrites: Map<string, number> = new Map();
    private static readonly SELF_WRITE_WINDOW_MS = 2000;
    
    t: (key: string) => string;
    
    constructor(leaf: any, app: any, storage: LiteratureStorage, settings: LiteratureSettings) {
        super(leaf);
        this.app = app;
        this.storage = storage;
        this.settings = settings;
        this.t = (key: string) => translate(this.app, key);
        const actionContext: LiteratureActionContext = {
            app: this.app,
            storage: this.storage,
            settings: this.settings,
            t: this.t,
        };
        this.actionHandler = new LiteratureActions(actionContext);
        this.loadLayout();
        // When the persisted PDF association refreshes in the background
        // (e.g. a PDF was added), update only the changed attachment rows and
        // re-render the right panel so its file list mirrors the index.
        storage.onPdfIndexUpdated(() => {
            if (this.table && this.allLiterature.length > 0) {
                void this.matchAttachments(this.attachmentMatchToken, this.allLiterature);
            }
            if (this.detail && this.currentLiterature) {
                void this.detail.render(this.currentLiterature, this.showRightPanel);
            }
        });
    }
    
    getViewType(): string {
        return 'literature-view';
    }
    
    getDisplayText(): string {
        return this.app.vault.getName() + '/' +  this.t('pluginName');
    }
    
    async onOpen(): Promise<void> {
        // Adopt the shared selection BEFORE the first render, so a tab opened
        // while the docked sidebar already points at a group shows that group.
        // A group deleted in the meantime is dropped first, so the list is not
        // rendered empty for a group that no longer exists.
        const snapshot = literatureSelection.getSnapshot();
        this.selectedGroup = snapshot.group;
        this.selectedKeyword = snapshot.keyword;
        this.dropInvalidGroupSelection();
        await this.render();
        // Document-level keys, registered once per open (registerDomEvent
        // removes them again on unload). See handleKeyDown for why they are
        // bound on the document rather than on this view's container.
        this.registerDomEvent(this.containerEl.ownerDocument, 'keydown', (e: KeyboardEvent) => this.handleKeyDown(e));
        // Follow the group / keyword picked in the docked sidebar (or another
        // tab). Subscribed once per open, not per render.
        this.unsubscribeSelection = literatureSelection.subscribe((snapshot, change) => this.onSelectionChanged(snapshot, change));
    }
    
    onSettingsChanged(): void {
        const oldDetail = this.detailFontSize;
        const oldList = this.listFontSize;
        this.detailFontSize = this.settings.detailFontSize || 14;
        this.listFontSize = this.settings.listFontSize || 14;
        // Only refresh if UI-affecting settings actually changed
        if (this.detailFontSize !== oldDetail || this.listFontSize !== oldList) {
            this.renderLiteratureList();
        }
    }
    
    async onClose(): Promise<void> {
        this.unsubscribeSelection?.();
        this.unsubscribeSelection = null;
        if (this.onFileModified) {
            this.app.vault.off('modify', this.onFileModified);
        }
        const thead = this.containerEl?.querySelector('thead');
        if (thead && this._sortClickHandler) {
            thead.removeEventListener('click', this._sortClickHandler as EventListener);
        }
        await layoutSettings.mergeFromSettings(this.settings);
    }
    
    loadLayout(): void {
        delete (this.settings as any).sidebarCollapsed;
        this.tableHeight = this.settings.tableHeight || 40;
        this.miscPanelWidth = this.settings.miscPanelWidth || 200;
        this.detailFontSize = this.settings.detailFontSize || 14;
        this.listFontSize = this.settings.listFontSize || 14;
        this.showRightPanel = this.settings.showRightPanel ?? true;
    }
    
    async saveLayout(key: string, value: any): Promise<void> {
        (this.settings as any)[key] = value;
        if (key === 'detailFontSize') {
            this.detailFontSize = value;
        } else if (key === 'listFontSize') {
            this.listFontSize = value;
        } else if (key === 'tableHeight') {
            this.tableHeight = value;
        } else if (key === 'miscPanelWidth') {
            this.miscPanelWidth = value;
        } else if (key === 'showRightPanel') {
            this.showRightPanel = value;
        }

        if (key === 'detailFontSize' || key === 'listFontSize') {
            // Font sizes are non-layout settings: they live in
            // config/settings.json (SETTINGS_KEYS), not config/views.json —
            // writing them through layoutSettings would silently drop them.
            await settingsFile.save(this.settings);
        } else {
            await layoutSettings.set(key as any, value);
        }
    }
    
    async render(): Promise<void> {
        const { containerEl } = this;
        containerEl.empty();
        
        containerEl.innerHTML = `
            <div class="literature-view">
                <div class="literature-toolbar" id="toolbar-container"></div>
                <div class="literature-content">
                    <div class="literature-main">
                        <div class="literature-table-container" id="table-container"></div>
                        <div class="literature-splitter" id="table-splitter"></div>
                        <div class="literature-detail" id="detail-container">
                            <div class="literature-detail-split">
                                <div class="literature-detail-left" id="detail-left-container"></div>
                                <div class="literature-detail-splitter" id="detail-splitter"></div>
                                <div class="literature-detail-right" id="detail-right-container"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        const context: ViewContext = {
            app: this.app,
            storage: this.storage,
            settings: this.settings,
            t: this.t,
        };
        
        const toolbarContainer = containerEl.querySelector('#toolbar-container') as HTMLElement;
        const tableContainer = containerEl.querySelector('#table-container') as HTMLElement;
        const detailLeftContainer = containerEl.querySelector('#detail-left-container') as HTMLElement;
        const detailRightContainer = containerEl.querySelector('#detail-right-container') as HTMLElement;
        
        this.toolbar = new LiteratureToolbar(context, toolbarContainer, {
            onSearch: (query) => this.handleSearch(query),
            onSearchExecute: () => this.executeSearch(),
            onSearchScopeChange: (scope) => this.handleSearchScopeChange(scope),
            onOpenSettings: () => this.openSettingsModal(),
            onImport: async () => {
                await this.refreshAfterEntryChange();
            },
            onNew: async () => {
                await this.refreshAfterEntryChange();
            },
            onPubMedQuery: () => {
                new PubMedModal(this.app, this.storage, () => {
                    this.refreshAfterEntryChange();
                }, this.settings.pubmedApiKey || '').open();
            },
        });
        this.toolbar.render();

        this.table = new LiteratureTable(context, tableContainer, {
            onLiteratureSelect: (lit) => this.handleLiteratureSelect(lit),
            onSelectionChange: (ids) => this.selectedIds = ids,
            onLiteratureAction: (action, lit, extra) => this.handleLiteratureAction(action, lit, extra),
            onColumnWidthsChange: (columnWidths) => this.saveLayout('columnWidths', columnWidths),
        });

        this.detailLeft = new LiteratureDetails(context, detailLeftContainer, {
            onLiteratureAction: (action: string, lit: LiteratureEntry, extra?: any) => this.handleLiteratureAction(action, lit, extra),
        });

        this.detail = new LiteratureMisc(context, detailRightContainer, {
            onLiteratureAction: (action: string, lit: LiteratureEntry, extra?: any) => this.handleLiteratureAction(action, lit, extra),
        });
        
        this.bindTableSplitter();
        this.bindDetailSplitter();
        this.bindFileModifiedListener();
        await this.renderLiteratureList();
    }
    

    private bindTableSplitter(): void {
        const splitter = this.containerEl.querySelector('#table-splitter');
        const tableContainer = this.containerEl.querySelector('#table-container');
        const main = this.containerEl.querySelector('.literature-main');
        
        let isDragging = false;
        
        splitter?.addEventListener('mousedown', (e) => {
            isDragging = true;
            e.preventDefault();
            
            const onMouseMove = (e: MouseEvent) => {
                if (!isDragging) return;
                const rect = (main as HTMLElement).getBoundingClientRect();
                const y = e.clientY - rect.top;
                const height = rect.height;
                const splitterHeight = 6;
                
                let tableHeight = y - splitterHeight / 2;
                tableHeight = Math.max(100, Math.min(height - 100, tableHeight));
                
                (tableContainer as HTMLElement).style.height = `${tableHeight}px`;
            };
            
            const onMouseUp = () => {
                isDragging = false;
                const tc = tableContainer as HTMLElement;
                const m = main as HTMLElement;
                if (tc && m) {
                    const percentage = (tc.offsetHeight / m.offsetHeight) * 100;
                    this.tableHeight = Math.round(percentage);
                    this.saveLayout('tableHeight', this.tableHeight).catch(console.error);
                }
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };
            
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    }
    
    private bindDetailSplitter(): void {
        const splitter = this.containerEl.querySelector('#detail-splitter') as HTMLElement;
        const left = this.containerEl.querySelector('#detail-left-container') as HTMLElement;
        const right = this.containerEl.querySelector('#detail-right-container') as HTMLElement;
        const split = this.containerEl.querySelector('.literature-detail-split') as HTMLElement;

        if (!splitter || !left || !right || !split) return;

        let isDragging = false;
        let startX = 0;
        let startRightWidth = 0;
        let containerWidth = 0;
        const MIN_WIDTH = 150;

        // Initialize: right panel fixed width, left panel flex-fill
        const applyInitialLayout = () => {
            if (split.offsetWidth > 0) {
                containerWidth = split.offsetWidth;
                // Right panel: fixed width (flex: 0 0 {width}px)
                const rightWidth = Math.min(this.miscPanelWidth, containerWidth - MIN_WIDTH - 6);
                right.style.flex = `0 0 ${rightWidth}px`;
                right.style.minWidth = `${MIN_WIDTH}px`;
                // Left panel: flex-fill (flex: 1 1 auto)
                left.style.flex = '1 1 auto';
                left.style.minWidth = `${MIN_WIDTH}px`;
                left.style.width = '';
            }
        };

        // Apply initial layout
        applyInitialLayout();

        // Re-apply on container resize (window/layout change)
        const resizeObserver = new ResizeObserver(() => {
            if (!isDragging && split.offsetWidth > 0) {
                containerWidth = split.offsetWidth;
                const currentRightWidth = right.getBoundingClientRect().width;
                // Ensure right panel doesn't overflow
                const maxRight = containerWidth - MIN_WIDTH - 6;
                if (currentRightWidth > maxRight) {
                    right.style.flex = `0 0 ${maxRight}px`;
                }
            }
        });
        resizeObserver.observe(split);

        splitter.addEventListener('mousedown', (e: MouseEvent) => {
            isDragging = true;
            e.preventDefault();

            startX = e.clientX;
            startRightWidth = right.getBoundingClientRect().width;
            containerWidth = split.getBoundingClientRect().width;

            document.body.style.cursor = 'ew-resize';
            document.body.style.userSelect = 'none';

            const onMouseMove = (ev: MouseEvent) => {
                if (!isDragging) return;
                // Drag right: moving left shrinks right, moving right expands right
                const deltaX = startX - ev.clientX;
                let newRightWidth = startRightWidth + deltaX;
                newRightWidth = Math.max(MIN_WIDTH, Math.min(containerWidth - MIN_WIDTH - 6, newRightWidth));

                // Only change right panel width; left panel auto-fills due to flex: 1
                right.style.flex = `0 0 ${newRightWidth}px`;
            };

            const onMouseUp = () => {
                if (!isDragging) return;
                isDragging = false;
                document.body.style.cursor = '';
                document.body.style.userSelect = '';

                const finalRightWidth = Math.round(right.getBoundingClientRect().width);
                this.miscPanelWidth = finalRightWidth;
                this.saveLayout('miscPanelWidth', finalRightWidth).catch(console.error);

                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    }
    
    private bindFileModifiedListener(): void {
        if (this.onFileModified) {
            this.app.vault.off('modify', this.onFileModified);
        }

        this.onFileModified = async (file: any) => {
            if (!file.path?.endsWith('.md')) return;
            // Only literature entry files affect the list; editing other
            // notes must not trigger a full re-render.
            if (!file.path.startsWith(this.storage.paths.entries + '/')) return;

            const id = file.name?.replace(/\.md$/, '');
            // Our own write (star click): the entry and its row already show
            // the new value, so skip the reload + re-render below.
            if (id && this.isRecentSelfWrite(id)) return;

            await this.storage.handleEntryModified(file);
            this.renderLiteratureList();
            if (id && this.currentLiterature?.id === id) {
                const updated = this.storage.getLiteratureById(id);
                if (updated) {
                    this.currentLiterature = updated;
                    this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
                    this.detail?.render(this.currentLiterature, this.showRightPanel);
                }
            }
        };

        
        this.app.vault.on('modify', this.onFileModified);
    }

    /** Remember a write this view is about to make to an entry file. */
    private markSelfWrite(id: string): void {
        const now = Date.now();
        // Drop expired markers so the map cannot grow with usage.
        for (const [key, at] of this.selfWrites) {
            if (now - at > LiteratureView.SELF_WRITE_WINDOW_MS) this.selfWrites.delete(key);
        }
        this.selfWrites.set(id, now);
    }

    /**
     * True while the given entry was written by this view moments ago.
     * Stale markers (a watcher event that never arrived) are dropped so a
     * later external edit of the same file still refreshes the list.
     */
    private isRecentSelfWrite(id: string): boolean {
        const at = this.selfWrites.get(id);
        if (at === undefined) return false;
        if (Date.now() - at < LiteratureView.SELF_WRITE_WINDOW_MS) return true;
        this.selfWrites.delete(id);
        return false;
    }
    
    /**
     * Document-level key handling for the panel.
     *
     * Obsidian listens for Escape on `window` and — unless the event has
     * already been default-prevented — activates the most recently used
     * "navigation" leaf. That is how a static ItemView hands focus back to the
     * last note/PDF tab, and why Escape inside this panel used to jump to
     * another tab. A document listener runs before the window listener
     * (document bubbles before window), so claiming the key here keeps Escape
     * inside the panel.
     */
    handleKeyDown(e: KeyboardEvent): void {
        if (!this.ownsKeyboardEvent(e)) return;

        if (e.key === 'Escape') {
            // A deeper handler (e.g. the table dropping its checkbox
            // selection) already claimed the key.
            if (e.defaultPrevented) return;
            if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            // A modal, prompt or context menu on top owns the key.
            if (this.hasOpenOverlay()) return;
            e.preventDefault();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
            // Text fields and overlays keep their own select-all.
            if (this.hasOpenOverlay() || this.isTextEntryTarget(e.target as HTMLElement | null)) return;
            e.preventDefault();
            this.toggleSelectAll();
        }
    }

    /**
     * Whether a document-level key press was aimed at this panel. Focus inside
     * the panel is the primary signal; when nothing is focused (e.g. the user
     * clicked the detail text) the active tab decides. Without this guard the
     * keys would also be hijacked from a note editor or another tab.
     */
    private ownsKeyboardEvent(e: KeyboardEvent): boolean {
        const doc = this.containerEl.ownerDocument;
        const active = doc.activeElement as HTMLElement | null;
        if (active && this.containerEl.contains(active)) return true;
        const nothingFocused = !active || active === doc.body || active === doc.documentElement;
        if (!nothingFocused) return false;
        return this.app.workspace.getActiveViewOfType(LiteratureView) === this;
    }

    /** True while a modal, prompt, suggestion or context menu is on top. */
    private hasOpenOverlay(): boolean {
        return !!this.containerEl.ownerDocument.querySelector('.modal-container, .prompt, .suggestion-container, .menu');
    }

    /** Text entry targets keep their native keyboard behaviour. */
    private isTextEntryTarget(el: HTMLElement | null): boolean {
        if (!el) return false;
        return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
    }
    
    private toggleSelectAll(): void {
        const ids = this.actionHandler.selectAllInGroup(this.selectedGroup, this.allLiterature, this.storage.getGroups());
        // Toggle: if all visible items are already selected, deselect all
        const allSelected = ids.length > 0 && ids.every(id => this.selectedIds.has(id));
        if (allSelected) {
            this.selectedIds.clear();
        } else {
            this.selectedIds = new Set(ids);
        }
        this.table?.updateSelection(this.selectedIds);
    }

    private handleSearch(query: string): void {
        this.searchQuery = query;
    }

    private async executeSearch(): Promise<void> {
        await this.renderLiteratureList();
    }

    /**
     * Scope dropdown changed. Scope is session-only (not persisted). When a
     * query is already active, re-run it under the new scope immediately.
     */
    private async handleSearchScopeChange(scope: SearchScope): Promise<void> {
        this.searchScope = scope;
        if (this.searchQuery?.trim()) {
            await this.renderLiteratureList();
        }
    }

    /** Open the toolbar settings modal (⚙️). */
    private openSettingsModal(): void {
        const plugin = (this.app as any).plugins?.plugins?.['obsidian-literature'];
        if (!plugin) {
            new Notice(this.t('pluginNotFound'));
            return;
        }
        new SettingsModal(this.app, plugin, () => literatureSelection.notifyGroupsChanged()).open();
    }

    /**
     * Re-render after entries were added (import / new / PubMed). The storage
     * layer maintains group/search caches incrementally per entry, so the
     * first render already reflects the change — no full group-index rebuild
     * (rg per group) and no full search re-run is needed here.
     */
    private async refreshAfterEntryChange(): Promise<void> {
        await this.renderLiteratureList();
    }

    /** Query used for detail highlighting. */
    private getHighlightQuery(): string {
        return this.searchQuery;
    }

    /**
     * Group / keyword picked in the docked sidebar (or inherited from another
     * tab): mirror it into this view and re-render.
     */
    private onSelectionChanged(snapshot: SelectionSnapshot, change: SelectionChange): void {
        // `entries` only feeds the sidebar's keyword panel. Re-rendering for it
        // would make two literature tabs ping-pong: render → publish → render.
        if (change.entriesChanged && !change.groupChanged && !change.keywordChanged && !change.groupsChanged) {
            return;
        }

        this.selectedGroup = snapshot.group;
        this.selectedKeyword = snapshot.keyword;

        if (change.groupChanged) {
            // Unconditionally focus the first row of the newly selected group —
            // never let a previous selection survive the group switch.
            this.forceFirstRowOnNextRender = true;
            this.currentLiterature = null;
            this.pendingFocusId = null;
            this.table?.setCurrentLiterature(null);
        }

        this.refreshGroups();
    }

    /**
     * Shared refresh after any group change (create / edit / delete), from the
     * sidebar, the manage dialog or the settings tab.
     */
    private refreshGroups(): void {
        this.dropInvalidGroupSelection();
        if (this.storage.isGroupIndexStale() && this.groupIndexBuilding) {
            // A build is already in flight for this view, so the stale check in
            // renderLiteratureList skips scheduling another one — while that
            // build clears the dirty flag on completion. Without this re-render
            // the group membership would stay at its pre-edit value for good.
            void this.storage.ensureGroupIndexReady().then(() => {
                if (this.containerEl?.isConnected) void this.renderLiteratureList();
            });
        }
        void this.renderLiteratureList();
    }

    /**
     * Deleting a group also deletes its sub-groups, so the selection can be
     * gone even when it no longer matches the deleted group itself. Validating
     * against the group list covers every entry point instead.
     */
    private dropInvalidGroupSelection(): void {
        if (this.selectedGroup === null) return;
        if (this.selectedGroup === NEW_MODIFIED_GROUP_ID) return;
        if (this.storage.getGroups().some(g => g.id === this.selectedGroup)) return;
        this.selectedGroup = null;
        this.selectedKeyword = null;
        // Mirror the fallback into the shared selection so the sidebar
        // highlight and the other tabs follow (no-op when already null there).
        literatureSelection.setGroup(null);
    }

    private handleLiteratureSelect(lit: LiteratureEntry): void {
        this.currentLiterature = lit;
        this.table?.updateSelection(this.selectedIds);
        this.table?.setCurrentLiterature(lit);
        this.detailLeft?.render(lit, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
        this.detail?.render(lit, this.showRightPanel);
    }
    
    /**
     * Delete one entry and point the panel at its neighbour.
     *
     * The adjacent displayed row is snapshotted BEFORE the async delete: the
     * view list can be rebuilt by concurrent renders during the confirm modal
     * or the storage operations, so reading it afterwards may miss the deleted
     * row entirely. Returns true when the entry was actually removed (the
     * caller decides whether to re-render).
     *
     * Shared by the detail-panel delete and the row context menu, which differ
     * only in whether the deleted id is pruned from the multi-selection.
     */
    private async deleteEntryAndRefocus(lit: LiteratureEntry): Promise<boolean> {
        const adjSnapshot = this.table?.getAdjacentEntry(new Set([lit.id])) ?? null;
        const deleted = await this.actionHandler.deleteCurrentLiterature(lit);
        if (!deleted) return false;
        if (adjSnapshot) {
            this.currentLiterature = adjSnapshot;
            this.pendingFocusId = adjSnapshot.id;
            this.table?.setCurrentLiterature(adjSnapshot);
        }
        return true;
    }

    private async handleLiteratureAction(action: string, lit: LiteratureEntry, extra?: any): Promise<void> {
        switch (action) {
            case 'adjustFontSize':
                // extra carries the size already applied to the container CSS.
                // The live value updates in memory on every wheel event; only
                // the debounced call (persist) touches settings.json.
                if (extra && typeof extra.size === 'number') {
                    this.detailFontSize = extra.size;
                    if (extra.persist) {
                        await this.saveLayout('detailFontSize', extra.size);
                    }
                }
                // No re-render needed — LiteratureDetails applied the change directly
                break;
            case 'openNote':
                // Opening a specific note (extra.path); without it the entry's
                // highest-numbered note opens.
                await this.actionHandler.openNote(lit, extra?.path);
                break;
            case 'openNoteMenu':
                // The note button / context-menu item: pick an existing note or
                // create the next one. extra is the viewport anchor.
                await this.actionHandler.openNoteMenu(lit, extra);
                break;
            case 'openDataFolder':
                await this.actionHandler.openDataFolder(lit);
                break;
            case 'edit':
                await this.actionHandler.editLiterature(lit);
                break;
            case 'setRank':
                // Star click. The table already repainted the row, so this only
                // persists the value — and the vault 'modify' event that write
                // causes is ignored (see onFileModified), which keeps the panel
                // from flashing its loading skeleton on every click.
                if (typeof extra === 'number') {
                    this.markSelfWrite(lit.id);
                    await this.storage.setRank(lit.id, extra);
                }
                break;
            case 'delete':
                // Detail-panel delete: keep the rest of the selection alone.
                if (await this.deleteEntryAndRefocus(lit)) {
                    this.renderLiteratureList();
                }
                break;
            case 'deleteThis':
                // Row context menu: same delete, but also prune the id from the
                // multi-selection so later batch actions cannot target a row
                // that no longer exists.
                if (await this.deleteEntryAndRefocus(lit)) {
                    this.selectedIds.delete(lit.id);
                    this.renderLiteratureList();
                }
                break;
            case 'refreshDetail':
                this.detailLeft?.render(lit, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
                this.detail?.render(lit, this.showRightPanel);
                break;
            case 'selectAll':
                this.toggleSelectAll();
                break;
            case 'batchDelete':
                // Snapshot the adjacent displayed row before the async batch.
                const batchDelIds = new Set(this.selectedIds);
                const adjBatchSnapshot = this.table?.getAdjacentEntry(batchDelIds) ?? null;
                const batchDeleted = await this.actionHandler.batchDelete(this.selectedIds);
                if (batchDeleted) {
                    this.selectedIds.clear();
                    if (adjBatchSnapshot) {
                        this.currentLiterature = adjBatchSnapshot;
                        this.pendingFocusId = adjBatchSnapshot.id;
                        this.table?.setCurrentLiterature(adjBatchSnapshot);
                    }
                    this.renderLiteratureList();
                }
                break;
            case 'deleteSelection': {
                // Del key on the list panel: the selection when there is one,
                // otherwise the current row. Same async order as the other
                // delete paths — the adjacent row is snapshotted BEFORE the
                // await, since concurrent renders can rebuild the list while
                // the delete is in flight.
                const ids = this.selectedIds.size > 0
                    ? new Set(this.selectedIds)
                    : (this.currentLiterature ? new Set([this.currentLiterature.id]) : new Set<string>());
                if (ids.size === 0) break;

                const adjKeySnapshot = this.table?.getAdjacentEntry(ids) ?? null;
                const keyDeleted = await this.actionHandler.deleteSelection(ids);
                if (keyDeleted) {
                    this.selectedIds.clear();
                    if (adjKeySnapshot) {
                        this.currentLiterature = adjKeySnapshot;
                        this.pendingFocusId = adjKeySnapshot.id;
                        this.table?.setCurrentLiterature(adjKeySnapshot);
                    }
                    await this.renderLiteratureList();
                }
                // Both paths lose the focus — the re-render replaces the panel
                // element, and the confirmation dialog leaves it on the modal —
                // so hand it back for the next key press.
                this.table?.focusPanel();
                break;
            }
            case 'batchGenerateGraph':
                await this.actionHandler.batchGenerateGraph(this.selectedIds);
                break;
            case 'batchExportPdfs':
                // Snapshot the set before the await (folder picker lives
                // inside the handler); a concurrent render may clear it.
                await this.actionHandler.batchExportPdfs(new Set(this.selectedIds));
                break;
            case 'exportToVault':
                // Same snapshot rule: the vault picker is awaited inside.
                await this.actionHandler.exportToVault(new Set(this.selectedIds));
                break;
            case 'aiAnalyzeSection':
                if (extra?.sectionId && extra?.pdfFileName) {
                    await this.actionHandler.aiAnalyzeSection(lit, extra.sectionId, extra.pdfFileName);
                }
                break;
        }
    }
    
    /**
     * Background attachment matching: query the storage (O(n) index lookups),
     * then update only the rows whose attachment status changed. A stale
     * token (a newer render happened meanwhile) discards the result.
     */
    private async matchAttachments(
        token: number,
        entries: LiteratureEntry[],
    ): Promise<void> {
        let map: Map<string, { note: boolean; pdf: boolean; data: boolean; ocr: boolean }>;
        try {
            map = await this.storage.getAttachmentMap(entries);
        } catch (e) {
            console.error('Failed to match attachments:', e);
            return;
        }
        if (token !== this.attachmentMatchToken || !this.table) return;
        const prev = this.attachmentStatus;
        this.attachmentStatus = map;
        for (const lit of entries) {
            const cur = map.get(lit.id);
            const old = prev?.get(lit.id);
            if (!old || old.note !== cur?.note || old.pdf !== cur?.pdf
                || old.data !== cur?.data || old.ocr !== cur?.ocr) {
                this.table.updateAttachmentCell(lit.id, cur ?? { note: false, pdf: false, data: false, ocr: false });
            }
        }
        // After attachment data is fully populated, re-apply the attachment
        // filter so entries whose status just became known are shown/hidden.
        this.table.refreshAttachmentFilter();
    }

    /**
     * Entries of the currently selected group: the pseudo "New / Modified"
     * group or a real group (effective keywords). Returns [] for a missing
     * group. Caller must check selectedGroup first.
     */
    /** Monotonic token for renderLiteratureList; stale async renders bail out. */
    private listRenderSeq = 0;

    private async getSelectedGroupEntries(): Promise<LiteratureEntry[]> {
        if (this.selectedGroup === NEW_MODIFIED_GROUP_ID) {
            return this.storage.getSessionModifiedEntries();
        }
        const group = this.selectedGroup ? this.storage.getEffectiveGroup(this.selectedGroup) : null;
        return group ? this.storage.searchGroupEntries(group) : [];
    }

    private async renderLiteratureList(): Promise<void> {
        const containerEl = this.containerEl;
        const tbody = containerEl.querySelector('#literature-table-body');
        const renderSeq = ++this.listRenderSeq;

        // Capture the scroll position BEFORE the skeleton replaces the rows
        // (the skeleton collapses the scrollbar). Passed to the table so a
        // same-view re-render restores it instead of jumping to the top.
        const tableWrapper = containerEl.querySelector('.literature-table-wrapper') as HTMLElement | null;
        const preservedScrollTop = tableWrapper?.scrollTop ?? 0;
        
        if (tbody) {
            tbody.innerHTML = `
                <tr class="literature-loading-row">
                    <td colspan="7">
                        <div style="padding: 20px;">
                            <div class="literature-skeleton" style="height: 20px; width: 30%; margin-bottom: 8px;"></div>
                            <div class="literature-skeleton" style="height: 16px; width: 50%; margin-bottom: 8px;"></div>
                            <div class="literature-skeleton" style="height: 16px; width: 70%;"></div>
                        </div>
                    </td>
                </tr>
            `;
        }
        
        // Group-match index: do NOT block the render on it. When stale or
        // missing (first build runs rg per group), build it in the background
        // and re-render once, so the group-aware sort becomes correct shortly
        // after the list appears. groupIndexBuilding guards against a
        // rebuild-loop when the build keeps failing.
        if (this.storage.isGroupIndexStale() && !this.groupIndexBuilding) {
            this.groupIndexBuilding = true;
            void this.storage.ensureGroupIndexReady().finally(() => {
                this.groupIndexBuilding = false;
            }).then(() => {
                if (this.containerEl?.isConnected) {
                    void this.renderLiteratureList();
                }
            });
        }

        let literature: LiteratureEntry[] = [];
        let totalCount: number;
        let matchedCount = 0;
        let groupCount = 0;

        const hasQuery = this.searchQuery?.trim().length > 0;
        const scope = this.searchScope;
        const isNoteScope = scope === 'notes' || scope === 'fulltext';
        const hasGroup = this.selectedGroup !== null;

        if (!hasQuery) {
            // Browse (scope-independent): whole library (latest 200) or group entries
            if (!this.selectedGroup) {
                await this.storage.loadLatestEntries(200);
                literature = [...this.storage.literature];
            } else {
                literature = await this.getSelectedGroupEntries();
                groupCount = literature.length;
                matchedCount = groupCount;
            }
            await this.storage.ensureEntryMeta();
            totalCount = this.storage.getTotalCount();
        } else if (isNoteScope) {
            // Note / OCR full-text search: only notes/{id}@notes[-{n}].md or
            // only notes/{id}@ocr.md (rg preferred, adapter scan fallback).
            const kind = scope === 'notes' ? 'notes' : 'ocr';
            await this.storage.ensureEntryMeta();
            totalCount = this.storage.getTotalCount();
            let results = await this.storage.searchNoteFiles(this.searchQuery, kind);
            if (this.selectedGroup) {
                // Group-scoped: intersect note/OCR matches with group members
                const groupEntries = await this.getSelectedGroupEntries();
                groupCount = groupEntries.length;
                const groupIds = new Set(groupEntries.map(e => e.id));
                results = results.filter(e => groupIds.has(e.id));
            }
            matchedCount = results.length;
            literature = results;
        } else if (!this.selectedGroup) {
            // Field-scoped search across the whole library (rg for large vault,
            // in-memory for small — same engine selection as before).
            literature = await this.storage.searchLiterature(this.searchQuery, scope);
            matchedCount = literature.length;
            await this.storage.ensureEntryMeta();
            totalCount = this.storage.getTotalCount();
        } else {
            // Group selected: field-scoped query as a secondary filter within the group
            const groupEntries = await this.getSelectedGroupEntries();
            totalCount = this.storage.getTotalCount();
            groupCount = groupEntries.length;
            const queryNode = parseQuery(this.searchQuery);
            literature = queryNode
                ? groupEntries.filter(l => evaluateScopedQuery(queryNode, l, scope))
                : groupEntries;
            matchedCount = literature.length;
        }

        // A newer render started while this one was awaiting (storage IO,
        // group scan, searches). Committing now would overwrite the newer
        // selection/filter result with stale data — drop this render.
        if (renderSeq !== this.listRenderSeq) return;
        this.allLiterature = literature;

        // Publish the group / query result — BEFORE the keyword filter — as the
        // source for the docked sidebar's keyword panel: that panel must
        // reflect the current group, not the keyword-filtered subset (and a
        // keyword click must not shrink the list it is picked from).
        literatureSelection.setEntries(this.allLiterature);

        // Apply keyword filter once after both branches (not in note/OCR scope).
        if (!isNoteScope && this.selectedKeyword) {
            const filtered: LiteratureEntry[] = [];
            for (const l of this.allLiterature) {
                if ((l.keywords || []).includes(this.selectedKeyword)) {
                    filtered.push(l);
                }
            }
            this.allLiterature = filtered;
        }

        // Apply stored sort config BEFORE the detail-sync so that the
        // first-row fallback below picks the first DISPLAYED row (sorted),
        // not the first entry of the unsorted storage-order list.
        if (this.table && this.allLiterature.length > 0) {
            LiteratureTable.applySortTo(this.allLiterature, this.table.getSortConfig(), this.storage);
        }

        // 列表加载完成后同步详情面板与当前选中：
        // - 列表为空 → 清空 currentLiterature 并刷新详情面板
        // - 列表非空但当前选中已失效（首次加载 / 切换分组 / 搜索后不在结果中）→
        //   自动选定第一条并触发详情更新（等价于用户点击首行）
        // - 列表非空且当前选中仍有效 → 用最新数据刷新详情面板
        // 必须在表格渲染之前完成，这样表格能基于正确的 currentLiterature
        // 高亮第一行（.active class）。
        if (this.allLiterature.length === 0) {
            this.pendingFocusId = null;
            this.forceFirstRowOnNextRender = false;
            if (this.currentLiterature !== null) {
                this.currentLiterature = null;
                this.detailLeft?.render(null, this.detailFontSize);
                this.detail?.render(null, this.showRightPanel);
            }
        } else if (this.forceFirstRowOnNextRender) {
            // Group switch: unconditionally focus the first displayed row,
            // even if a concurrent render re-selected something during the
            // data awaits.
            this.forceFirstRowOnNextRender = false;
            this.pendingFocusId = null;
            this.currentLiterature = this.allLiterature[0];
            this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
            this.detail?.render(this.currentLiterature, this.showRightPanel);
        } else {
            const stillInList = this.currentLiterature
                && this.allLiterature.some(l => l.id === this.currentLiterature!.id);
            if (!stillInList) {
                // Prefer the pending adjacent focus (snapshotted before the
                // delete) when it survived the rebuild; never jump to row 1
                // for a delete unless there is no such row.
                const pendingTarget = this.pendingFocusId
                    ? this.allLiterature.find(l => l.id === this.pendingFocusId) ?? null
                    : null;
                if (pendingTarget) {
                    this.currentLiterature = pendingTarget;
                } else {
                    this.currentLiterature = this.allLiterature[0];
                }
            }
            this.pendingFocusId = null;
            this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
            this.detail?.render(this.currentLiterature, this.showRightPanel);
        }

        if (this.allLiterature.length === 0) {
            if (tbody) {
                const emptyKey = isNoteScope
                    ? (scope === 'notes' ? 'noMatchNotes' : 'noMatchOcr')
                    : 'noMatchLiterature';
                tbody.innerHTML = `<tr><td colspan="7" class="literature-empty">${this.t(emptyKey)}</td></tr>`;
            }
            const pagination = containerEl.querySelector('#literature-pagination');
            if (pagination) {
                const hasQuery = this.searchQuery?.trim().length > 0;
                const hasGroup = this.selectedGroup !== null;
                if (isNoteScope) {
                    const noteKey = scope === 'notes' ? 'paginationNoteQuery' : 'paginationOcrQuery';
                    const groupNoteKey = scope === 'notes' ? 'paginationGroupNoteQuery' : 'paginationGroupOcrQuery';
                    const key = hasGroup ? groupNoteKey : noteKey;
                    const html = this.t(key)
                        .replace('{total}', String(totalCount))
                        .replace('{count}', String(groupCount))
                        .replace('{matched}', String(matchedCount));
                    pagination.innerHTML = `<div class="literature-pagination-info">${html}</div>`;
                } else if (hasQuery && hasGroup) {
                    pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationGroupQuery').replace('{count}', String(groupCount)).replace('{matched}', String(matchedCount))}</div>`;
                } else if (hasGroup) {
                    pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationGroup').replace('{count}', String(groupCount))}</div>`;
                } else if (hasQuery) {
                    pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationQuery').replace('{total}', String(totalCount)).replace('{matched}', String(matchedCount))}</div>`;
                } else {
                    pagination.innerHTML = totalCount > 0
                        ? `<div class="literature-pagination-info">${this.t('paginationTotal').replace('{n}', String(totalCount))}</div>`
                        : '';
                }
            }
            return;
        }

        // Attachments column: render immediately with the last known status
        // (no await). The background matcher updates changed rows afterwards.
        const token = ++this.attachmentMatchToken;
        this.table?.render(this.allLiterature, this.currentLiterature, this.selectedIds, this.listFontSize, this.tableHeight, this.attachmentStatus ?? undefined, preservedScrollTop);
        void this.matchAttachments(token, this.allLiterature);

        const pagination = containerEl.querySelector('#literature-pagination');
        if (pagination) {
            const shownCount = this.allLiterature.length;
            const hasQuery = this.searchQuery?.trim().length > 0;
            const hasGroup = this.selectedGroup !== null;
            if (isNoteScope) {
                const noteKey = scope === 'notes' ? 'paginationNoteQuery' : 'paginationOcrQuery';
                const groupNoteKey = scope === 'notes' ? 'paginationGroupNoteQuery' : 'paginationGroupOcrQuery';
                const key = hasGroup ? groupNoteKey : noteKey;
                const html = this.t(key)
                    .replace('{total}', String(totalCount))
                    .replace('{count}', String(groupCount))
                    .replace('{matched}', String(matchedCount));
                pagination.innerHTML = `<div class="literature-pagination-info">${html}</div>`;
            } else if (hasQuery && hasGroup) {
                pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationGroupQuery').replace('{count}', String(groupCount)).replace('{matched}', String(matchedCount))}</div>`;
            } else if (hasGroup) {
                pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationGroup').replace('{count}', String(groupCount))}</div>`;
            } else if (hasQuery) {
                pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationQuery').replace('{total}', String(totalCount)).replace('{matched}', String(matchedCount))}</div>`;
            } else {
                pagination.innerHTML = `<div class="literature-pagination-info">${this.t('paginationLatest').replace('{total}', String(totalCount)).replace('{shown}', String(shownCount))}</div>`;
            }
        }
        
        if (this.allLiterature.length > 0 && !this.currentLiterature) {
            this.currentLiterature = this.allLiterature[0];
            // The table already rendered without a current row — sync the
            // highlight directly instead of a full re-render.
            this.table?.setCurrentLiterature(this.currentLiterature);
            this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
            this.detail?.render(this.currentLiterature, this.showRightPanel);
        }
    }

}

