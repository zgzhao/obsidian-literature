import { Plugin, Modal, Notice, MarkdownView, Editor, WorkspaceItem, WorkspaceLeaf } from 'obsidian';
import { LiteratureStorage } from './storage/LiteratureStorage';
import { LiteratureView } from './view/LiteratureView';
import { LiteratureSidebarView, LITERATURE_SIDEBAR_VIEW_TYPE } from './view/LiteratureSidebarView';
import { LiteratureSettingsTab } from './settings/pluginSettings';
import { ConfirmModal } from './modal/ConfirmModal';
import { addProgressListener, removeProgressListener, type OllamaProgressState } from './utils/ollama';
import { LiteratureMarkdown } from './storage/LiteratureMarkdown';
import { LiteratureSettings, LiteratureEntry, DEFAULT_PLUGIN_SETTINGS, DEFAULT_LAYOUT_SETTINGS, DEFAULT_CITATION_SETTINGS } from './types';
import { t } from './lang';
import { registerDataviewIntegration } from './utils/dataview';
import { CitationSuggest } from './utils/CitationSuggest';
import {
    parseCiteKeys,
    generateBiblioBlock,
    sortEntries,
    replaceCitationsInText,
    computeCitationInsert,
    fenceEndAfterCaret,
    findBiblioBlock,
    planBiblioUpdate,
} from './utils/citation';
import { layoutSettings } from './settings/layoutSettings';
import { settingsFile, SETTINGS_KEYS } from './settings/settingsFile';

export default class LiteraturePlugin extends Plugin {
    settings: LiteratureSettings = {
        ...DEFAULT_PLUGIN_SETTINGS,
        ...DEFAULT_LAYOUT_SETTINGS,
        ...DEFAULT_CITATION_SETTINGS,
    };
    storage!: LiteratureStorage;
    private _progressListener: ((p: OllamaProgressState) => void) | null = null;
    /** Set while unload is running, so layout changes are not acted on. */
    private unloading = false;
    /** Pending "did the last literature tab just close?" check. */
    private sidebarCloseTimer: number | null = null;
    /**
     * What the sidebars looked like before a literature tab took the focus,
     * or null while no literature tab holds it. See enterLiteratureFocusMode().
     */
    private focusMode: {
        /** Left sidebar tab that was active before, to light up again. */
        leftLeaf: WorkspaceLeaf | null;
        /** Whether that sidebar was collapsed (then it stays hidden). */
        leftCollapsed: boolean;
        /** Whether the right sidebar was open (and must be reopened). */
        rightCollapsed: boolean;
    } | null = null;
    
