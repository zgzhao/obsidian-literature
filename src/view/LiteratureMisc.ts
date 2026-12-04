import { Menu, Modal, Notice, TextComponent, ButtonComponent } from 'obsidian';
import { LiteratureEntry, OcrSaveMode } from '../types';
import { ViewContext, ViewCallbacks } from './types';
import { BaseComponent } from './BaseComponent';
import { t as translate } from '../lang';
import { ocrExtractText } from '../utils/ocr';
import { convertLatexForObsidian } from '../utils/latexFormatter';
import { getOllamaRunning } from '../utils/ollama';
import { menuAnchor } from '../utils/literatureActions';
import { ConfirmModal } from '../modal/ConfirmModal';

export class LiteratureMisc extends BaseComponent {
    private callbacks: Pick<ViewCallbacks, 'onLiteratureAction'>;
    private clickHandler: ((e: MouseEvent) => void) | null = null;
    private contextmenuHandler: ((e: MouseEvent) => void) | null = null;
    private _renderId: number = 0;

    constructor(context: ViewContext, container: HTMLElement, callbacks: Pick<ViewCallbacks, 'onLiteratureAction'>) {
        super(context, container);
        this.callbacks = callbacks;
    }

    async render(literature: LiteratureEntry | null, showRightPanel: boolean): Promise<void> {
        const { t, storage, app } = this.context;

        if (!showRightPanel || !literature) {
            this.container.innerHTML = '';
            return;
        }

        const renderId = ++this._renderId;

        // PDF files come from the persisted PdfIndex (O(1), no vault scan).
        const pdfFiles = await storage.getPdfFiles(literature.id, literature);
        const filesLabel = t('detailFiles');

        let pdfHtml = '';
        if (pdfFiles.length > 0) {
            pdfHtml = `
                <div class="literature-section">
                    <div class="literature-section-title">${filesLabel}</div>
                    <ul class="literature-pdf-list">
                        ${pdfFiles.map((pdf: any) => `
                            <li class="literature-pdf-item" data-path="${pdf.path}">${pdf.name}</li>
                        `).join('')}
                    </ul>
                </div>
            `;
        }

        const pdfDropZoneHtml = `
            <div class="literature-section">
                <div class="literature-section-title">${t('addPdf')}</div>
                <div class="literature-pdf-drop-zone" id="literature-pdf-drop-zone">
                    <div class="literature-pdf-drop-zone-icon">📄</div>
                    <div class="literature-pdf-drop-zone-text">${t('dropPdf')}</div>
                    <div class="literature-pdf-drop-zone-hint">${t('pdfFormat')}</div>
                </div>
            </div>
        `;

        // Skip if a newer render has been requested (race condition guard)
        if (renderId !== this._renderId) return;

        this.container.innerHTML = `
            <div class="literature-detail-actions">
                <div class="literature-actions">
                    <button class="literature-btn" id="literature-data-btn">📁 ${t('dataFolder')}</button>
                    <button class="literature-btn" id="literature-open-note-btn">📌 ${t('literatureNotes')}</button>
                </div>
                <div class="literature-data-content">
                    ${pdfHtml}
                    ${pdfDropZoneHtml}
                </div>
            </div>
        `;

        // Skip bindEvents if stale
        if (renderId !== this._renderId) return;

        this.bindEvents(literature);
    }

