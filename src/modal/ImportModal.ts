import { Modal, Notice, ButtonComponent, Platform } from 'obsidian';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { ImportFormat, ImportParser } from '../parser/ImportParser';
import { generateId } from '../utils/idGenerator';
import { t as translate } from '../lang';

export class ImportModal extends Modal {
    storage: LiteratureStorage;
    onImport: () => void;
    t: (key: string) => string;
    /** "Delete the source file after import" — desktop only, opt-in per import. */
    private deleteSourceCheckbox: HTMLInputElement | null = null;

    constructor(app: any, storage: LiteratureStorage, onImport: () => void) {
        super(app);
        this.storage = storage;
        this.onImport = onImport;
        this.t = (key: string) => translate(this.app, key);
    }

    onOpen() {
        const { contentEl } = this;

        contentEl.createEl('h2', { text: this.t('importLiterature') });
        contentEl.createEl('p', { text: this.t('importFileHint'), cls: 'literature-modal-subtitle' });

        // Opt-in source-file cleanup. Hidden on mobile: trashing an arbitrary
        // file path needs Electron's shell, which only desktop builds have.
        if (Platform.isDesktopApp) {
            const optionRow = contentEl.createDiv('literature-import-delete-option');
            const checkbox = optionRow.createEl('input', { type: 'checkbox' });
            checkbox.id = 'literature-import-delete-source';
            const label = optionRow.createEl('label', { text: this.t('importDeleteSource') });
            label.htmlFor = checkbox.id;
            this.deleteSourceCheckbox = checkbox;
        }

        const fileInput = contentEl.createEl('input', { type: 'file' });
        fileInput.accept = '.bib,.bibtex,.txt,.ris,.nbib';
        fileInput.style.display = 'none';

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());

        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('importLiterature'))
            .setCta()
            .onClick(() => fileInput.click());

        fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
    }

    async handleFileSelect(e: Event) {
        const input = e.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (event) => {
            const content = event.target?.result as string;
            // Keep the File around: if "delete after import" is checked, we
            // need its on-disk path once the import finished.
            await this.parseAndImport(content, file);
        };
        reader.readAsText(file);
    }

    async parseAndImport(content: string, sourceFile?: File) {
        // The format (BibTeX vs CNKI export) is detected from the file content
        // by the parser, not chosen by the user.
        const { format, literatures } = ImportParser.parse(content);

        if (literatures.length === 0) {
            new Notice(this.t('noLiterature'));
            this.close();
            return;
        }

        // Refresh entry metadata for duplicate checking
        this.storage.refreshAllEntryMeta();
        const allIds = new Set(this.storage.allEntryMeta.map(m => m.id));

        let imported = 0;
        let skipped = 0;
        let duplicate = 0;

        const progressBar = this.contentEl.createEl('div', 'literature-progress-bar');
        const progressText = this.contentEl.createEl('div', 'literature-progress-text');

        // Batch scope: the PDF index rebuilds once after the whole import,
        // not once per entry.
        await this.storage.withPdfRebuildBatch(async () => {
            for (let i = 0; i < literatures.length; i++) {
                const literature = literatures[i];

                if (!literature.title || !literature.authors || !literature.year) {
                    skipped++;
                    continue;
                }

                // Skip if the generated ID matches an existing entry file
                const generatedId = generateId(literature.authors, literature.year, literature.doi, literature.pmid, literature.pages);
                if (allIds.has(generatedId)) {
                    duplicate++;
                    continue;
                }

                await this.storage.addLiterature(literature);
                imported++;
                // Remember the new id so a duplicate record later in the same
                // file is counted as duplicated instead of overwriting it.
                allIds.add(generatedId);

                const progress = ((i + 1) / literatures.length) * 100;
                progressBar.style.width = `${progress}%`;
                progressText.textContent = `${this.t('importing')} ${i + 1}/${literatures.length}`;
            }
        });

        // Opt-in cleanup, only after something actually landed: deleting the
        // source when every record was a duplicate/skipped would drop records
        // the library never received.
        const deleteRequested = this.deleteSourceCheckbox?.checked === true;
        let sourceDeleted = false;
        let sourceDeleteError = '';
        if (deleteRequested && sourceFile && imported > 0) {
            const result = await this.trashSourceFile(sourceFile);
            sourceDeleted = result.ok;
            sourceDeleteError = result.error ?? '';
        }

        const formatLabels: Record<ImportFormat, string> = {
            bibtex: 'importFormatBibtex',
            cnki: 'importFormatCnki',
            ris: 'importFormatRis',
            medline: 'importFormatMedline',
        };
        const formatName = this.t(formatLabels[format]);
        const msg = `${this.t('imported')} ${imported} · ${formatName}` +
            (skipped > 0 ? `, ${this.t('skipped')} ${skipped}` : '') +
            (duplicate > 0 ? `, ${this.t('duplicated')} ${duplicate}` : '') +
            (sourceDeleted ? ` · ${this.t('importSourceDeleted')}` : '');
        new Notice(msg);
        if (sourceDeleteError) {
            new Notice(`${this.t('importSourceDeleteFailed')} ${sourceDeleteError}`.trim());
        } else if (deleteRequested && imported === 0) {
            new Notice(this.t('importSourceKept'));
        }
        this.onImport();
        this.close();
    }

    /**
     * Move the imported source file to the OS trash (recoverable), never
     * unlink. Path resolution mirrors the PDF-drop path: `webUtils` on
     * Electron ≥ 32, `File.path` on older builds. Never throws — the import
     * itself already succeeded, so a cleanup failure must not look like one.
     */
    private async trashSourceFile(file: File): Promise<{ ok: boolean; error?: string }> {
        try {
            const { webUtils, shell } = require('electron');
            const sourcePath = webUtils?.getPathForFile?.(file) || (file as any).path || '';
            if (!sourcePath) return { ok: false };
            await shell.trashItem(sourcePath);
            return { ok: true };
        } catch (e) {
            return { ok: false, error: (e as Error)?.message || String(e) };
        }
    }
}
