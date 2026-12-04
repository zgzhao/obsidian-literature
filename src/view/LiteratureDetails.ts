import { Menu, Notice } from 'obsidian';
import { LiteratureEntry, LiteratureGroup, DEFAULT_PLUGIN_SETTINGS } from '../types';
import { parseQuery, extractAllKeywords, findKeywordRanges, isRegexKeyword } from '../utils/queryParser';
import { LiteratureActions, LiteratureActionContext } from '../utils/literatureActions';
import { ViewContext, ViewCallbacks } from './types';
import { BaseComponent } from './BaseComponent';

/** Detail font size bounds — must match the slider limits in SettingsModal. */
const MIN_DETAIL_FONT_SIZE = 10;
const MAX_DETAIL_FONT_SIZE = 24;
/** Wheel pixels per 1px of font — one classic mouse notch (~100px) = 1px. */
const WHEEL_PIXELS_PER_FONT_STEP = 100;
/** Wait for scrolling to stop before writing the size to settings.json. */
const FONT_SIZE_SAVE_DELAY_MS = 150;

export class LiteratureDetails extends BaseComponent {
    private callbacks: Pick<ViewCallbacks, 'onLiteratureAction'>;
    private actionHandler: LiteratureActions;
    private abstractExpanded: boolean = false;
    private fontSizeDebounceTimer: number | null = null;
    /**
     * Sub-pixel wheel remainder. Trackpads fire many tiny deltas while a
     * classic wheel fires one large notch; accumulating lets both advance
     * the font in whole 1px steps instead of clamping to min/max.
     */
    private fontSizeAccumulator: number | null = null;
    /**
     * Handler refs for the container-level listeners. `render()` runs on every
     * selection while `this.container` survives across renders, so the old
     * handler must be removed before a new one is added — otherwise handlers
     * accumulate and each wheel notch applies N font steps at once.
     */
    private wheelHandler: ((e: WheelEvent) => void) | null = null;
    private contextmenuHandler: ((e: MouseEvent) => void) | null = null;

    constructor(context: ViewContext, container: HTMLElement, callbacks: Pick<ViewCallbacks, 'onLiteratureAction'>) {
        super(context, container);
        this.callbacks = callbacks;
        const actionContext: LiteratureActionContext = {
            app: context.app,
            storage: context.storage,
            settings: context.settings,
            t: context.t,
        };
        this.actionHandler = new LiteratureActions(actionContext);
    }

