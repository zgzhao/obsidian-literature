import { LiteratureEntry, LiteratureGroup, NEW_MODIFIED_GROUP_ID } from '../types';
import { ViewContext, ViewCallbacks } from './types';
import { BaseComponent } from './BaseComponent';
import { Menu } from 'obsidian';

export class LiteratureSidebar extends BaseComponent {
    private callbacks: Pick<ViewCallbacks, 'onGroupSelect' | 'onKeywordSelect' | 'onLayoutChange' | 'onAddSubGroup' | 'onEditGroup' | 'onDeleteGroup' | 'onManageGroups'>;
    private expandState: Set<string> = new Set();
    private currentSelectedGroup: string | null = null;

    constructor(context: ViewContext, container: HTMLElement, callbacks: Pick<ViewCallbacks, 'onGroupSelect' | 'onKeywordSelect' | 'onLayoutChange' | 'onAddSubGroup' | 'onEditGroup' | 'onDeleteGroup' | 'onManageGroups'>) {
        super(context, container);
        this.callbacks = callbacks;
    }

    async render(selectedGroup: string | null, selectedKeyword: string | null, entries?: LiteratureEntry[]): Promise<void> {
        const { t } = this.context;
        const groupTitle = t('groupTitle');
        const keywordTitle = t('detailKeywords');

        this.container.className = 'literature-sidebar';
        this.container.innerHTML = `
            <div class="literature-section">
                <div class="literature-section-title">${groupTitle}</div>
                <div class="literature-group-list" id="literature-group-list"></div>
            </div>
            <hr/>
            <div class="literature-section">
                <div class="literature-section-title">${keywordTitle}</div>
                <div class="literature-keyword-list" id="literature-keyword-list"></div>
            </div>
        `;

        this.renderGroups(selectedGroup);
        await this.renderKeywords(selectedKeyword, entries);
    }

