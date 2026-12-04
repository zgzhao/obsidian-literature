import { LiteratureEntry, LiteratureGroup } from '../types';
import { parseQuery, evaluateQuery, getEntryText } from './queryParser';

export function matchGroups(literature: LiteratureEntry, groups: LiteratureGroup[]): LiteratureGroup[] {
    const matchedGroups: LiteratureGroup[] = [];
    const text = getEntryText(literature);

    for (const group of groups) {
        const keywords = group.keywords;
        if (keywords.length === 0) continue;

        // AND logic across all keyword expressions.
        // Each keyword string may contain `and`/`or`/parentheses for complex matching.
        const allMatch = keywords.every(keyword => {
            const node = parseQuery(keyword);
            return node ? evaluateQuery(node, text) : false;
        });

        if (allMatch) {
            matchedGroups.push(group);
        }
    }

    return matchedGroups;
}