    render(literature: LiteratureEntry | null, detailFontSize: number, query?: string, selectedGroup?: string | null, selectedKeyword?: string | null): void {
        const { t, storage } = this.context;

        this.container.style.fontSize = `${detailFontSize}px`;
        // An externally changed size (settings slider, reload) wins over an
        // in-flight wheel zoom — drop the leftover fractional remainder.
        if (this.fontSizeAccumulator !== null && Math.round(this.fontSizeAccumulator) !== detailFontSize) {
            this.fontSizeAccumulator = null;
        }
        this.abstractExpanded = false;

        if (!literature) {
            this.container.innerHTML = `<div class="literature-empty-detail"><p>${t('selectLiterature')}</p></div>`;
            // Re-bind without an entry so no listener keeps acting on the
            // previously displayed literature.
            this.bindContainerEvents(null);
            return;
        }

        // Build highlight keywords from search query + selected group + selected keyword
        const highlightKeywords = this.buildHighlightKeywords(query, literature, storage, selectedGroup, selectedKeyword);

        const displayGroups = storage.getDisplayGroups(literature);

        const publicationLabel = t('detailPublication');
        const abstractLabel = t('detailAbstract');
        const keywordsLabel = t('detailKeywords');
        const groupsLabel = t('groupTitle');
        const institutionLabel = t('detailInstitution');
        const fundLabel = t('fund');
        const urlLabel = t('url');
        const noAbstract = t('noAbstract');
        const noKeywords = t('noKeywords');

        const hl = (text: string | null | undefined) => this.highlightKeywords(text, highlightKeywords);
        const citation = this.actionHandler.generateCitation(literature);
        const escapedCitation = citation ? this.escapeHtml(citation) : '';

        this.container.innerHTML = `
            <div class="literature-detail-content">
                <h2 class="literature-detail-title">${hl(literature.title)}</h2>
                <div class="literature-section">
                    <div class="literature-section-title">${publicationLabel}</div>
                    <div>${hl((literature.authors || []).join('; '))}</div>
                    <div>
                        ${hl(String(literature.year || ''))} · ${hl(literature.journal || '')}
                        ${literature.volume ? `· ${hl(literature.volume || '')}` : ''}
                        ${literature.issue ? `(${hl(literature.issue || '')})` : ''}
                        ${literature.pages ? `: ${hl(literature.pages || '')}` : ''}
                    </div>
                    ${literature.doi ? `<div>DOI: <span class="literature-link" data-doi="${literature.doi}" style="cursor: pointer; color: var(--interactive-accent); text-decoration: underline;">${literature.doi}</span></div>` : ''}
                    ${literature.url ? `<div>${urlLabel}: <span class="literature-link" data-url="${this.escapeHtml(literature.url)}" title="${this.escapeHtml(literature.url)}">${this.escapeHtml(literature.url)}</span></div>` : ''}
                </div>
                <div class="literature-section">
                    <div class="literature-section-title">${abstractLabel}</div>
                    <div class="literature-abstract" id="literature-abstract-content">${hl(literature.abstract || noAbstract)}</div>
                </div>
                ${literature.institution ? `
                <div class="literature-section">
                    <div class="literature-section-title">${institutionLabel}</div>
                    <div>${hl(literature.institution)}</div>
                </div>
                ` : ''}
                ${literature.fund ? `
                <div class="literature-section">
                    <div class="literature-section-title">${fundLabel}</div>
                    <div>${hl(literature.fund)}</div>
                </div>
                ` : ''}
                ${citation ? `
                <div class="literature-section">
                    <div class="literature-section-title">${t('citation')}</div>
                    <div class="literature-citekey">${literature.id}</div>
                    <div class="literature-citation">${escapedCitation}</div>
                    <div class="literature-citation-copy">
                        <button class="literature-btn literature-btn-secondary literature-citation-copy-btn" data-citation="${this.escapeHtml(citation)}">${t('copy')}</button>
                    </div>
                </div>
                ` : ''}
                ${literature.keywords.length > 0 ? `
                <div class="literature-section">
                    <div class="literature-section-title">${keywordsLabel}</div>
                    <div class="literature-keywords">${hl((literature.keywords || []).join(', ') || noKeywords)}</div>
                </div>
                ` : ''}
                ${displayGroups.length > 0 ? `
                <div class="literature-section">
                    <div class="literature-section-title">${groupsLabel}</div>
                    <div>
                        ${displayGroups.map((dg: any) => `
                            <span class="literature-group-tag">${dg.displayName}</span>
                        `).join('')}
                    </div>
                </div>
                ` : ''}
            </div>
        `;
        // 刷新后滚动到容器顶部
        this.container.scrollTop = 0;
        this.bindEvents(literature);
    }

    /**
     * Collect keywords to highlight from the search query + selected group
     * (and its parent group if it's a sub-group) + selected keyword.
     * Does NOT include keywords from other groups the entry may belong to.
     */
    private buildHighlightKeywords(query: string | undefined, literature: LiteratureEntry, storage: any, selectedGroup?: string | null, selectedKeyword?: string | null): string[] {
        const keywords: string[] = [];

        // Keywords from the search query — extract individual terms via AST
        if (query?.trim()) {
            const node = parseQuery(query);
            if (node) {
                for (const kw of extractAllKeywords(node)) {
                    // Keep individual words so single-word matches still work
                    keywords.push(kw);
                }
            } else {
                keywords.push(query.trim());
            }
        }

        // Keywords from the selected group (and its parent if sub-group).
        if (selectedGroup) {
            const allGroups = storage.getGroups() as LiteratureGroup[];
            const group = allGroups.find((g: LiteratureGroup) => g.id === selectedGroup);
            if (group) {
                const kwList: string[] = [...group.keywords];
                if (group.parentId) {
                    const parent = allGroups.find((g: LiteratureGroup) => g.id === group.parentId);
                    if (parent) {
                        kwList.unshift(...parent.keywords);
                    }
                }
                for (const kw of kwList) {
                    for (const term of this.getHighlightTerms(kw)) {
                        keywords.push(term);
                    }
                }
            }
        }

        // Selected keyword
        if (selectedKeyword) {
            keywords.push(selectedKeyword);
        }

        // Deduplicate and sort by length (longest first to avoid partial overlap).
        // Regex keywords keep their original case (`\W` ≠ `\w`) — only plain words are lowercased.
        const unique = [...new Set(keywords.map(k => (isRegexKeyword(k) ? k : k.toLowerCase())))];
        unique.sort((a, b) => b.length - a.length);
        return unique;
    }

