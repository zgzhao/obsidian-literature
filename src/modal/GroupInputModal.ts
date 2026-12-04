import { Modal, Notice, TextComponent, DropdownComponent, ButtonComponent } from 'obsidian';
import { LiteratureGroup } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { splitGroupKeywords } from '../utils/queryParser';
import { t as translate } from '../lang';

export interface GroupInputResult {
    name: string;
    keywords: string[];
    parentId?: string;
}

export interface GroupInputOptions {
    /** Edit this group instead of creating a new one. */
    group?: LiteratureGroup;
    /** Parent pre-selected when creating a sub-group. */
    defaultParentId?: string;
}

/**
 * Dropdown key for "no parent". Safe as a sentinel: `_` is stripped by
 * generateUniqueGroupId, so it can never collide with a real group id — an
 * empty key could, which used to shadow that option with a group name.
 */
const NO_PARENT = '__none__';

export class GroupInputModal extends Modal {
    storage: LiteratureStorage;
    onSubmit: (result: GroupInputResult) => void | Promise<void>;
    t: (key: string) => string;
    options: GroupInputOptions;

    constructor(app: any, storage: LiteratureStorage, onSubmit: (result: GroupInputResult) => void | Promise<void>, options: GroupInputOptions = {}) {
        super(app);
        this.storage = storage;
        this.onSubmit = onSubmit;
        this.t = (key: string) => translate(this.app, key);
        this.options = options;
    }

    onOpen() {
        const { contentEl } = this;
        const group = this.options.group;
        contentEl.empty();

        contentEl.createEl('h2', { text: group ? this.t('editGroup') : this.t('addGroup') });

        const nameInput = new TextComponent(contentEl)
            .setPlaceholder(this.t('groupName'))
            .setValue(group?.name || '');
        nameInput.inputEl.addClass('literature-modal-input');

        const keywordsInput = new TextComponent(contentEl)
            .setPlaceholder(this.t('keywordsPrompt'))
            .setValue(group?.keywords.join(', ') || '');
        keywordsInput.inputEl.addClass('literature-modal-input');

        // Parent group dropdown — only top-level groups are selectable (two-level structure)
        const parentOptions: Record<string, string> = { [NO_PARENT]: this.t('noParentGroup') };
        for (const g of this.storage.getGroups()) {
            if (g.parentId) continue; // sub-groups cannot be parents
            if (group && g.id === group.id) continue; // exclude self
            parentOptions[g.id] = g.name;
        }

        const parentLabel = contentEl.createEl('label', { text: this.t('parentGroup') });
        parentLabel.addClass('literature-modal-label');

        const parentInput = new DropdownComponent(contentEl)
            .addOptions(parentOptions)
            .setValue(group?.parentId || this.options.defaultParentId || NO_PARENT);
        parentInput.selectEl.addClass('literature-modal-input');

        // A group that already has sub-groups cannot be made a sub-group; the
        // select is disabled rather than rejected after the fact.
        if (group && this.storage.getChildren(group.id).length > 0) {
            parentInput.selectEl.disabled = true;
        }

        const buttonContainer = contentEl.createDiv('modal-button-container');

        const cancelBtn = new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());

        const submitBtn = new ButtonComponent(buttonContainer)
            .setButtonText(this.t('confirm'))
            .setCta()
            .onClick(() => this.handleSubmit(nameInput, keywordsInput, parentInput));

        nameInput.onChange(() => this.validateForm(nameInput, submitBtn));
        keywordsInput.onChange(() => this.validateForm(nameInput, submitBtn));

        this.validateForm(nameInput, submitBtn);
    }

    validateForm(nameInput?: TextComponent, submitBtn?: ButtonComponent) {
        if (!nameInput || !submitBtn) return;

        const name = nameInput.getValue().trim();
        submitBtn.setDisabled(!name);
    }

    handleSubmit(nameInput: TextComponent, keywordsInput: TextComponent, parentInput: DropdownComponent) {
        const name = nameInput.getValue().trim();
        if (!name) {
            new Notice(this.t('groupNameEmpty'));
            return;
        }

        // An empty value means either the sentinel or a parentId that no longer
        // exists (setValue cannot select it) — both mean "top-level".
        const rawParent = parentInput.getValue();
        const parentId = (rawParent && rawParent !== NO_PARENT) ? rawParent : undefined;

        // Keep two-level structure: a group with sub-groups cannot become a
        // sub-group. The dropdown is disabled in that case, so only user-driven
        // parent changes reach this check.
        if (parentId && !parentInput.selectEl.disabled && this.options.group
            && this.storage.getChildren(this.options.group.id).length > 0) {
            new Notice(this.t('groupHasChildren'));
            return;
        }

        this.close();
        void Promise.resolve(this.onSubmit({
            name,
            keywords: splitGroupKeywords(keywordsInput.getValue()),
            parentId,
        })).catch((e) => console.error('Failed to save group:', e));
    }
}
