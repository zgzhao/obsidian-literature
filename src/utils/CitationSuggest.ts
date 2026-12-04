import { Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo } from 'obsidian';
import { LiteratureEntry } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { computeCitationInsert } from './citation';
export class CitationSuggest extends EditorSuggest<LiteratureEntry> {
    private storage: LiteratureStorage;

    constructor(app: any, storage: LiteratureStorage) {
        super(app);
        this.storage = storage;
        // Use a known Obsidian CSS class so the popup gets proper styling
        (this as any).limit = 10;
    }

    onTrigger(
        cursor: EditorPosition,
        editor: Editor,
        file: any,
    ): EditorSuggestTriggerInfo | null {
        // Get text from start of line to cursor
        const lineText = editor.getLine(cursor.line);
        const ch = cursor.ch;
        const textBefore = lineText.substring(0, ch);
        // Match `[@` at the end of the text, possibly with partial query
        const match = /\[@([^\]]*)$/.exec(textBefore);
        if (!match) return null;
        // Only the segment after the last `;` is the search query — searching the
        // whole body would make a multi-key fence (`[@a; qu`) match nothing.
        const inner = match[1];
        const query = inner.slice(inner.lastIndexOf(';') + 1).trim();
        return {
            start: { line: cursor.line, ch: ch - match[0].length },
            end: { line: cursor.line, ch },
            query,
        };
    }

    async getSuggestions(context: EditorSuggestContext): Promise<LiteratureEntry[]> {
        const query = (context.query || '').toLowerCase().trim();
        const all = this.storage.literature || [];
        if (!query) return all.slice(0, 10);
        return all.filter(entry => {
            const text = `${entry.id} ${entry.title} ${entry.authors.join(' ')} ${entry.year}`.toLowerCase();
            return text.includes(query);
        }).slice(0, 10);
    }

    renderSuggestion(entry: LiteratureEntry, el: HTMLElement): void {
        el.createDiv({
            cls: 'citation-suggest-item',
            attr: { style: 'display: flex; flex-direction: column; gap: 2px; padding: 4px 8px;' }
        });
        const titleEl = el.createDiv({ cls: 'citation-suggest-title', attr: { style: 'font-weight: 600; font-size: 14px;' } });
        titleEl.textContent = entry.title;
        const metaEl = el.createDiv({ cls: 'citation-suggest-meta', attr: { style: 'font-size: 12px; color: var(--text-muted);' } });
        metaEl.textContent = `${entry.authors[0] || 'Unknown'} (${entry.year || 'n.d.'}) — ${entry.id}`;
    }

    selectSuggestion(entry: LiteratureEntry, evt: MouseEvent | KeyboardEvent): void {
        if (!this.context) return;
        const editor = this.context.editor;
        const { start, end } = this.context;
        // The context covers the `[@query` prefix (multi-key: the segment after the
        // last `;`). Resolve it as if the caret sat at its end, so a completion
        // merges with neighbouring fences exactly like Ctrl+Shift+K does.
        const content = editor.getValue();
        const startOffset = editor.posToOffset(start);
        const endOffset = editor.posToOffset(end);
        const plan = computeCitationInsert(content, endOffset, endOffset, [entry.id]);
        if (plan && plan.from <= startOffset && plan.to >= endOffset) {
            editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));
            editor.setCursor(editor.offsetToPos(plan.cursor));
        } else {
            // Fallback: plain replacement of the suggestion range.
            const text = `[@${entry.id}]`;
            editor.replaceRange(text, start, end);
            editor.setCursor(editor.offsetToPos(startOffset + text.length));
        }
        this.close();
    }
}
