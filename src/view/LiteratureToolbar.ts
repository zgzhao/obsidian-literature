import { Notice } from 'obsidian';
import { ImportModal } from '../modal/ImportModal';
import { NewLiteratureModal } from '../modal/NewLiteratureModal';
import { PubMedModal } from '../modal/PubMedModal';
import { SearchScope } from '../types';
import { ViewContext, ViewCallbacks } from './types';
import { BaseComponent } from './BaseComponent';

export class LiteratureToolbar extends BaseComponent {
    private callbacks: Pick<ViewCallbacks, 'onSearch' | 'onSearchExecute' | 'onSearchScopeChange' | 'onOpenSettings' | 'onImport' | 'onNew' | 'onPubMedQuery'>;

    constructor(context: ViewContext, container: HTMLElement, callbacks: Pick<ViewCallbacks, 'onSearch' | 'onSearchExecute' | 'onSearchScopeChange' | 'onOpenSettings' | 'onImport' | 'onNew' | 'onPubMedQuery'>) {
        super(context, container);
        this.callbacks = callbacks;
    }

    /** The selectable scopes, in toolbar order (left → right). */
    private static SCOPES: { value: SearchScope; labelKey: string }[] = [
        { value: 'all', labelKey: 'searchScopeAll' },
        { value: 'abstract', labelKey: 'searchScopeAbstract' },
        { value: 'title', labelKey: 'searchScopeTitle' },
        { value: 'journal', labelKey: 'searchScopeJournal' },
        { value: 'authors', labelKey: 'searchScopeAuthors' },
        { value: 'notes', labelKey: 'searchScopeNotes' },
        { value: 'fulltext', labelKey: 'searchScopeFullText' },
    ];

    render(): void {
        const { t, app, storage } = this.context;
        const searchPlaceholder = t('searchPlaceholder');
        const importBtn = t('importLiterature');
        const addBtn = t('addLiterature');
        const settingsBtn = t('settings');
        const pubmedBtn = t('pubmedSearch');
        const pdfIndexBtn = t('updatePdfIndex');

        const scopeOptions = LiteratureToolbar.SCOPES
            .map(s => `<option value="${s.value}">${t(s.labelKey)}</option>`)
            .join('');

        this.container.innerHTML = `
            <select class="literature-scope-select" title="${t('searchScopeHint')}">
                ${scopeOptions}
            </select>
            <input type="text" class="literature-search" placeholder="🔍${searchPlaceholder}">
            <button class="literature-btn" id="literature-pubmed-btn" title="${pubmedBtn}">🌐</button>
            <button class="literature-btn" id="literature-import-btn" title="${importBtn}">📥</button>
            <button class="literature-btn" id="literature-new-btn" title="${addBtn}">📄</button>
            <button class="literature-btn" id="literature-update-pdfindex-btn" title="${pdfIndexBtn} · ${t('updatePdfIndexHint')}" aria-label="${pdfIndexBtn}">🔄</button>
            <button class="literature-btn" id="literature-settings-btn" title="${settingsBtn}">⚙️</button>
        `;

        this.bindEvents(app, storage);
    }

    private bindEvents(app: any, storage: any): void {
        const t = (key: string) => this.context.t(key);
        const scopeSelect = this.container.querySelector('.literature-scope-select');
        scopeSelect?.addEventListener('change', (e) => {
            this.callbacks.onSearchScopeChange?.((e.target as HTMLSelectElement).value as SearchScope);
        });

        const searchInput = this.container.querySelector('.literature-search');
        searchInput?.addEventListener('input', (e) => {
            this.callbacks.onSearch?.((e.target as HTMLInputElement).value);
        });
        searchInput?.addEventListener('keydown', (e: Event) => {
            const keyboardEvent = e as KeyboardEvent;
            if (keyboardEvent.key === 'Enter') {
                keyboardEvent.preventDefault();
                this.callbacks.onSearchExecute?.();
            }
        });

        this.container.querySelector('#literature-import-btn')?.addEventListener('click', () => {
            new ImportModal(app, storage, () => {
                this.callbacks.onImport?.();
            }).open();
        });

        this.container.querySelector('#literature-new-btn')?.addEventListener('click', () => {
            new NewLiteratureModal(app, storage, () => {
                this.callbacks.onNew?.();
            }).open();
        });

        this.container.querySelector('#literature-settings-btn')?.addEventListener('click', () => {
            this.callbacks.onOpenSettings?.();
        });

        // Manual pdfIndex.json rebuild. Disabled while running so a double
        // click cannot start two full scans; the index listeners registered by
        // the view re-render the attachment columns when it finishes.
        const pdfIndexBtn = this.container.querySelector('#literature-update-pdfindex-btn') as HTMLButtonElement | null;
        pdfIndexBtn?.addEventListener('click', async () => {
            if (pdfIndexBtn.disabled) return;
            pdfIndexBtn.disabled = true;
            try {
                const { files, associated } = await storage.updatePdfIndex();
                new Notice(
                    t('pdfIndexUpdated')
                        .replace('{files}', String(files))
                        .replace('{associated}', String(associated))
                );
            } catch (e) {
                console.error('Failed to update PDF index:', e);
                new Notice(`${t('pdfIndexUpdateFailed')} ${(e as Error).message}`);
            } finally {
                pdfIndexBtn.disabled = false;
            }
        });

        this.container.querySelector('#literature-pubmed-btn')?.addEventListener('click', () => {
            this.callbacks.onPubMedQuery?.();
        });
    }
}
