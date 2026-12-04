import { Modal, ButtonComponent } from 'obsidian';
import { LiteratureGroup } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { confirmDeleteGroup, openGroupEditor } from './GroupActions';
import { t as translate } from '../lang';

export class GroupModal extends Modal {
    storage: LiteratureStorage;
    onSave: () => void;
    t: (key: string) => string;

    constructor(app: any, storage: LiteratureStorage, onSave: () => void) {
        super(app);
        this.storage = storage;
        this.onSave = onSave;
        this.t = (key: string) => translate(this.app, key);
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass('literature-group-modal');
        contentEl.createEl('h2', { text: this.t('groupTitle') });

        const groupList = contentEl.createDiv('literature-group-list');
        this.renderGroupList(groupList);

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());

        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('addGroup'))
            .setCta()
            .onClick(() => this.addGroup());
    }

    renderGroupList(container: HTMLElement) {
        container.innerHTML = '';

        const allGroups = this.storage.getGroups();
        // Render tree: top-level groups first, sub-groups indented under their parent
        for (const group of allGroups.filter(g => !g.parentId)) {
            this.renderGroupItem(container, group, allGroups);
        }
    }

    private renderGroupItem(container: HTMLElement, group: LiteratureGroup, allGroups: LiteratureGroup[], isChild: boolean = false) {
        const item = container.createDiv('literature-group-item' + (isChild ? ' literature-sub-group' : ''));

        const colorBox = document.createElement('span');
        colorBox.className = 'literature-color-box';
        colorBox.style.backgroundColor = group.color;

        const info = document.createElement('div');
        info.className = 'literature-group-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'literature-group-name';
        nameEl.textContent = group.name;

        const keywordsEl = document.createElement('div');
        keywordsEl.className = 'literature-group-keywords';
        keywordsEl.textContent = group.keywords.join(', ');

        info.appendChild(nameEl);
        info.appendChild(keywordsEl);

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'literature-btn literature-btn-small literature-btn-danger';
        deleteBtn.textContent = this.t('delete');
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.deleteGroup(group);
        });

        item.appendChild(colorBox);
        item.appendChild(info);
        item.appendChild(deleteBtn);

        item.addEventListener('click', () => this.editGroup(group));

        container.appendChild(item);

        // Render sub-groups right below their parent (two-level flat structure)
        for (const child of allGroups.filter(g => g.parentId === group.id)) {
            this.renderGroupItem(container, child, allGroups, true);
        }
    }

    /** Re-render this modal's list and notify the host. */
    private refresh(): void {
        this.onSave();
        this.onOpen();
    }

    addGroup() {
        openGroupEditor(this.app, this.storage, {}, () => this.refresh());
    }

    editGroup(group: LiteratureGroup) {
        openGroupEditor(this.app, this.storage, { group }, () => this.refresh());
    }

    deleteGroup(group: LiteratureGroup) {
        confirmDeleteGroup(this.app, this.storage, group, () => this.refresh());
    }
}