    async onload() {
        this.storage = new LiteratureStorage(this.app, this.settings);
        await this.storage.init();

        this.registerEditorSuggest(
            new CitationSuggest(this.app, this.storage)
        );

        layoutSettings.init(this.app, this.storage.getViewsFilePath());
        settingsFile.init(this.app, this.storage.getSettingsFilePath());
        await layoutSettings.load();
        
        await this.loadSettings();
        
        this.registerView(
            'literature-view',
            (leaf) => new LiteratureView(leaf, this.app, this.storage, this.settings)
        );

        this.registerView(
            LITERATURE_SIDEBAR_VIEW_TYPE,
            (leaf) => new LiteratureSidebarView(leaf, this.storage, this.settings)
        );

        // The tab and its sidebar are one panel: closing the last tab closes
        // the sidebar with it.
        this.watchPanelLifecycle();

        const openCmd = (id: string, key: string) => this.addCommand({ id, name: t(this.app, key), callback: () => this.openLiteratureView() });
        openCmd('open-literature', 'openLiterature');

        this.addCommand({
            id: 'insert-citation',
            name: t(this.app, 'insertCitation'),
            hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'k' }],
            editorCallback: (editor: Editor, _view: any) => {
                // Check for selected literature in the open literature view
                const litView = this.app.workspace.getLeavesOfType('literature-view')[0]?.view as LiteratureView | undefined;
                const selectedIds = litView?.selectedIds;
                const currentLit = litView?.currentLiterature;

                let citeKeys: string[] | null = null;
                if (selectedIds && selectedIds.size > 0) {
                    citeKeys = Array.from(selectedIds);
                } else if (currentLit) {
                    citeKeys = [currentLit.id];
                }

                const content = editor.getValue();
                const from = editor.posToOffset(editor.getCursor('from'));
                const to = editor.posToOffset(editor.getCursor('to'));

                if (citeKeys && citeKeys.length > 0) {
                    // Merge with whichever fence the caret touches instead of
                    // blindly punching a new one into the note.
                    const plan = computeCitationInsert(content, from, to, citeKeys);
                    if (!plan) return;
                    if (plan.text !== content.slice(plan.from, plan.to)) {
                        editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));
                    }
                    editor.setCursor(editor.offsetToPos(plan.cursor));
                } else {
                    // Nothing selected: open a `[@` and let CitationSuggest take
                    // over. Inside an existing fence the caret moves past its `]`
                    // first, so the prefix can never cut an existing citekey.
                    let at = from;
                    if (from === to) {
                        const fenceEnd = fenceEndAfterCaret(content, from);
                        if (fenceEnd !== null) at = fenceEnd;
                    }
                    editor.replaceRange('[@', editor.offsetToPos(at));
                    editor.setCursor(editor.offsetToPos(at + 2));
                }
                editor.focus();
            }
        });

        this.addCommand({
            id: 'refresh-bibliography',
            name: t(this.app, 'refreshBibliography'),
            hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'b' }],
            editorCallback: async (editor: Editor, _view: any) => {
                const content = editor.getValue();
                if (parseCiteKeys(content).length === 0 && !findBiblioBlock(content)) {
                    new Notice(t(this.app, 'biblioNoKeys'));
                    return;
                }
                await this.refreshBiblioBlock(editor, { notify: true });
                new Notice(t(this.app, 'biblioRefreshed'));
            }
        });

        this.addCommand({
            id: 'export-formatted',
            name: t(this.app, 'exportFormatted'),
            hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'e' }],
            editorCallback: async (editor: Editor, view: any) => {
                const content = editor.getValue();
                const keys = parseCiteKeys(content);
                const entryMap = new Map<string, LiteratureEntry>();
                const { entries, missing } = await this.resolveCitedEntries(keys);
                for (const entry of entries) {
                    entryMap.set(entry.id, entry);
                }
                let output = replaceCitationsInText(content, entryMap, this.settings);
                const newBlock = entries.length > 0 || missing.length > 0
                    ? generateBiblioBlock(
                        sortEntries(entries, this.settings.biblioSort, keys),
                        this.settings,
                        this.settings.biblioNumbering,
                        missing,
                        t(this.app, 'biblioEntryMissing'),
                    )
                    : null;
                const plan = planBiblioUpdate(output, newBlock);
                output = output.slice(0, plan.from) + plan.text + output.slice(plan.to);
                // Strip internal markers for a clean submission file
                output = output.replace(/<!-- refs: auto -->\n*/g, '').replace(/\n*<!-- refs: end -->/g, '');
                const noteFile = view.file;
                const baseName = noteFile?.name.replace(/\.md$/, '') || 'export';
                const exportPath = `${baseName}-formatted.md`;

                // Check if file exists and confirm overwrite
                if (await this.app.vault.adapter.exists(exportPath)) {
                    const confirmed = await new Promise<boolean>((resolve) => {
                        const modal = new ConfirmModal(
                            this.app,
                            t(this.app, 'fileExists').replace('{name}', exportPath),
                            () => resolve(true),
                            () => resolve(false),
                        );
                        modal.open();
                    });
                    if (!confirmed) return;
                    await this.app.vault.adapter.write(exportPath, output);
                } else {
                    await this.app.vault.create(exportPath, output);
                }
                new Notice(t(this.app, 'exportComplete') + exportPath);
                const exportedFile = this.app.vault.getAbstractFileByPath(exportPath);
                if (exportedFile) {
                    await this.app.workspace.getLeaf('tab').openFile(exportedFile as any);
                }
            }
        });

        this.addSettingTab(new LiteratureSettingsTab(this.app, this));
        
        // ── Status bar progress indicator ──────────────────────────
        const statusBarEl = this.addStatusBarItem();
        statusBarEl.addClass('literature-progress-bar');
        // Initially hidden
        statusBarEl.style.display = 'none';

        const statusLabel = statusBarEl.createSpan({ cls: 'literature-progress-label' });
        const statusTrack = statusBarEl.createDiv({ cls: 'literature-progress-track' });
        const statusFill = statusTrack.createDiv({ cls: 'literature-progress-fill' });

        const onProgress = (p: OllamaProgressState) => {
            if (p.running && p.total > 0) {
                const pct = Math.round((p.current / p.total) * 100);
                statusLabel.textContent = `${p.label}: ${p.current}/${p.total}`;
                statusFill.style.width = `${pct}%`;
                statusBarEl.style.display = 'flex';
            } else {
                statusBarEl.style.display = 'none';
            }
        };
        addProgressListener(onProgress);

        // Auto-bibliography refresh uses window.setTimeout,
        // so we must store the listener reference for cleanup
        this._progressListener = onProgress;

        this.addRibbonIcon('library', t(this.app, 'openLiterature'), () => {
            this.openLiteratureView();
        });
        
        this.registerEvent((this.app.metadataCache as any).on('dataview:api-ready', () => {
            registerDataviewIntegration(this.app, this.storage);
        }));

        setTimeout(() => {
            registerDataviewIntegration(this.app, this.storage);
        }, 1000);

        // PDF index + attachment cache invalidation on vault file changes.
        // Only literatures/ paths matter; everything else is filtered out cheaply.
        const literaturePrefix = this.storage.paths.root + '/';
        const onVaultFileChanged = (path: string) => {
            if (!path.startsWith(literaturePrefix)) return;
            this.storage.onVaultFileChanged(path);
        };
        this.registerEvent(this.app.vault.on('create', (file: any) => onVaultFileChanged(file.path)));
        this.registerEvent(this.app.vault.on('modify', (file: any) => onVaultFileChanged(file.path)));
        this.registerEvent(this.app.vault.on('rename', (file: any, oldPath: string) => {
            onVaultFileChanged(file.path);
            onVaultFileChanged(oldPath);
        }));
        this.registerEvent(this.app.vault.on('delete', (file: any) => onVaultFileChanged(file.path)));

        // Auto-refresh bibliography when citekeys change in active note
        let refreshTimeout: number | null = null;
        // Sorted signature of the citekeys the block was last built from. Kept as
        // a string so the array handed to sortEntries keeps its citation order.
        let lastKeysSignature = '';

        this.registerEvent(
            this.app.workspace.on('active-leaf-change', () => {
                // Reset cache on view switch
                lastKeysSignature = '';
            })
        );

        // Debounced check: if citekeys in active note changed, update biblio block
        this.registerEvent(
            this.app.vault.on('modify', (file: any) => {
                const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
                if (!activeView || activeView.file?.path !== file.path) return;

                if (refreshTimeout) clearTimeout(refreshTimeout);
                refreshTimeout = window.setTimeout(async () => {
                    refreshTimeout = null;
                    try {
                        const editor = activeView.editor;
                        if (!editor || activeView.file?.path !== file.path) return;
                        const content = editor.getValue();
                        const keys = parseCiteKeys(content);
                        const signature = [...keys].sort().join(',');
                        // Rebuild when the citations changed, and also when the
                        // block is missing but should exist (or vice versa).
                        const hasBlock = findBiblioBlock(content) !== null;
                        if (signature === lastKeysSignature && hasBlock === (keys.length > 0)) return;
                        lastKeysSignature = signature;
                        await this.refreshBiblioBlock(editor);
                    } catch (e) {
                        console.error('Auto-refresh bibliography failed:', e);
                    }
                }, 2000);
            })
        );
    }
    
    async loadSettings() {
        // Layout from views.json — source of truth for layout
        const layout = layoutSettings.getAll();
        Object.assign(this.settings, layout);

        // Settings from config/settings.json
        const fileResult = await settingsFile.load();
        Object.assign(this.settings, fileResult.settings);

        // One-time migration: old settings lived in plugin data (data.json)
        const saved = await this.loadData();
        if (!fileResult.exists && saved && typeof saved === 'object') {
            const migrated: Record<string, any> = {};
            let hasValue = false;
            for (const key of SETTINGS_KEYS) {
                if (saved[key] !== undefined) {
                    migrated[key] = saved[key];
                    hasValue = true;
                }
            }
            if (hasValue) {
                await settingsFile.save(Object.assign({}, this.settings, migrated) as any);
                // Apply migrated values in this session too (no restart needed)
                Object.assign(this.settings, migrated);
                // Slim data.json immediately — keep only the API key
                await this.saveData({
                    pubmedApiKey: saved && typeof saved.pubmedApiKey === 'string' ? saved.pubmedApiKey : '',
                });
            }
        }

        // API key stays in plugin data
        if (saved && typeof saved.pubmedApiKey === 'string') {
            this.settings.pubmedApiKey = saved.pubmedApiKey;
        }

        // Ensure views.json layout values take priority
        Object.assign(this.settings, layout);
    }

    async saveSettings() {
        await layoutSettings.mergeFromSettings(this.settings);
        await settingsFile.save(this.settings);
        // data.json keeps only the API key (Obsidian plugin data mechanism)
        await this.saveData({ pubmedApiKey: this.settings.pubmedApiKey || '' });
        if (this.storage) {
            this.storage.settings = this.settings;
            await this.storage.ensureDirectories();
        }
        this.notifyViews();
    }
    
    notifyViews() {
        this.app.workspace.getLeavesOfType('literature-view').forEach(leaf => {
            const view = leaf.view as LiteratureView;
            if (view && typeof view.onSettingsChanged === 'function') {
                view.onSettingsChanged();
            }
        });
    }
    
    /**
     * Open the literature panel: the main tab plus this window's left sidebar.
     * They are a unit — the sidebar only has something to show while a tab is
     * open — so both entry points (ribbon, command) open both, and closing the
     * last tab closes the sidebar again (see scheduleSidebarCloseCheck).
     */
    openLiteratureView() {
        // Snapshot first: opening the sidebar below activates our own sidebar
        // leaf, which would otherwise be the thing we remember to restore.
        this.enterLiteratureFocusMode();

        // Sidebar first: the tab is revealed last so it ends up with the focus.
        this.openLiteratureSidebar();

        // Reuse the existing tab instead of stacking duplicate views
        const existing = this.app.workspace.getLeavesOfType('literature-view')[0];
        if (existing) {
            this.app.workspace.revealLeaf(existing);
            return;
        }
        const leaf = this.app.workspace.getLeaf('tab');
        leaf.setViewState({ type: 'literature-view' });
        this.app.workspace.revealLeaf(leaf);
    }

    /**
     * Show the group tree / keyword panel in this window's left sidebar, next
     * to Files / Search / Bookmarks.
     */
    openLiteratureSidebar() {
        // Already docked (this session or a restored workspace): just show it,
        // instead of stacking another copy.
        const existing = this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE)[0];
        if (existing) {
            this.app.workspace.revealLeaf(existing);
            return;
        }
        // `split: false` appends a new leaf to the sidebar's tab group, so the
        // Files / Search / Bookmarks views keep their own tabs.
        const leaf = this.app.workspace.getLeftLeaf(false) ?? this.app.workspace.getLeftLeaf(true);
        if (!leaf) return;
        void leaf.setViewState({ type: LITERATURE_SIDEBAR_VIEW_TYPE, active: true });
    }

    /**
     * Focusing a literature tab takes the left sidebar for the panel and gets
     * the right sidebar out of the way; this snapshots what to put back, once
     * per stay in that mode. Must run *before* openLiteratureSidebar(), or the
     * snapshot records our own sidebar as the view to restore.
     */
    private enterLiteratureFocusMode(): void {
        if (this.focusMode) return;                 // already in the mode
        const { workspace } = this.app;
        this.focusMode = {
            leftLeaf: workspace.getMostRecentLeaf(workspace.leftSplit),
            leftCollapsed: workspace.leftSplit.collapsed,
            rightCollapsed: workspace.rightSplit.collapsed,
        };
        if (!this.focusMode.rightCollapsed) workspace.rightSplit.collapse();
    }

    /**
     * Hand the sidebars back the way enterLiteratureFocusMode() found them: the
     * left sidebar tab that was active again (or its collapsed state), and the
     * right sidebar only if it was open before we closed it.
     */
    private exitLiteratureFocusMode(): void {
        const memory = this.focusMode;
        if (!memory) return;
        this.focusMode = null;                      // clear first: re-entrant calls must not re-apply
        const { workspace } = this.app;

        if (memory.leftCollapsed) {
            workspace.leftSplit.collapse();
        } else if (this.sidebarLeafIsRestorable(memory.leftLeaf)) {
            // Restore that tab without stealing the focus from the file the
            // user just switched to.
            workspace.setActiveLeaf(memory.leftLeaf as WorkspaceLeaf, { focus: false });
        } else {
            // Nothing to restore (sidebar had no tabs, or the recorded tab was
            // our own panel sidebar / has been closed since): file explorer.
            this.revealFileExplorer(workspace.leftSplit);
        }

        if (!memory.rightCollapsed) workspace.rightSplit.expand();
    }

    /**
     * Whether a remembered left sidebar leaf is still a tab of this window's
     * left sidebar. Closing a sidebar tab while the panel was focused, or
     * moving the leaf to a pop-out window, must not be restored.
     */
    private sidebarLeafIsRestorable(leaf: WorkspaceLeaf | null | undefined): boolean {
        if (!leaf) return false;
        const type = leaf.view?.getViewType();
        if (!type || type === LITERATURE_SIDEBAR_VIEW_TYPE) return false;
        return leaf.getRoot() === this.app.workspace.leftSplit
            && this.app.workspace.getLeavesOfType(type).includes(leaf);
    }

    /**
     * A literature tab taking the focus switches the left sidebar to the panel
     * and closes the right sidebar; focusing any other file gives the sidebars
     * back. Leaves inside a sidebar are ignored: clicking the panel's own
     * sidebar is not "another file" and must not undo the switch — its tab
     * header instead brings the literature tab forward (watchSidebarTabHeader).
     */
    private onActiveLeafChange(leaf: WorkspaceLeaf | null): void {
        if (this.unloading || !leaf) return;
        const { workspace } = this.app;
        const root = leaf.getRoot();
        if (root === workspace.leftSplit || root === workspace.rightSplit) return;
        if (leaf.view?.getViewType() === 'literature-view') {
            this.enterLiteratureFocusMode();
            this.openLiteratureSidebar();
            return;
        }
        this.exitLiteratureFocusMode();
    }

    /**
     * Clicking the panel's own tab header — the library icon next to Files /
     * Search / Bookmarks — brings the literature tab back to the front: that
     * icon is the panel's navigator, so it doubles as "show me the list".
     *
     * The click is read from the DOM because the workspace only reports the
     * resulting leaf activation, not which part of the sidebar was clicked.
     * Reacting to that activation instead would pull the focus — and with it
     * arrow-key navigation — out of the group tree on every group click.
     */
    private watchSidebarTabHeader(): void {
        // Capture phase: the click is seen even if something in between stops
        // it from bubbling out of the sidebar.
        this.registerDomEvent(document, 'click', (evt: MouseEvent) => {
            if (this.unloading) return;
            const target = evt.target as Element | null;
            const header = target?.closest?.('.workspace-tab-header');
            if (!header || !this.isLiteratureSidebarTabHeader(header)) return;
            // Obsidian's own handler activates the clicked tab header in the
            // bubble phase on the tab group, so it runs *after* this listener —
            // switching back has to be deferred past it, or it would be undone
            // by the sidebar taking the focus again.
            window.setTimeout(() => this.focusLiteratureTabFromSidebar(), 0);
        }, { capture: true });
    }

    /**
     * Whether a tab header element belongs to the panel's sidebar view.
     * Obsidian tags every view tab header with the view type it holds (its own
     * stylesheet keys off the same attribute), and keeps the element on the
     * leaf as `tabHeaderEl` — matched as well, since that is what the runtime
     * uses even though it is not part of the published typings.
     */
    private isLiteratureSidebarTabHeader(header: Element): boolean {
        if (header.getAttribute('data-type') === LITERATURE_SIDEBAR_VIEW_TYPE) return true;
        const el = (this.getSidebarLeaf() as { tabHeaderEl?: HTMLElement } | null)?.tabHeaderEl;
        return !!el && (el === header || el.contains(header));
    }

    /**
     * Bring the literature tab to the front, the way Obsidian's own tab click
     * does. `revealLeaf()` would only select the tab within its group without
     * making it the active leaf, so the panel could stay in the background.
     */
    private focusLiteratureTabFromSidebar(): void {
        if (this.unloading) return;
        const { workspace } = this.app;
        const sidebarLeaf = this.getSidebarLeaf();
        // Not docked any more (header dragged into the main area or a pop-out
        // window's sidebar): the panel is not this plugin's to bring forward.
        const root = sidebarLeaf?.getRoot();
        if (!sidebarLeaf || (root !== workspace.leftSplit && root !== workspace.rightSplit)) return;
        const leaf = workspace.getLeavesOfType('literature-view')[0];
        if (!leaf) {
            // Raced with the cascade that closes the panel together with its
            // last tab: clicking the icon is a deliberate "bring it back".
            this.openLiteratureView();
            return;
        }
        workspace.setActiveLeaf(leaf, { focus: true });
    }

    private getSidebarLeaf(): WorkspaceLeaf | null {
        return this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE)[0] ?? null;
    }

    /**
     * Keep the panel in sync for the rest of the session: focusing a literature
     * tab takes over the sidebars, focusing any other file hands them back, and
     * whenever the layout changes without a literature tab left, the sidebar
     * goes too.
     *
     * Wired only once the layout is ready — restoring a workspace must not be
     * mistaken for the user closing the tab, and during restore the leaves can
     * still be deferred.
     */
    private watchPanelLifecycle(): void {
        this.app.workspace.onLayoutReady(() => {
            if (this.unloading) return;
            this.scheduleSidebarCloseCheck();   // normalise a restored layout
            // A restored workspace can already have a literature tab focused —
            // its focus event fired before this listener existed.
            if (this.app.workspace.getActiveViewOfType(LiteratureView)) {
                this.enterLiteratureFocusMode();
                this.openLiteratureSidebar();
            }
            this.registerEvent(this.app.workspace.on('layout-change', () => this.scheduleSidebarCloseCheck()));
            this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => this.onActiveLeafChange(leaf)));
            this.watchSidebarTabHeader();
        });
    }

    /**
     * Close the sidebar once the last literature tab is gone, and hand the left
     * sidebar back to the file explorer. Without this the sidebar would sit next
     * to Files / Search with nothing to show (it publishes the list of the tab
     * that just closed).
     *
     * Deciding is deferred: a leaf that is being moved to another split or
     * window is briefly missing from the layout, and a workspace being torn
     * down must not trigger a detach.
     */
    private scheduleSidebarCloseCheck(): void {
        if (this.unloading || this.sidebarCloseTimer !== null) return;
        if (this.app.workspace.getLeavesOfType('literature-view').length > 0) return;
        if (this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE).length === 0) return;
        this.sidebarCloseTimer = window.setTimeout(() => {
            this.sidebarCloseTimer = null;
            if (this.unloading) return;
            if (this.app.workspace.getLeavesOfType('literature-view').length > 0) return;
            const leaves = this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE);
            if (leaves.length === 0) return;
            const sidebarRoot = leaves[0].getRoot();   // read before detaching
            leaves.forEach(leaf => leaf.detach());
            // The panel is gone for good: give the sidebars back too. Needed
            // here because closing the last tab can hand the focus to another
            // sidebar leaf, which the focus handler deliberately ignores.
            this.exitLiteratureFocusMode();
            this.revealFileExplorer(sidebarRoot);
        }, 100);
    }

    /**
     * Switch the sidebar the literature view was docked in to the core file
     * explorer — an existing explorer tab if there is one, otherwise a new one.
     * Called after the literature sidebar leaf is detached, when that sidebar
     * would otherwise be empty.
     */
    private revealFileExplorer(sidebarRoot: WorkspaceItem): void {
        const { workspace } = this.app;
        const explorer = workspace.getLeavesOfType('file-explorer')
            .find(leaf => leaf.getRoot() === sidebarRoot);
        if (explorer) {
            void workspace.revealLeaf(explorer);
            return;
        }
        // Only this window's sidebar can be extended through the public API; a
        // pop-out window's sidebar is left as it is.
        if (sidebarRoot !== workspace.leftSplit) return;
        // `split: false` appends a tab to the sidebar's tab group; `split: true`
        // would create a second sidebar section.
        const leaf = workspace.getLeftLeaf(false) ?? workspace.getLeftLeaf(true);
        if (leaf) void leaf.setViewState({ type: 'file-explorer', active: true });
    }

    /**
     * Rebuild the auto-managed bibliography block of `editor` from the cite keys
     * found in the note. When the note cites nothing the stale block is removed.
     * Every cited key is accounted for — unresolvable ones become placeholders.
     */
    private async refreshBiblioBlock(editor: Editor, opts: { notify?: boolean } = {}): Promise<void> {
        const content = editor.getValue();
        const keys = parseCiteKeys(content);

        if (keys.length === 0) {
            if (!findBiblioBlock(content)) return;
            const plan = planBiblioUpdate(content, null);
            editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));
            return;
        }

        const { entries, missing } = await this.resolveCitedEntries(keys);
        const block = generateBiblioBlock(
            sortEntries(entries, this.settings.biblioSort, keys),
            this.settings,
            this.settings.biblioNumbering,
            missing,
            t(this.app, 'biblioEntryMissing'),
        );
        // The note may have been edited while the entries were loading. Offsets
        // from the pre-await snapshot would then point at the wrong place, and a
        // block built from the old keys no longer matches the text — so re-read,
        // and bail out if the citations changed (that edit triggers its own refresh).
        const latest = editor.getValue();
        if (parseCiteKeys(latest).join('\u0000') !== keys.join('\u0000')) return;
        const plan = planBiblioUpdate(latest, block);
        editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));

        if (opts.notify && missing.length > 0) {
            new Notice(t(this.app, 'biblioMissingKeys').replace('{keys}', missing.join(', ')));
        }
    }

    /**
     * Resolve citekeys to LiteratureEntry objects, loading from disk if needed.
     * Keys with no entry are reported separately instead of being dropped.
     */
    private async resolveCitedEntries(keys: string[]): Promise<{ entries: LiteratureEntry[]; missing: string[] }> {
        // Ensure entry metadata is populated
        await this.storage.ensureEntryMeta();
        const entries: LiteratureEntry[] = [];
        const missing: string[] = [];
        let allFiles: any[] | null = null;
        for (const key of keys) {
            let entry = this.storage.getLiteratureById(key);
            if (!entry) {
                entry = await this.storage.reloadEntry(key) ?? undefined;
            }
            if (!entry) {
                // Last resort: search all entry files by ID (scanned once, lazily)
                if (!allFiles) allFiles = this.app.vault.getFiles() as any[];
                const match = allFiles.find((f: any) =>
                    f.path.endsWith(`/${key}.md`) && f.path.startsWith(this.storage.paths.entries)
                );
                if (match) {
                    const md = new LiteratureMarkdown(this.app);
                    entry = await md.loadLiterature(match.path) ?? undefined;
                }
            }
            if (entry) entries.push(entry);
            else missing.push(key);
        }
        return { entries, missing };
    }
    
    async onunload() {
        this.unloading = true;
        if (this.sidebarCloseTimer !== null) {
            window.clearTimeout(this.sidebarCloseTimer);
            this.sidebarCloseTimer = null;
        }
        if (this._progressListener) {
            removeProgressListener(this._progressListener);
            this._progressListener = null;
        }
        await layoutSettings.mergeFromSettings(this.settings);
        // Take the right sidebar's collapse with us instead of leaving the
        // workspace in the state the panel needed.
        this.exitLiteratureFocusMode();
        this.app.workspace.detachLeavesOfType('literature-view');
        this.app.workspace.detachLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE);
    }
}

export { Modal, Notice };
