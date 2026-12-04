import { LiteratureEntry } from '../types';

/**
 * What changed between two snapshots. Explicit flags instead of snapshot
 * diffing, because subscribers must react very differently per field — most
 * importantly, an `entries` change must never re-render a literature tab
 * (two open tabs would then ping-pong: render → publish → render → ...).
 */
export interface SelectionChange {
    groupChanged: boolean;
    keywordChanged: boolean;
    entriesChanged: boolean;
    /** Group definitions (name / colour / hierarchy) changed. */
    groupsChanged: boolean;
}

export interface SelectionSnapshot {
    /** Selected group id, or null for the "All Literature" pseudo-group. */
    group: string | null;
    keyword: string | null;
    /**
     * Group / query result of the most recent literature-tab render, *before*
     * the keyword filter is applied — the sidebar derives its keyword list
     * from this. `null` means no tab has published a list yet.
     */
    entries: LiteratureEntry[] | null;
}

type Subscriber = (snapshot: SelectionSnapshot, change: SelectionChange) => void;

/**
 * Group and keyword selection shared by the docked sidebar view and every
 * literature tab, so picking a group in the sidenav moves all open tabs.
 * Module-level singleton, mirroring layoutSettings / settingsFile.
 *
 * Checkbox selection and the current entry stay per-tab on purpose: those are
 * each tab's own editing context.
 */
class LiteratureSelectionStore {
    private group: string | null = null;
    private keyword: string | null = null;
    private entries: LiteratureEntry[] | null = null;
    private subscribers: Subscriber[] = [];

    subscribe(fn: Subscriber): () => void {
        this.subscribers.push(fn);
        return () => {
            const i = this.subscribers.indexOf(fn);
            if (i >= 0) this.subscribers.splice(i, 1);
        };
    }

    getSnapshot(): SelectionSnapshot {
        return { group: this.group, keyword: this.keyword, entries: this.entries };
    }

    /** Selecting a group always drops the keyword filter (existing convention). */
    setGroup(group: string | null): void {
        if (group === this.group && this.keyword === null) return;
        const groupChanged = group !== this.group;
        const keywordChanged = this.keyword !== null;
        this.group = group;
        this.keyword = null;
        this.emit({ groupChanged, keywordChanged });
    }

    setKeyword(keyword: string | null): void {
        if (keyword === this.keyword) return;
        this.keyword = keyword;
        this.emit({ keywordChanged: true });
    }

    /** Reference comparison — callers publish the array they just built. */
    setEntries(entries: LiteratureEntry[]): void {
        if (entries === this.entries) return;
        this.entries = entries;
        this.emit({ entriesChanged: true });
    }

    /** Group create / rename / delete: both the tree and the lists must refresh. */
    notifyGroupsChanged(): void {
        this.emit({ groupsChanged: true });
    }

    /**
     * Synchronous fan-out over a copy of the subscriber list, so a subscriber
     * may (un)subscribe or call `set*` while being notified: the nested emit
     * runs to completion first and every subscriber still sees a consistent
     * snapshot.
     */
    private emit(change: Partial<SelectionChange>): void {
        const full: SelectionChange = {
            groupChanged: false,
            keywordChanged: false,
            entriesChanged: false,
            groupsChanged: false,
            ...change,
        };
        const snapshot = this.getSnapshot();
        for (const fn of [...this.subscribers]) fn(snapshot, full);
    }
}

export const literatureSelection = new LiteratureSelectionStore();
