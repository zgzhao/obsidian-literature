import { LiteraturePaths } from '../storage/LiteraturePaths';
import { LiteratureGroup, LiteratureTag } from '../types';

const DEFAULT_GROUPS: LiteratureGroup[] = [
    { id: 'ml', name: 'Machine Learning', keywords: ['machine learning or deep learning or neural network'], color: '#FF6B6B' },
    { id: 'dm', name: 'Data Mining', keywords: ['data mining or clustering or feature extraction'], color: '#4ECDC4' },
    { id: 'review', name: 'Review', keywords: ['review or survey or state-of-the-art'], color: '#96CEB4' }
];

const DEFAULT_TAGS: LiteratureTag[] = [
    { id: 'read', name: 'Read', color: '#1E90FF' },
    { id: 'important', name: 'Important', color: '#FFA502' },
    { id: 'pending', name: 'Pending', color: '#2ED573' },
];

export async function ensureGroupsFile(app: any): Promise<LiteratureGroup[]> {
    const paths = new LiteraturePaths();
    const filePath = paths.groupsFile();
    
    try {
        if (await app.vault.adapter.exists(filePath)) {
            const content = await app.vault.adapter.read(filePath);
            const data = JSON.parse(content);
            return data.groups || [];
        } else {
            await app.vault.adapter.write(filePath, JSON.stringify({ groups: DEFAULT_GROUPS }, null, 2));
            return DEFAULT_GROUPS;
        }
    } catch (e) {
        console.error('Failed to ensure groups file:', e);
        return DEFAULT_GROUPS;
    }
}

export async function ensureTagsFile(app: any): Promise<LiteratureTag[]> {
    const paths = new LiteraturePaths();
    const filePath = paths.tagsFile();
    
    try {
        if (await app.vault.adapter.exists(filePath)) {
            const content = await app.vault.adapter.read(filePath);
            const data = JSON.parse(content);
            return data.tags || [];
        } else {
            await app.vault.adapter.write(filePath, JSON.stringify({ tags: DEFAULT_TAGS }, null, 2));
            return DEFAULT_TAGS;
        }
    } catch (e) {
        console.error('Failed to ensure tags file:', e);
        return DEFAULT_TAGS;
    }
}