    /**
     * Extract highlighting terms from a group keyword expression.
     *
     * For simple phrases without operators ("forest management", "receptor"),
     * keep the entire string as one phrase so multi-word terms are highlighted
     * as a whole rather than split into individual words.
     *
     * For expressions with boolean operators or parentheses
     * ("receptor or TIR1", "auxin and (plant or crop)"), extract individual
     * leaf keywords via the AST so that each meaningful term gets highlighted
     * independently rather than being joined into implausible multi-word phrases.
     */
    private getHighlightTerms(kw: string): string[] {
        // Has boolean operators or parentheses → extract leaf keywords via AST
        if (/\b(and|or)\b/i.test(kw) || kw.includes('(') || kw.includes(')')) {
            const node = parseQuery(kw);
            if (node) return extractAllKeywords(node);
            return [kw];
        }
        // Simple phrase — keep whole, strip quotes if any
        return [kw.replace(/^["']|["']$/g, '')];
    }

    /**
     * Wrap all occurrences of the given keywords in the text with <mark> tags.
     * Uses the longest-match-first strategy for overlapping keywords.
     */
    private highlightKeywords(text: string | null | undefined, keywords: string[]): string {
        if (!text) return '';
        if (keywords.length === 0) return this.escapeHtml(text);

        // Match ranges live in the original (unescaped) text — regex keywords
        // and plain keywords alike (see findKeywordRanges). Since HTML escaping
        // only adds length, build the result from raw text segments with
        // mark tags to keep positions consistent.
        const ranges = findKeywordRanges(text, keywords);
        if (ranges.length === 0) return this.escapeHtml(text);

        let result = '';
        let lastEnd = 0;
        for (const range of ranges) {
            result += this.escapeHtml(text.slice(lastEnd, range.start));
            result += '<mark>' + this.escapeHtml(text.slice(range.start, range.end)) + '</mark>';
            lastEnd = range.end;
        }
        result += this.escapeHtml(text.slice(lastEnd));

        return result;
    }

    private bindEvents(literature: LiteratureEntry): void {
        const { t, app } = this.context;

        const doiLink = this.container.querySelector('.literature-link[data-doi]');
        doiLink?.addEventListener('click', (e) => {
            e.preventDefault();
            const doi = (e.target as HTMLElement).dataset.doi;
            if (doi) {
                window.open(`https://doi.org/${doi}`, '_blank');
            }
        });

        const urlLink = this.container.querySelector('.literature-link[data-url]');
        urlLink?.addEventListener('click', (e) => {
            e.preventDefault();
            const url = (e.target as HTMLElement).dataset.url;
            if (url) {
                window.open(/^https?:\/\//i.test(url) ? url : `https://${url}`, '_blank');
            }
        });

        const abstractToggle = this.container.querySelector('#literature-abstract-toggle');
        abstractToggle?.addEventListener('click', () => {
            this.abstractExpanded = !this.abstractExpanded;
            const content = this.container.querySelector('#literature-abstract-content');
            const toggle = this.container.querySelector('#literature-abstract-toggle');
            const span = toggle?.querySelector('span');
            const svg = toggle?.querySelector('svg');

            if (content) {
                content.classList.toggle('expanded', this.abstractExpanded);
                content.classList.toggle('collapsed', !this.abstractExpanded);
            }
            if (toggle) toggle.classList.toggle('expanded', this.abstractExpanded);
            if (span) span.textContent = this.abstractExpanded ? t('collapse') : t('expand');
            if (svg) {
                svg.innerHTML = this.abstractExpanded
                    ? '<path d="M5 15l7-7 7 7" stroke-linecap="round" stroke-linejoin="round"/>'
                    : '<path d="M19 9l-7 7-7-7" stroke-linecap="round" stroke-linejoin="round"/>';
            }
        });

        this.bindContainerEvents(literature);

        const copyBtn = this.container.querySelector('.literature-citation-copy-btn');
        copyBtn?.addEventListener('click', async () => {
            const citation = (copyBtn as HTMLElement).dataset.citation;
            if (citation) {
                await navigator.clipboard.writeText(citation);
                new Notice(t('copied'));
            }
        });
    }

    /** Font size currently applied to the container (px). */
    private getRenderedFontSize(): number {
        const parsed = parseFloat(this.container.style.fontSize);
        return Number.isFinite(parsed) ? parsed : DEFAULT_PLUGIN_SETTINGS.detailFontSize;
    }

    /**
     * Bind the listeners that live on the persistent container element.
     * Always remove the previous handler first (see the field docs above);
     * `literature` is captured so no handler acts on a stale entry.
     */
    private bindContainerEvents(literature: LiteratureEntry | null): void {
        if (this.wheelHandler) {
            this.container.removeEventListener('wheel', this.wheelHandler);
        }
        if (this.contextmenuHandler) {
            this.container.removeEventListener('contextmenu', this.contextmenuHandler);
        }

        this.wheelHandler = (e: WheelEvent) => this.handleWheel(e, literature);
        this.contextmenuHandler = (e: MouseEvent) => {
            e.preventDefault();
            if (literature) {
                this.showContextMenu(e, literature);
            }
        };

        this.container.addEventListener('wheel', this.wheelHandler, { passive: false });
        this.container.addEventListener('contextmenu', this.contextmenuHandler);
    }

    /**
     * Ctrl/Cmd + wheel adjusts the detail font size instead of scrolling.
     * Deltas are normalized to pixels and accumulated in a fractional buffer,
     * so a trackpad glide and a discrete mouse notch both step smoothly by
     * 1px per notch instead of jumping straight between the min/max.
     */
    private handleWheel(e: WheelEvent, literature: LiteratureEntry | null): void {
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!literature) return;

        // deltaMode: 0 = pixels, 1 = lines, 2 = pages.
        const pxPerUnit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
        const deltaPx = e.deltaY * pxPerUnit;

        // Scroll down (positive deltaY) shrinks the font, matching the
        // previous behaviour. The accumulator keeps the sub-pixel remainder.
        const base = this.fontSizeAccumulator ?? this.getRenderedFontSize();
        const target = Math.max(
            MIN_DETAIL_FONT_SIZE,
            Math.min(MAX_DETAIL_FONT_SIZE, base - deltaPx / WHEEL_PIXELS_PER_FONT_STEP)
        );
        this.fontSizeAccumulator = target;

        const newSize = Math.round(target);
        if (newSize === this.getRenderedFontSize()) return;
        this.container.style.fontSize = `${newSize}px`;

        // Update the view's in-memory size immediately (no disk IO, no
        // re-render) so a concurrent render keeps the new size instead of
        // repainting the stale persisted value mid-scroll.
        this.callbacks.onLiteratureAction?.('adjustFontSize', literature, { size: newSize, persist: false });

        // Persist only after scrolling stops.
        if (this.fontSizeDebounceTimer !== null) {
            clearTimeout(this.fontSizeDebounceTimer);
        }
        this.fontSizeDebounceTimer = window.setTimeout(() => {
            this.fontSizeDebounceTimer = null;
            this.callbacks.onLiteratureAction?.('adjustFontSize', literature, { size: newSize, persist: true });
        }, FONT_SIZE_SAVE_DELAY_MS);
    }

    private showContextMenu(e: MouseEvent, lit: LiteratureEntry): void {
        const { t, app } = this.context;
        const menu = new Menu();
        const selectedText = window.getSelection()?.toString().trim();
        if (selectedText) {
            const sdcvPlugin = app.plugins.plugins['sdcv-query'];
            if (sdcvPlugin && typeof sdcvPlugin.queryAndShow === 'function') {
                menu.addItem((item) => {
                    item.setTitle(t('dictionaryLookup'))
                        .setIcon('search')
                        .onClick(() => {
                            sdcvPlugin.queryAndShow(selectedText);
                        });
                });
            }
        } else {
            menu.addItem((item) => {
                item.setTitle(t('edit'))
                    .setIcon('pencil')
                    .onClick(() => this.actionHandler.editLiterature(lit));
            });

            menu.addItem((item) => {
                item.setTitle(t('literatureNotes'))
                    .setIcon('file-text');
                // Real submenu, expanded by Obsidian on hover (and on click /
                // Enter). Populated from the vault index only, so opening this
                // context menu writes nothing to the vault.
                this.actionHandler.attachNoteSubmenu(item, lit, this.container);
            });

            menu.addItem((item) => {
                item.setTitle(t('dataFolder'))
                    .setIcon('folder-open')
                    .onClick(() => this.actionHandler.openDataFolder(lit));
            });

            menu.addItem((item) => {
                item.setTitle(t('aiAnalyze'))
                    .setIcon('sparkles')
                    .onClick(() => this.actionHandler.aiAnalyzeLiterature(lit));
            });

            menu.addSeparator();

            menu.addItem((item) => {
                item.setTitle(t('delete'))
                    .setIcon('trash-2')
                    .setWarning(true)
                    .onClick(async () => {
                        this.callbacks.onLiteratureAction?.('delete', lit);
                    });
            });
        }

        menu.showAtPosition({ x: e.clientX, y: e.clientY });
    }

    private escapeHtml(text: string): string {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    onDestroy(): void {
        if (this.fontSizeDebounceTimer !== null) {
            clearTimeout(this.fontSizeDebounceTimer);
            this.fontSizeDebounceTimer = null;
        }
        if (this.wheelHandler) {
            this.container.removeEventListener('wheel', this.wheelHandler);
            this.wheelHandler = null;
        }
        if (this.contextmenuHandler) {
            this.container.removeEventListener('contextmenu', this.contextmenuHandler);
            this.contextmenuHandler = null;
        }
    }
}
