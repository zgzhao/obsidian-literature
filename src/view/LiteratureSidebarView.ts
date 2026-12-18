import { ItemView, WorkspaceLeaf } from 'obsidian';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { LiteratureEntry, LiteratureSettings, NEW_MODIFIED_GROUP_ID } from '../types';
import { t as translate } from '../lang';
import { LiteratureSidebar } from './LiteratureSidebar';
import { ViewContext } from './types';
import { literatureSelection, SelectionChange, SelectionSnapshot } from './literatureSelection';
import { openGroupEditor, confirmDeleteGroup } from '../modal/GroupActions';
import { GroupModal } from '../modal/GroupModal';

export const LITERATURE_SIDEBAR_VIEW_TYPE = 'literature-sidebar-view';

/**
 * Group tree + keyword panel, docked in Obsidian's left sidebar next to
 * Files / Search / Bookmarks (view type registered in main.ts, opened by
 * `openLiteratureSidebar()`).
 *
 * This view is the only place groups and keywords can be picked; the choice is
 * published through `literatureSelection` and every literature tab follows it.
 * The component itself is unchanged — it just gets a different container.
 */
export class LiteratureSidebarView extends ItemView {
    private sidebar: LiteratureSidebar | null = null;
    private unsubscribe: (() => void) | null = null;
    /**
     * Serialises keyword renders. `renderKeywords()` clears the list, awaits
     * `getTopKeywords()`, then appends — two overlapping renders would append
     * the list twice.
     */
    private keywordRenderChain: Promise<void> = Promise.resolve();

    constructor(leaf: WorkspaceLeaf, private storage: LiteratureStorage, private settings: LiteratureSettings) {
        super(leaf);
    }

    getViewType(): string {
        return LITERATURE_SIDEBAR_VIEW_TYPE;
    }

    getIcon(): string {
        return 'library';
    }

    getDisplayText(): string {
        return translate(this.app, 'pluginName');
    }

    async onOpen(): Promise<void> {
        const t = (key: string) => translate(this.app, key);
        const context: ViewContext = {
            app: this.app,
            storage: this.storage,
            settings: this.settings,
            t,
        };

        this.containerEl.addClass('literature-sidebar-view');
        // The component assigns `literature-sidebar` to its container, so it
        // gets a dedicated child instead of this.containerEl — overwriting the
        // leaf's own classes would break Obsidian's layout.
        this.containerEl.empty();
        const root = this.containerEl.createDiv();

        this.sidebar = new LiteratureSidebar(context, root, {
            onGroupSelect: (groupId: string | null) => literatureSelection.setGroup(groupId),
            onKeywordSelect: (keyword: string | null) => literatureSelection.setKeyword(keyword),
            onAddSubGroup: (parentGroup) => openGroupEditor(this.app, this.storage, { defaultParentId: parentGroup.id }, () => this.handleGroupsChanged()),
            onEditGroup: (group) => openGroupEditor(this.app, this.storage, { group }, () => this.handleGroupsChanged()),
            onDeleteGroup: (group) => confirmDeleteGroup(this.app, this.storage, group, () => this.handleGroupsChanged()),
            onManageGroups: () => new GroupModal(this.app, this.storage, () => this.handleGroupsChanged()).open(),
        });

        this.unsubscribe = literatureSelection.subscribe((snapshot, change) => this.onSelectionChanged(snapshot, change));

        const snapshot = literatureSelection.getSnapshot();
        await this.sidebar.render(snapshot.group, snapshot.keyword, this.keywordSource(snapshot.entries));
    }

    async onClose(): Promise<void> {
        this.unsubscribe?.();
        this.unsubscribe = null;
        this.sidebar = null;
    }

    private onSelectionChanged(snapshot: SelectionSnapshot, change: SelectionChange): void {
        if (change.groupChanged || change.groupsChanged) {
            this.sidebar?.renderGroups(snapshot.group);
        } else if (change.keywordChanged) {
            // Highlight only — the keyword list itself reflects the group, not
            // the keyword-filtered result.
            this.sidebar?.setActiveKeyword(snapshot.keyword);
        }
        if (change.groupChanged || change.groupsChanged || change.entriesChanged) {
            this.refreshKeywords(snapshot);
        }
    }

    /**
     * Group create / rename / delete, from this sidebar or from the settings
     * dialog. Broadcasting is enough: this view re-renders its tree, and every
     * literature tab drops an invalid selection and re-renders.
     */
    private handleGroupsChanged(): void {
        // Deleting the selected group (or a parent that owned it) while no
        // literature tab is open: nothing else would notice, so reset here. The
        // reset emits a group change, which already forces the refresh that the
        // broadcast would have asked for.
        const group = literatureSelection.getSnapshot().group;
        if (group !== null && group !== NEW_MODIFIED_GROUP_ID && !this.storage.getGroups().some(g => g.id === group)) {
            literatureSelection.setGroup(null);
            return;
        }
        literatureSelection.notifyGroupsChanged();
    }

    private refreshKeywords(snapshot: SelectionSnapshot): void {
        const source = this.keywordSource(snapshot.entries);
        this.keywordRenderChain = this.keywordRenderChain
            .then(() => this.sidebar?.renderKeywords(snapshot.keyword, source))
            .then(() => undefined)
            .catch((e) => console.error('Failed to render sidebar keywords:', e));
    }

    /**
     * Keyword panel source: the list a literature tab currently shows, or the
     * loaded entries when no tab is open — otherwise the panel would stay
     * empty. An empty array means "the current selection has no entries" and is
     * kept as such (no fallback).
     */
    private keywordSource(entries: LiteratureEntry[] | null): LiteratureEntry[] | undefined {
        if (entries !== null) return entries;
        return this.storage.literature.length > 0 ? this.storage.literature : undefined;
    }
}
