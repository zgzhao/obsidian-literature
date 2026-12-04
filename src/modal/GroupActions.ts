import { App, Notice } from 'obsidian';
import { LiteratureGroup } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { GroupInputModal } from './GroupInputModal';
import type { GroupInputResult } from './GroupInputModal';
import { ConfirmModal } from './ConfirmModal';
import { t as translate } from '../lang';

/** Colour palette for new groups; picked by group count so colours spread evenly. */
const GROUP_COLORS = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD', '#98D8C8'];

/** Next colour in the palette. Must be read before the group is added. */
export function pickGroupColor(storage: LiteratureStorage): string {
    return GROUP_COLORS[storage.getGroups().length % GROUP_COLORS.length];
}

/** Build a group from a form result and append it to the storage. */
export function createGroup(storage: LiteratureStorage, result: GroupInputResult): LiteratureGroup {
    const group: LiteratureGroup = {
        id: storage.generateUniqueGroupId(result.name),
        name: result.name,
        keywords: result.keywords,
        color: pickGroupColor(storage),
        parentId: result.parentId,
    };
    storage.addGroup(group);
    return group;
}

/**
 * Apply a form result to an existing group. The id is deliberately kept:
 * sub-groups reference it through parentId, so re-keying a renamed group
 * would orphan them.
 */
export function applyGroupEdit(storage: LiteratureStorage, group: LiteratureGroup, result: GroupInputResult): void {
    group.name = result.name;
    group.keywords = result.keywords;
    if (result.parentId) {
        group.parentId = result.parentId;
    } else {
        delete group.parentId;
    }
}

export interface GroupEditorOptions {
    /** Edit this group instead of creating a new one. */
    group?: LiteratureGroup;
    /** Parent pre-selected when creating a sub-group. */
    defaultParentId?: string;
}

/** Open the "add / edit group" form and persist the result. */
export function openGroupEditor(app: App, storage: LiteratureStorage, options: GroupEditorOptions, onChanged: () => void): void {
    new GroupInputModal(app, storage, async (result) => {
        if (options.group) {
            applyGroupEdit(storage, options.group, result);
        } else {
            createGroup(storage, result);
        }
        await storage.saveGroups();
        onChanged();
    }, options).open();
}

/** Confirm deletion of a group, sub-groups included. */
export function confirmDeleteGroup(app: App, storage: LiteratureStorage, group: LiteratureGroup, onChanged: () => void): void {
    const t = (key: string) => translate(app, key);
    new ConfirmModal(app, t('deleteGroupConfirm').replace('{name}', group.name), async () => {
        // ConfirmModal does not await onConfirm, so failures have to be caught here.
        try {
            storage.removeGroup(group.id);
            await storage.saveGroups();
            new Notice(t('groupDeleted').replace('{name}', group.name));
            onChanged();
        } catch (e) {
            console.error('Failed to delete group:', e);
        }
    }).open();
}