    private bindEvents(literature: LiteratureEntry): void {
        const { t, app } = this.context;

        // Remove previous click handler to prevent duplicate event accumulation
        if (this.clickHandler) {
            this.container.removeEventListener('click', this.clickHandler);
        }

        // Remove previous contextmenu handler to prevent duplicate event accumulation
        if (this.contextmenuHandler) {
            this.container.removeEventListener('contextmenu', this.contextmenuHandler);
        }

        this.clickHandler = (e: MouseEvent) => {
            const target = e.target as HTMLElement;

            if (target.closest('#literature-open-note-btn')) {
                // Menu of this entry's notes + "New Note"; anchored at the click.
                this.callbacks.onLiteratureAction?.('openNoteMenu', literature, menuAnchor(e, this.container));
                return;
            }

            if (target.closest('#literature-data-btn')) {
                this.callbacks.onLiteratureAction?.('openDataFolder', literature);
                return;
            }

            const pdfItem = target.closest('.literature-pdf-item[data-path]') as HTMLElement;
            if (pdfItem) {
                const path = pdfItem.dataset.path;
                const basePath = app.vault.adapter.getBasePath?.() || '';
                const fullPath = require('path').join(basePath, path!);
                require('electron').shell.openPath(fullPath).catch(() => {
                    new Notice(t('openPdfFailed'));
                });
            }
        };

        this.container.addEventListener('click', this.clickHandler);

        this.contextmenuHandler = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            const pdfItem = target.closest('.literature-pdf-item[data-path]') as HTMLElement;
            if (!pdfItem) return;

            e.preventDefault();
            const path = pdfItem.dataset.path!;
            (async () => {
                await this.showPdfContextMenu(e.clientX, e.clientY, path, literature);
            })();
        };

        this.container.addEventListener('contextmenu', this.contextmenuHandler);