    renderGroups(selectedGroup: string | null): void {
        this.currentSelectedGroup = selectedGroup;
        const { t, storage } = this.context;
        const groupList = this.container.querySelector('#literature-group-list') as HTMLElement;
        if (!groupList) return;
        groupList.innerHTML = '';

        // "All Literature" — special item, no arrow, no sub-groups
        const allItem = document.createElement('div');
        allItem.className = 'literature-group-item' + (selectedGroup === null ? ' active' : '');

        // Group label
        const label = document.createElement('span');
        label.className = 'literature-group-label';
        label.textContent = t('allLiterature');
        allItem.appendChild(label);

        allItem.addEventListener('click', () => {
            this.callbacks.onGroupSelect?.(null);
        });
        allItem.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const menu = new Menu();
            menu.addItem((menuItem) => menuItem
                .setTitle(t('manageGroups'))
                .setIcon('settings')
                .onClick(() => this.callbacks.onManageGroups?.()));
            menu.showAtPosition({ x: e.clientX, y: e.clientY });
        });
        groupList.appendChild(allItem);

        // "New / Modified" — pseudo-group: entries imported or modified since
        // this Obsidian session started (in-memory tracking, no keywords).
        const modifiedItem = document.createElement('div');
        modifiedItem.className = 'literature-group-item' + (selectedGroup === NEW_MODIFIED_GROUP_ID ? ' active' : '');
        const modifiedDot = document.createElement('span');
        modifiedDot.className = 'literature-group-dot';
        modifiedDot.style.backgroundColor = '#F59E0B';
        modifiedItem.appendChild(modifiedDot);
        const modifiedLabel = document.createElement('span');
        modifiedLabel.className = 'literature-group-label';
        modifiedLabel.textContent = t('newModifiedLiterature');
        modifiedItem.appendChild(modifiedLabel);
        modifiedItem.addEventListener('click', () => {
            this.callbacks.onGroupSelect?.(NEW_MODIFIED_GROUP_ID);
        });
        modifiedItem.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const menu = new Menu();
            menu.addItem((menuItem) => menuItem
                .setTitle(t('manageGroups'))
                .setIcon('settings')
                .onClick(() => this.callbacks.onManageGroups?.()));
            menu.showAtPosition({ x: e.clientX, y: e.clientY });
        });
        groupList.appendChild(modifiedItem);

        const allGroups = storage.getGroups();
        const topGroups = allGroups.filter(g => !g.parentId);

        for (const group of topGroups) {
            this.renderGroupItem(groupList, group, selectedGroup, allGroups);
        }
    }

    private renderGroupItem(
        container: HTMLElement,
        group: LiteratureGroup,
        selectedGroup: string | null,
        allGroups: LiteratureGroup[],
        isChild: boolean = false,
    ): void {
        const { t } = this.context;
        const isExpanded = this.expandState.has(group.id);
        const children = allGroups.filter(g => g.parentId === group.id);
        const hasChildren = children.length > 0;

        const item = document.createElement('div');
        item.className = 'literature-group-item' + (selectedGroup === group.id ? ' active' : '') + (isChild ? ' literature-sub-group' : '');

        // Color dot — small circle indicating group color
        const dot = document.createElement('span');
        dot.className = 'literature-group-dot';
        dot.style.backgroundColor = group.color;
        item.appendChild(dot);

        // Group label
        const label = document.createElement('span');
        label.className = 'literature-group-label';
        label.textContent = group.name;
        item.appendChild(label);

        // Arrow for expand/collapse (only if group has children)
        if (hasChildren) {
            const arrow = document.createElement('span');
            arrow.className = 'literature-group-arrow' + (isExpanded ? ' expanded' : ' collapsed');
            arrow.textContent = isExpanded ? '▼' : '▶';
            arrow.style.color = group.color;
            arrow.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleExpand(group.id);
            });
            item.appendChild(arrow);
        }

        // Click on the item row selects the group
        item.addEventListener('click', (e) => {
            // Don't select if clicking the arrow (handled above via stopPropagation)
            if ((e.target as HTMLElement).classList.contains('literature-group-arrow')) return;
            if (selectedGroup !== group.id) {
                this.callbacks.onGroupSelect?.(group.id);
            }
        });

        // Right-click context menu
        item.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const menu = new Menu();
            if (!isChild) {
                menu.addItem((menuItem) => menuItem
                    .setTitle(t('addSubGroup'))
                    .setIcon('plus')
                    .onClick(() => this.callbacks.onAddSubGroup?.(group)));
            }
            menu.addItem((menuItem) => menuItem
                .setTitle(t('editGroup'))
                .setIcon('pencil')
                .onClick(() => this.callbacks.onEditGroup?.(group)));
            menu.addItem((menuItem) => menuItem
                .setTitle(t('deleteGroup'))
                .setIcon('trash')
                .setWarning(true)
                .onClick(() => this.callbacks.onDeleteGroup?.(group)));
            menu.showAtPosition({ x: e.clientX, y: e.clientY });
        });

        container.appendChild(item);

        // Render children (sub-groups) if expanded
        if (hasChildren && isExpanded) {
            for (const child of children) {
                this.renderGroupItem(container, child, selectedGroup, allGroups, true);
            }
        }
    }

    /** Toggle expand/collapse for a group and re-render the group list */
    toggleExpand(groupId: string): void {
        if (this.expandState.has(groupId)) {
            this.expandState.delete(groupId);
        } else {
            this.expandState.add(groupId);
        }
        // Re-render only the group list (not keywords, not the full sidebar)
        const groupList = this.container.querySelector('#literature-group-list') as HTMLElement;
        if (!groupList) return;
        this.renderGroups(this.currentSelectedGroup);
    }

    async renderKeywords(selectedKeyword: string | null, entries?: LiteratureEntry[]): Promise<void> {
        const { t, storage } = this.context;
        const keywordList = this.container.querySelector('#literature-keyword-list') as HTMLElement;
        if (!keywordList) return;
        keywordList.innerHTML = '';

        const topKeywords = await storage.getTopKeywords(10, entries);

        const allItem = document.createElement('div');
        allItem.className = 'literature-keyword-item' + (selectedKeyword === null ? ' active' : '');
        allItem.textContent = t('allKeywords');
        allItem.setAttribute('data-keyword', '');
        allItem.addEventListener('click', () => {
            this.callbacks.onKeywordSelect?.(null);
        });
        keywordList.appendChild(allItem);

        for (const { keyword, count } of topKeywords) {
            const item = document.createElement('div');
            item.className = 'literature-keyword-item' + (selectedKeyword === keyword ? ' active' : '');

            const label = document.createElement('span');
            label.className = 'literature-keyword-label';
            label.textContent = keyword;
            item.appendChild(label);

            const countSpan = document.createElement('span');
            countSpan.className = 'literature-keyword-count';
            countSpan.textContent = String(count);
            item.appendChild(countSpan);

            item.setAttribute('data-keyword', keyword);
            item.addEventListener('click', () => {
                this.callbacks.onKeywordSelect?.(selectedKeyword === keyword ? null : keyword);
            });
            keywordList.appendChild(item);
        }
    }

    /**
     * Update the active keyword highlight without re-rendering the keyword list.
     * Call this after a keyword click to visually mark the selected keyword as active.
     */
    setActiveKeyword(keyword: string | null): void {
        const keywordList = this.container.querySelector('#literature-keyword-list') as HTMLElement;
        if (!keywordList) return;

        const items = Array.from(keywordList.querySelectorAll('.literature-keyword-item'));
        for (const item of items) {
            const keywordName = item.getAttribute('data-keyword');
            if (keywordName === '' || keywordName === null) {
                // "All Keywords" item
                item.className = 'literature-keyword-item' + (keyword === null ? ' active' : '');
            } else {
                item.className = 'literature-keyword-item' + (keywordName === keyword ? ' active' : '');
            }
        }
    }
}