        const pdfDropZone = this.container.querySelector('#literature-pdf-drop-zone') as HTMLElement;
        if (pdfDropZone) {
            pdfDropZone.addEventListener('dragover', (e: DragEvent) => {
                e.preventDefault();
                pdfDropZone.classList.add('dragover');
            });

            pdfDropZone.addEventListener('dragleave', (e: DragEvent) => {
                e.preventDefault();
                pdfDropZone.classList.remove('dragover');
            });

            pdfDropZone.addEventListener('drop', (e: DragEvent) => {
                e.preventDefault();
                pdfDropZone.classList.remove('dragover');
                const files = e.dataTransfer?.files;
                if (files && files.length > 0) {
                    this.showPdfAddModeDialog(Array.from(files), literature);
                }
            });

            pdfDropZone.addEventListener('click', () => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.pdf';
                input.multiple = true;
                input.addEventListener('change', (event) => {
                    const target = event.target as HTMLInputElement;
                    if (target.files && target.files.length > 0) {
                        this.showPdfAddModeDialog(Array.from(target.files), literature);
                    }
                });
                input.click();
            });
        }
    }

    private showPdfAddModeDialog(files: File[], literature: LiteratureEntry): void {
        const { t, app } = this.context;
        new PdfAddModeModal(
            app,
            t('pdfAddModePrompt'),
            (mode: 'copy' | 'move') => {
                this.handlePdfDrop(files, literature, mode);
            }
        ).open();
    }

    private async handlePdfDrop(files: File[], literature: LiteratureEntry, mode: 'copy' | 'move'): Promise<void> {
        const { t, app, storage } = this.context;
        // Files that reached disk in this call — registered with the PdfIndex
        // before the panel is re-rendered (also on partial failure).
        const addedNames: string[] = [];
        try {
            const papersPath = storage.getPapersPath();
            const fs = require('fs');
            const path = require('path');
            const { webUtils, shell } = require('electron');

            if (!(await app.vault.adapter.exists(papersPath))) {
                await app.vault.createFolder(papersPath);
            }

            const pdfFiles = await storage.getPdfFiles(literature.id, literature);
            let nextIndex = 1;
            if (pdfFiles.length > 0) {
                const indices = pdfFiles.map((pdf: any) => {
                    const match = pdf.name.match(/-s(\d+)\.pdf$/);
                    return match ? parseInt(match[1]) : 0;
                });
                nextIndex = Math.max(...indices) + 1;
            }

            let addedCount = 0;
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                if (!file.name.toLowerCase().endsWith('.pdf')) continue;

                const newFileName = `${literature.id}-s${nextIndex}.pdf`;
                const newFilePath = path.join(papersPath, newFileName);
                const basePath = app.vault.adapter.getBasePath?.() || '';
                const fullNewPath = path.join(basePath, newFilePath);

                const sourcePath = webUtils.getPathForFile(file) || (file as any).path || '';

                try {
                    if (sourcePath) {
                        await fs.promises.copyFile(sourcePath, fullNewPath);
                    } else {
                        await this.copyViaFileReader(file, fullNewPath);
                    }

                    if (mode === 'move' && sourcePath) {
                        try {
                            await shell.trashItem(sourcePath);
                        } catch (trashErr) {
                            console.error('Failed to move source file to trash:', trashErr);
                            new Notice(t('moveFailedKeepSource'));
                        }
                    }
                } catch (copyErr) {
                    console.error('Failed to copy PDF:', copyErr);
                    await this.copyViaFileReader(file, fullNewPath);

                    if (mode === 'move' && sourcePath) {
                        try {
                            await shell.trashItem(sourcePath);
                        } catch (trashErr) {
                            console.error('Failed to move source file to trash after fallback copy:', trashErr);
                            new Notice(t('moveFailedKeepSource'));
                        }
                    }
                }

                nextIndex++;
                addedCount++;
                addedNames.push(newFileName);
            }

            // Files were copied with raw `fs`, which never notifies the vault
            // adapter — so the PdfIndex has not seen them yet. Register them
            // now, otherwise refreshDetail re-renders the panel from the stale
            // index (the debounced idle vault refresh lands ~1s too late).
            await storage.registerAddedPdfFiles(addedNames);
            new Notice(t('pdfAdded').replace('{n}', String(addedCount)));
            this.callbacks.onLiteratureAction?.('refreshDetail', literature);
        } catch (e) {
            // A partial batch may already be on disk — register it so the
            // panel lists what actually got added.
            if (addedNames.length > 0) {
                try {
                    await storage.registerAddedPdfFiles(addedNames);
                    this.callbacks.onLiteratureAction?.('refreshDetail', literature);
                } catch (regErr) {
                    console.error('Failed to register added PDFs:', regErr);
                }
            }
            console.error('Failed to add PDF:', e);
            new Notice(t('addPdfFailed') + ': ' + (e as Error).message);
        }
    }

    private async copyViaFileReader(file: File, fullNewPath: string): Promise<void> {
        const fs = require('fs');
        return new Promise<void>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const arrayBuffer = e.target?.result as ArrayBuffer;
                const buffer = Buffer.from(arrayBuffer);
                fs.writeFile(fullNewPath, buffer, (err: any) => {
                    if (err) reject(err);
                    else resolve();
                });
            };
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Show right-click context menu for a PDF file item
     */
    private async showPdfContextMenu(x: number, y: number, path: string, literature: LiteratureEntry): Promise<void> {
        const { t, app, storage } = this.context;
        // Check OCR file existence efficiently (don't read the whole file)
        const ocrPath = storage.paths.ocrTextFile(literature.id);
        const hasOcrText = await app.vault.adapter.exists(ocrPath);
        const menu = new Menu();

        // Open OCR text if available
        if (hasOcrText) {
            menu.addItem((item) => {
                item.setTitle(t('openOcrText'))
                    .setIcon('book')
                    .onClick(() => this.handleOpenOcrText(literature));
            });
            menu.addSeparator();
        }

        // Extract with page range — covers both specific pages and all pages
        // (the page range dialog offers "Extract All Text" for the whole document)
        menu.addItem((item) => {
            item.setTitle(t('extractPages'))
                .setIcon('file-text')
                .onClick(() => this.showPageRangeDialog(path, literature));
        });

        // AI analysis items — only shown if OCR text has been extracted
        if (hasOcrText) {
            menu.addSeparator();

            menu.addItem((item) => {
                item.setTitle(t('aiAnalyzeIntroduction'))
                    .setIcon('book-open')
                    .onClick(() => this.handleAiAnalyzeSection(path, literature, 'introduction'));
            });

            menu.addItem((item) => {
                item.setTitle(t('aiAnalyzeResults'))
                    .setIcon('bar-chart')
                    .onClick(() => this.handleAiAnalyzeSection(path, literature, 'results'));
            });

            menu.addItem((item) => {
                item.setTitle(t('aiAnalyzeDiscussion'))
                    .setIcon('message-square')
                    .onClick(() => this.handleAiAnalyzeSection(path, literature, 'discussion'));
            });
        }

        menu.addSeparator();

        menu.addItem((item) => {
            item.setTitle(t('rename'))
                .setIcon('pencil')
                .onClick(() => this.handlePdfRename(path, literature));
        });

        menu.addItem((item) => {
            item.setTitle(t('delete'))
                .setIcon('trash-2')
                .setWarning(true)
                .onClick(() => this.handlePdfDelete(path, literature));
        });

        menu.showAtPosition({ x, y });
    }

    /**
     * Handle PDF rename: show rename modal and rename in vault
     */
    private handlePdfRename(path: string, literature: LiteratureEntry): void {
        const { t, app } = this.context;
        const fileName = path.split('/').pop() || '';
        new RenameModal(
            app,
            fileName,
            t('pdfRenamePrompt'),
            async (newName: string) => {
                if (newName === fileName) return;
                try {
                    const dir = path.substring(0, path.lastIndexOf('/') + 1);
                    const newPath = dir + newName;
                    const file = app.vault.getAbstractFileByPath(path);
                    if (file) {
                        await app.vault.rename(file, newPath);
                        new Notice(t('pdfRenamed'));
                        this.callbacks.onLiteratureAction?.('refreshDetail', literature);
                    }
                } catch (e) {
                    console.error('Failed to rename PDF:', e);
                    new Notice(t('pdfRenameFailed'));
                }
            }
        ).open();
    }

    /**
     * Handle PDF delete: confirm and remove from vault,
     * also delete the corresponding OCR text file if it exists.
     */
    private async handlePdfDelete(path: string, literature: LiteratureEntry): Promise<void> {
        const { t, app, storage } = this.context;
        const confirmDelete = await new Promise<boolean>((resolve) => {
            new ConfirmModal(
                app,
                t('pdfDeleteConfirm'),
                () => resolve(true),
                () => resolve(false)
            ).open();
        });
        if (!confirmDelete) return;

        try {
            const file = app.vault.getAbstractFileByPath(path);
            if (file) {
                const pdfFileName = path.split('/').pop() || '';
                await app.vault.delete(file);
                // Also remove the corresponding OCR text file
                await storage.deleteOcrTextFile(literature.id, pdfFileName);
                new Notice(t('pdfDeleted'));
                this.callbacks.onLiteratureAction?.('refreshDetail', literature);
            }
        } catch (e) {
            console.error('Failed to delete PDF:', e);
            new Notice(t('pdfDeleteFailed'));
        }
    }

    /**
     * Handle PDF OCR text extraction: calls Ollama OCR, saves to notes/{id}@ocr.md.
     *
     * When an OCR file already exists the user picks how the new extraction is
     * merged into it (append / overwrite / cancel) — see {@link OcrModeModal}.
     * The choice is asked *before* the (long) extraction starts, so cancelling
     * costs nothing and never touches the existing file.
     *
     * @param pageRange Optional page range to extract only specific pages.
     */
    private async handleExtractText(path: string, literature: LiteratureEntry, pageRange?: { first: number; last: number }): Promise<void> {
        const { t, app, storage, settings } = this.context;

        if (getOllamaRunning()) {
            new Notice(t('ollamaTaskRunning'));
            return;
        }

        const endpoint = settings.ollamaEndpoint?.trim();
        const model = settings.ocrModel?.trim();
        if (!endpoint) {
            new Notice(t('aiAnalysisNoEndpoint'));
            return;
        }
        if (!model) {
            new Notice(t('aiAnalysisNoModel'));
            return;
        }

        // Existing OCR text: let the user decide whether to append to it or replace it.
        const ocrPath = storage.paths.ocrTextFile(literature.id);
        if (await app.vault.adapter.exists(ocrPath)) {
            new OcrModeModal(
                app,
                t('ocrModePrompt'),
                pageRange
                    ? t('ocrModeHintRange').replace('{first}', String(pageRange.first)).replace('{last}', String(pageRange.last))
                    : t('ocrModeHintAll'),
                (mode: OcrSaveMode) => this.runOcrExtraction(path, literature, pageRange, mode),
                () => { /* cancel — nothing extracted, existing file untouched */ }
            ).open();
            return;
        }

        await this.runOcrExtraction(path, literature, pageRange, 'overwrite');
    }

    /**
     * Run the OCR extraction and write the result to notes/{id}@ocr.md.
     * A failed extraction returns null and nothing is written — in append mode
     * too, so the existing text is never truncated to an empty file.
     */
    private async runOcrExtraction(path: string, literature: LiteratureEntry, pageRange: { first: number; last: number } | undefined, mode: OcrSaveMode): Promise<void> {
        const { t, app, storage, settings } = this.context;

        const endpoint = settings.ollamaEndpoint?.trim();
        const model = settings.ocrModel?.trim();
        if (!endpoint || !model) return;

        if (pageRange) {
            new Notice(t('extractingPageRange').replace('{first}', String(pageRange.first)).replace('{last}', String(pageRange.last)));
        } else {
            new Notice(t('extractingText'));
        }

        let text = await ocrExtractText(app, endpoint, model, path, pageRange);
        if (text === null) {
            new Notice(t('extractTextError'));
            return;
        } else {
	    text = convertLatexForObsidian(text);
	}

        const pdfFileName = path.split('/').pop() || '';
        // The page range only exists here, so the append marker is built here.
        const separator = pageRange
            ? `<!-- OCR pages ${pageRange.first}-${pageRange.last} -->`
            : '<!-- OCR all pages -->';
        await storage.saveOcrTextFile(literature.id, pdfFileName, text, {
            mode,
            separator: mode === 'append' ? separator : undefined
        });
        new Notice(t('textExtracted'));
        this.callbacks.onLiteratureAction?.('refreshDetail', literature);
    }

    /**
     * Open the OCR text file for a literature entry in a new tab.
     */
    private async handleOpenOcrText(literature: LiteratureEntry): Promise<void> {
        const { app, storage, t } = this.context;
        try {
            const ocrPath = storage.paths.ocrTextFile(literature.id);
            const file = app.vault.getAbstractFileByPath(ocrPath);
            if (file) {
                const leaf = app.workspace.getLeaf('tab');
                await leaf.openFile(file);
            } else {
                new Notice(t('openOcrTextFailed'));
            }
        } catch (e) {
            console.error('Failed to open OCR text:', e);
            new Notice(t('openOcrTextFailed'));
        }
    }

    /**
     * Show a dialog to let the user specify a page range for OCR extraction.
     * null result means "extract all pages".
     */
    private showPageRangeDialog(path: string, literature: LiteratureEntry): void {
        const { t, app } = this.context;
        new PageRangeModal(
            app,
            t('pageRangePrompt'),
            (pageRange) => {
                if (pageRange === null) {
                    // Extract all pages
                    this.handleExtractText(path, literature);
                } else {
                    this.handleExtractText(path, literature, pageRange);
                }
            },
            () => { /* cancel — do nothing */ }
        ).open();
    }

    /**
     * Handle AI analysis of an OCR text section: dispatch to the action handler.
     */
    private handleAiAnalyzeSection(path: string, literature: LiteratureEntry, sectionId: string): void {
        const pdfFileName = path.split('/').pop() || '';
        this.callbacks.onLiteratureAction?.('aiAnalyzeSection', literature, { sectionId, pdfFileName });
    }

}

/**
 * Modal for choosing copy or move mode when adding PDF files.
 */
class PdfAddModeModal extends Modal {
    private titleText: string;
    private onSubmit: (mode: 'copy' | 'move') => void;

    constructor(app: any, titleText: string, onSubmit: (mode: 'copy' | 'move') => void) {
        super(app);
        this.titleText = titleText;
        this.onSubmit = onSubmit;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: this.titleText });

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'copyFile'))
            .setCta()
            .onClick(() => {
                this.close();
                this.onSubmit('copy');
            });

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'moveFile'))
            .onClick(() => {
                this.close();
                this.onSubmit('move');
            });
    }
}

/**
 * Simple modal for renaming a file — prompts user for a new name.
 */
class RenameModal extends Modal {
    private currentName: string;
    private titleText: string;
    private onSubmit: (name: string) => void;

    constructor(app: any, currentName: string, titleText: string, onSubmit: (name: string) => void) {
        super(app);
        this.currentName = currentName;
        this.titleText = titleText;
        this.onSubmit = onSubmit;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: this.titleText });

        const nameInput = new TextComponent(contentEl)
            .setPlaceholder(this.currentName)
            .setValue(this.currentName);
        nameInput.inputEl.addClass('literature-modal-input');
        nameInput.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.handleSubmit(nameInput);
            }
        });

        // Focus and select all text in the input
        nameInput.inputEl.focus();
        nameInput.inputEl.select();

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'cancel'))
            .onClick(() => this.close());

        const submitBtn = new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'rename'))
            .setCta()
            .onClick(() => this.handleSubmit(nameInput));
    }

    private handleSubmit(nameInput: TextComponent) {
        const name = nameInput.getValue().trim();
        if (!name) return;
        this.close();
        this.onSubmit(name);
    }
}

/**
 * Modal asking how a new OCR extraction should be merged into an existing
 * `notes/{id}@ocr.md`: append below the current text, overwrite the whole file,
 * or cancel. "Append" carries the CTA — overwriting is the destructive choice
 * and must not be what Enter picks by default.
 */
class OcrModeModal extends Modal {
    private promptText: string;
    private hintText: string;
    private onSubmit: (mode: OcrSaveMode) => void;
    private onCancel: () => void;

    constructor(app: any, promptText: string, hintText: string, onSubmit: (mode: OcrSaveMode) => void, onCancel: () => void) {
        super(app);
        this.promptText = promptText;
        this.hintText = hintText;
        this.onSubmit = onSubmit;
        this.onCancel = onCancel;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: this.promptText });

        const hint = contentEl.createEl('p', { cls: 'literature-pubmed-tip' });
        hint.textContent = this.hintText;

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'cancel'))
            .onClick(() => {
                this.close();
                this.onCancel();
            });

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'ocrModeOverwrite'))
            .onClick(() => {
                this.close();
                this.onSubmit('overwrite');
            });

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'ocrModeAppend'))
            .setCta()
            .onClick(() => {
                this.close();
                this.onSubmit('append');
            });
    }
}

/**
 * Modal for specifying a PDF page range for OCR extraction.
 * User enters "1-10" or leaves empty to extract all pages.
 * onSubmit receives null for "all pages", {first, last} for a specific range.
 */
class PageRangeModal extends Modal {
    private promptText: string;
    private onSubmit: (range: { first: number; last: number } | null) => void;
    private onCancel: () => void;

    constructor(app: any, promptText: string, onSubmit: (range: { first: number; last: number } | null) => void, onCancel: () => void) {
        super(app);
        this.promptText = promptText;
        this.onSubmit = onSubmit;
        this.onCancel = onCancel;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: this.promptText });

        const rangeInput = new TextComponent(contentEl)
            .setPlaceholder(translate(this.app, 'pageRangePlaceholder'));
        rangeInput.inputEl.addClass('literature-modal-input');
        rangeInput.inputEl.focus();

        const hint = contentEl.createEl('p', { cls: 'literature-pubmed-tip' });
        hint.textContent = translate(this.app, 'pageRangeHint');

        rangeInput.inputEl.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.handleSubmit(rangeInput);
            }
        });

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'cancel'))
            .onClick(() => {
                this.close();
                this.onCancel();
            });

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'extractAllText'))
            .onClick(() => {
                this.close();
                this.onSubmit(null);
            });

        new ButtonComponent(buttonContainer)
            .setButtonText(translate(this.app, 'confirm'))
            .setCta()
            .onClick(() => this.handleSubmit(rangeInput));
    }

    private handleSubmit(rangeInput: TextComponent): void {
        const raw = rangeInput.getValue().trim();
        if (!raw) {
            // Empty = all pages
            this.close();
            this.onSubmit(null);
            return;
        }

        const match = raw.match(/^(\d+)\s*[-–]\s*(\d+)$/);
        if (match) {
            const first = parseInt(match[1], 10);
            const last = parseInt(match[2], 10);
            if (first > 0 && last >= first) {
                this.close();
                this.onSubmit({ first, last });
                return;
            }
        }

        // Try single number: extract only that page
        const singleMatch = raw.match(/^(\d+)$/);
        if (singleMatch) {
            const page = parseInt(singleMatch[1], 10);
            if (page > 0) {
                this.close();
                this.onSubmit({ first: page, last: page });
                return;
            }
        }

        new Notice(translate(this.app, 'pageRangeInvalid'));
    }
}
