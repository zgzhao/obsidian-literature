import { Menu, MenuItem, Notice, TFile } from 'obsidian';
import { LiteratureEntry, LiteratureGroup, LiteratureSettings, PdfFile, NEW_MODIFIED_GROUP_ID } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { LiteraturePaths } from '../storage/LiteraturePaths';
import { ConfirmModal } from '../modal/ConfirmModal';
import { ollamaGenerate, getOllamaRunning, setOllamaRunning, updateOllamaProgress, resetOllamaProgress } from './ollama';
import { getPromptById } from './ollamaPrompts';
import { convertLatexForObsidian } from './latexFormatter';
import { generateLiteratureCanvas } from './canvasGraph';
import { exportPdfFiles } from './pdfExport';
import { exportLiteratureToVault, VaultExportItem } from './vaultExport';
import { isSameVaultPath, listVaultsFromCandidates } from './vaultList';
import { VaultChoice, VaultPickerModal } from '../modal/VaultPickerModal';

/** Viewport position a menu is anchored to. */
export interface MenuAnchor {
    x: number;
    y: number;
}

/**
 * Anchor for a menu opened from a click handler or a menu item.
 *
 * Mouse events carry cursor coordinates, so the menu lands under the pointer.
 * Keyboard activation (Enter on a menu item) delivers a KeyboardEvent without
 * coordinates — then the trigger element's top-left corner is used, which is
 * what keeps the menu from flying to the top-left corner of the screen.
 */
export function menuAnchor(evt: MouseEvent | KeyboardEvent | null | undefined, fallbackEl?: HTMLElement | null): MenuAnchor {
    if (evt && 'clientX' in evt) {
        return { x: (evt as MouseEvent).clientX, y: (evt as MouseEvent).clientY };
    }
    const rect = fallbackEl?.getBoundingClientRect?.();
    return { x: rect ? rect.left : 0, y: rect ? rect.top : 0 };
}

/**
 * `MenuItem.setSubmenu()` as it exists in the running app.
 *
 * Obsidian's own menus are built with it (the editor's "Formatting ▸ …" submenu,
 * the table row/column menus) and it takes no callback — it returns the still
 * empty submenu `Menu` for the caller to fill in, adds the `has-submenu` class
 * and the trailing chevron. It is however missing from the published
 * `obsidian.d.ts`, so it can only be reached through a structural cast; callers
 * must therefore feature-detect it at runtime instead of trusting the type.
 */
interface MenuItemWithSubmenu extends MenuItem {
    setSubmenu(): Menu;
}

// ── Section extraction for OCR text analysis ────────────────────────────

/**
 * Header definitions for major sections in academic papers.
 * Each entry provides regex patterns to locate the section header in OCR text.
 * Patterns handle both plain (INTRODUCTION) and bold-marked (**DISCUSSION**) headers.
 */
const SECTION_HEADERS: { label: string; patterns: RegExp[] }[] = [
    { label: 'INTRODUCTION', patterns: [/^INTRODUCTION\b/im] },
    { label: 'METHODS', patterns: [/^\*\*METHODS\*\*/m, /^METHODS\b/im] },
    { label: 'RESULTS', patterns: [/^RESULTS\b/im] },
    { label: 'DISCUSSION', patterns: [/^\*\*DISCUSSION\*\*/m, /^DISCUSSION\b/im] },
    { label: 'CONCLUSION', patterns: [/^CONCLUSION\b/im, /^Conclusion\b/im] },
    { label: 'REFERENCES', patterns: [/^REFERENCES\b/im] },
];

/**
 * Section boundary configuration.
 * For each sectionId:
 *   - startLabel: the header marking the *beginning* of the section (omitted → start of text)
 *   - endLabels: headers that mark the *end* of the section (first one found wins; omitted → end of text)
 */
const SECTION_BOUNDARIES: Record<string, { startLabel?: string; endLabels: string[] }> = {
    introduction: { endLabels: ['RESULTS', 'METHODS'] },
    results: { startLabel: 'RESULTS', endLabels: ['DISCUSSION'] },
    discussion: { startLabel: 'DISCUSSION', endLabels: ['METHODS', 'CONCLUSION', 'REFERENCES'] },
};

/**
 * Scan OCR text for all known section headers and return their character positions.
 * Returns a map: header label → position (-1 if not found).
 */
function findHeaderPositions(text: string): Record<string, number> {
    const positions: Record<string, number> = {};
    for (const { label, patterns } of SECTION_HEADERS) {
        let foundPos = -1;
        for (const pattern of patterns) {
            const match = pattern.exec(text);
            if (match) {
                foundPos = match.index;
                break;
            }
        }
        positions[label] = foundPos;
    }
    return positions;
}

/**
 * Extract a specific section from OCR-extracted full text of an academic paper.
 *
 * Uses heuristic header detection to find section boundaries for the requested
 * section type (introduction / results / discussion). If section markers cannot
 * be found, falls back to returning the first portion (introduction) or the
 * relevant portion starting from what was found.
 *
 * @param text   The full OCR-extracted text of the paper
 * @param sectionId  Which section to extract ("introduction", "results", "discussion")
 * @returns The extracted section text (never empty; falls back to first 10K chars)
 */
function extractSectionFromOcr(text: string, sectionId: string): string {
    const boundaries = SECTION_BOUNDARIES[sectionId];
    if (!boundaries) return text;

    const headerPositions = findHeaderPositions(text);

    // Determine start position
    const startPos = boundaries.startLabel
        ? (headerPositions[boundaries.startLabel] ?? -1)
        : 0;

    // If start marker is required but not found, fall back to beginning of text
    const effectiveStart = startPos >= 0 ? startPos : 0;

    // Determine end position: first end marker that appears after start
    let endPos = text.length;
    for (const label of boundaries.endLabels) {
        const pos = headerPositions[label];
        if (pos !== undefined && pos >= 0 && pos > effectiveStart && pos < endPos) {
            endPos = pos;
        }
    }

    const sectionText = text.substring(effectiveStart, endPos).trim();
    return sectionText || text.substring(0, 10000).trim();
}

// ── End section extraction ──────────────────────────────────────────────

export interface LiteratureActionContext {
    app: any;
    storage: LiteratureStorage;
    settings: LiteratureSettings;
    t: (key: string) => string;
}

export class LiteratureActions {
    private context: LiteratureActionContext;

    constructor(context: LiteratureActionContext) {
        this.context = context;
    }

    /**
     * Open a reading note of an entry in a new tab.
     *
     * With `notePath` (a note menu entry) that exact note opens. Without it the
     * highest-numbered note opens; when the entry has none yet, a new #1 is
     * created after confirmation.
     */
    async openNote(lit: LiteratureEntry, notePath?: string): Promise<void> {
        const { app, storage, t } = this.context;
        try {
            let file: TFile | null = null;

            if (notePath) {
                const path = await this._migrateLegacyNotePath(lit.id, notePath.replace(/^\/+/, ''));
                file = this._fileByPath(path);
                if (!file) {
                    new Notice(t('openNoteFailed'));
                    return;
                }
            } else {
                const notes = await storage.resolveNoteFiles(lit.id);
                if (notes.length > 0) file = this._fileByPath(notes[notes.length - 1]);
                if (!file) {
                    const shouldCreate = await new Promise<boolean>((resolve) => {
                        new ConfirmModal(
                            app,
                            t('noteNotFound'),
                            () => resolve(true),
                            () => resolve(false)
                        ).open();
                    });
                    if (!shouldCreate) return;
                    file = await storage.createNote(lit.id, storage.getDefaultTemplate());
                }
            }

            if (file) {
                const leaf = app.workspace.getLeaf('tab');
                await leaf.openFile(file);
            } else {
                new Notice(t('openNoteFailed'));
            }
        } catch (e) {
            console.error('Failed to open note:', e);
            new Notice(t('openNoteError') + ': ' + (e as Error).message);
        }
    }

    /**
     * Build the reading-note menu for an entry as a standalone popup: one item
     * per existing note, then "New Note".
     *
     * Used by the misc panel's note button — its trigger is a button, so there
     * is no parent menu to hang a submenu on. Building it also performs the
     * lazy legacy-note migration: the click that opened it is already the user
     * reaching for this entry's notes.
     */
    async buildNoteMenu(lit: LiteratureEntry): Promise<Menu> {
        const { storage } = this.context;
        const notePaths = await storage.resolveNoteFiles(lit.id);
        const menu = new Menu();
        this.fillNoteMenu(menu, lit, notePaths);
        return menu;
    }

    /**
     * Turn an existing menu item into a real submenu listing the entry's notes
     * (the details panel's context menu).
     *
     * Obsidian expands such a submenu on hover as well as on click/Enter and
     * draws the trailing chevron itself — native menu behaviour, nothing to
     * wire up here. The list is read synchronously from the vault index, so
     * merely opening the context menu never writes to the vault: an unmigrated
     * legacy note stays listed under its real file name until it is picked.
     */
    attachNoteSubmenu(item: MenuItem, lit: LiteratureEntry, fallbackEl?: HTMLElement | null): void {
        if (typeof (item as Partial<MenuItemWithSubmenu>).setSubmenu !== 'function') {
            // Obsidian build without the (undocumented) submenu API: keep the
            // previous behaviour — the item opens the same menu as a popup.
            item.onClick((evt) => {
                void this.openNoteMenu(lit, menuAnchor(evt, fallbackEl));
            });
            return;
        }
        const submenu = (item as MenuItemWithSubmenu).setSubmenu();
        this.fillNoteMenu(submenu, lit, this.context.storage.getNoteFiles(lit.id));
    }

    /**
     * Fill `menu` with one item per note of the entry, then "New Note".
     *
     * Deliberately synchronous: Obsidian shows a submenu as soon as it is
     * attached, so it has to be complete while the parent menu is being built —
     * no `await` may sit between `setSubmenu()` and this call. Shared by the
     * standalone menu and the submenu so both always offer the same choices.
     */
    private fillNoteMenu(menu: Menu, lit: LiteratureEntry, notePaths: string[]): void {
        const { t } = this.context;

        for (const path of notePaths) {
            const name = path.split('/').pop() || path;
            const number = LiteraturePaths.noteNumber(name) ?? 0;
            menu.addItem((item) => item
                // Number 0 is the legacy unnumbered file, which can only still
                // be here when #1 was taken by someone else: show its real name
                // rather than pretending it is a numbered note.
                .setTitle(number > 0 ? t('noteLabel').replace('{n}', String(number)) : name)
                .setIcon('file-text')
                .onClick(() => { void this.openNote(lit, path); }));
        }

        if (notePaths.length === 0) {
            // Keep the menu shape predictable for an entry without notes
            // instead of silently creating one on click.
            menu.addItem((item) => item
                .setTitle(t('noNotes'))
                .setIcon('file-text')
                .setDisabled(true));
        }

        menu.addSeparator();
        menu.addItem((item) => item
            .setTitle(t('newNote'))
            .setIcon('plus')
            .onClick(() => { void this.createNoteAndOpen(lit); }));
    }

    /**
     * Rename a still-unnumbered legacy note to the numbered scheme before it is
     * opened, and return the path that now holds it.
     *
     * The note menu is built without touching the vault, so a legacy file is
     * still listed under its old name; picking it is the moment it gets
     * migrated. When `#1` is already taken the migration is skipped by design
     * and the old path is kept — that is the very file the user picked.
     */
    private async _migrateLegacyNotePath(id: string, path: string): Promise<string> {
        const { storage } = this.context;
        const name = path.split('/').pop() || path;
        if (LiteraturePaths.noteNumber(name) !== 0) return path;
        await storage.migrateLegacyNote(id);
        if (this._fileByPath(path)) return path;
        return storage.paths.noteFile(id, 1);
    }

    /**
     * Show the reading-note menu as a popup at `anchor` (the misc panel's note
     * button, and the details panel's context-menu item on Obsidian builds
     * without the submenu API).
     */
    async openNoteMenu(lit: LiteratureEntry, anchor?: MenuAnchor): Promise<void> {
        const menu = await this.buildNoteMenu(lit);
        menu.showAtPosition(anchor ?? { x: 0, y: 0 });
    }

    /** Create the next reading note and open it — the menu's "New Note". */
    async createNoteAndOpen(lit: LiteratureEntry): Promise<void> {
        const { app, storage, t } = this.context;
        try {
            const file = await storage.createNote(lit.id);
            if (!file) {
                new Notice(t('createNoteFailed'));
                return;
            }
            new Notice(t('noteCreated'));
            const leaf = app.workspace.getLeaf('tab');
            await leaf.openFile(file);
        } catch (e) {
            console.error('Failed to create note:', e);
            new Notice(t('createNoteFailed') + ': ' + (e as Error).message);
        }
    }

    /** Resolve a vault-relative path to a file (vault index first, then a scan). */
    private _fileByPath(path: string): TFile | null {
        const { app } = this.context;
        const byPath = app.vault.getFileByPath?.(path);
        if (byPath) return byPath;
        return app.vault.getFiles().find((f: any) => f.path === path) ?? null;
    }

    async openDataFolder(lit: LiteratureEntry): Promise<void> {
        const { app, storage, t } = this.context;
        try {
            const dataPath = storage.getDataFolderPath(lit.id);

            if (await app.vault.adapter.exists(dataPath)) {
                const basePath = app.vault.adapter.getBasePath?.() || '';
                const fullPath = require('path').join(basePath, dataPath);
                const result = await require('electron').shell.openPath(fullPath);
                if (result) {
                    new Notice(t('openDataFailed') + ': ' + result);
                }
            } else {
                const shouldCreate = await new Promise<boolean>((resolve) => {
                    new ConfirmModal(
                        app,
                        t('dataFolderNotExist') + ', ' + t('createFolderConfirm'),
                        () => resolve(true),
                        () => resolve(false)
                    ).open();
                });
                if (shouldCreate) {
                    await app.vault.createFolder(dataPath);
                    const basePath = app.vault.adapter.getBasePath?.() || '';
                    const fullPath = require('path').join(basePath, dataPath);
                    const result = await require('electron').shell.openPath(fullPath);
                    if (result) {
                        new Notice(t('openDataFailed') + ': ' + result);
                    }
                }
            }
        } catch (e) {
            console.error('Failed to open data folder:', e);
            new Notice(t('openDataError') + ': ' + (e as Error).message);
        }
    }

    async editLiterature(lit: LiteratureEntry): Promise<void> {
        const { app, storage, t } = this.context;
        try {
            const entryPath = storage.paths.entryFile(lit.year, lit.id);
            const file = app.vault.getAbstractFileByPath(entryPath);
            if (file) {
                await app.workspace.getLeaf('tab').openFile(file);
            } else {
                new Notice(t('litFileNotFound'));
            }
        } catch (e) {
            console.error('Failed to open entry file:', e);
            new Notice(t('openLitFailed'));
        }
    }

    async deleteCurrentLiterature(lit: LiteratureEntry): Promise<boolean> {
        const { app, storage, t } = this.context;
        return new Promise((resolve) => {
            new ConfirmModal(app, t('deleteConfirm'), async () => {
                const deleted = await storage.deleteLiterature(lit.id);
                if (deleted) {
                    new Notice(t('litDeleted'));
                    resolve(true);
                } else {
                    new Notice(t('deleteHasAttachment'));
                    resolve(false);
                }
            }, () => {
                resolve(false);
            }).open();
        });
    }

    /**
     * Delete the entries a keyboard gesture targets (Del key).
     *
     * One entry is removed without asking — the gesture is already
     * unambiguous — while a multi-entry delete goes through batchDelete's
     * confirmation, since part of the selection may be scrolled out of sight.
     */
    async deleteSelection(ids: Set<string>): Promise<boolean> {
        const { storage, t } = this.context;
        if (ids.size === 0) return false;

        if (ids.size > 1) {
            return this.batchDelete(ids);
        }

        const [id] = ids;
        const deleted = await storage.deleteLiterature(id);
        new Notice(deleted ? t('litDeleted') : t('deleteHasAttachment'));
        return deleted;
    }

    async batchDelete(ids: Set<string>): Promise<boolean> {
        const { app, storage, t } = this.context;
        const count = ids.size;
        return new Promise((resolve) => {
            new ConfirmModal(app, t('batchDeleteConfirm').replace('{n}', String(count)), async () => {
                let deletedCount = 0;
                // Batch scope: the PDF index rebuilds once after the whole
                // batch, not once per deleted entry.
                await storage.withPdfRebuildBatch(async () => {
                    for (const id of ids) {
                        const deleted = await storage.deleteLiterature(id);
                        if (deleted) deletedCount++;
                    }
                });
                new Notice(t('batchDeleteSuccess').replace('{n}', String(deletedCount)));
                resolve(deletedCount > 0);
            }, () => {
                resolve(false);
            }).open();
        });
    }

    async batchGenerateGraph(ids: Set<string>): Promise<void> {
        const { app, storage, t } = this.context;
        try {
            const result = await generateLiteratureCanvas(app, storage, ids);
            if (result.ok) {
                new Notice(t('graphGenerated').replace('{n}', String(result.count)));
                if (result.crossrefFailed) {
                    new Notice(t('graphCrossrefFailed'));
                }
            } else {
                throw new Error(t('graphNoEntries'));
            }
        } catch (e) {
            console.error('Failed to generate literature graph:', e);
            new Notice(t('graphWriteFailed') + ': ' + (e as Error).message);
        }
    }

    /**
     * Copy every PDF attached to the selected entries into a user-chosen
     * directory. Files keep their `{id}-s{n}.pdf` names, so the batch cannot
     * collide with itself; an existing name in the target directory is
     * overwritten (copyFile's default).
     *
     * PDFs are resolved through the PdfIndex (`getPdfFiles`), which covers the
     * whole library — the lazily loaded entry objects only exist for the most
     * recent window, so looking entries up by id would miss older selections.
     */
    async batchExportPdfs(ids: Set<string>): Promise<void> {
        const { app, storage, t } = this.context;
        if (ids.size === 0) return;

        try {
            const files: PdfFile[] = [];
            for (const id of ids) {
                files.push(...await storage.getPdfFiles(id));
            }
            // Nothing to export: don't ask for a folder the user can't use.
            if (files.length === 0) {
                new Notice(t('exportNoPdf'));
                return;
            }

            const basePath: string = app.vault.adapter.getBasePath?.() || '';
            if (!basePath) {
                new Notice(t('exportDesktopOnly'));
                return;
            }

            const dialog = require('electron').remote?.dialog;
            if (!dialog?.showOpenDialog) {
                new Notice(t('exportDesktopOnly'));
                return;
            }

            const picked = await dialog.showOpenDialog({
                title: t('exportChooseFolder'),
                properties: ['openDirectory', 'createDirectory'],
            });
            if (picked.canceled || !picked.filePaths?.length) return; // Silent: user cancelled.

            const path = require('path');
            const result = await exportPdfFiles(
                files,
                path.join(basePath, storage.getPapersPath()),
                picked.filePaths[0],
                require('fs').promises,
                path.join,
            );

            if (result.copied > 0) {
                new Notice(t('exportPdfsSuccess')
                    .replace('{n}', String(result.copied))
                    .replace('{path}', picked.filePaths[0]));
            }
            if (result.failed > 0) {
                new Notice(t('exportPdfsPartial').replace('{failed}', String(result.failed)));
            }
        } catch (e) {
            console.error('Failed to export PDF attachments:', e);
            new Notice(t('exportFailed') + ': ' + (e as Error).message);
        }
    }

    /**
     * Copy the selected entries (entry markdown + data folder + PDFs) into
     * another vault or directory, mirroring the `literatures/` layout.
     *
     * Files already present at the destination are skipped, never overwritten.
     * The target is picked from the vaults Obsidian has registered (read from
     * `obsidian.json`) or any directory: plugins cannot open Obsidian's own
     * vault switcher, so this reproduces its useful part.
     */
    async exportToVault(ids: Set<string>): Promise<void> {
        const { app, storage, t } = this.context;
        if (ids.size === 0) return;

        const basePath: string = app.vault.adapter.getBasePath?.() || '';
        if (!basePath) {
            new Notice(t('exportVaultDesktopOnly'));
            return;
        }

        const dialog = require('electron').remote?.dialog;
        if (!dialog?.showOpenDialog) {
            new Notice(t('exportVaultDesktopOnly'));
            return;
        }

        try {
            // Snapshot the bundle descriptors before any await that can let the
            // selection change — same convention as batchExportPdfs.
            const items: VaultExportItem[] = [];
            for (const id of ids) {
                const meta = storage.getEntryMetaById(id);
                const pdfs: PdfFile[] = await storage.getPdfFiles(id);
                items.push({
                    id,
                    year: meta?.year ?? null,
                    pdfNames: pdfs.map(f => f.name).filter(Boolean),
                });
            }

            const pathMod = require('path');
            const fsMod = require('fs');
            const registered = listVaultsFromCandidates(
                this.vaultListCandidates(pathMod),
                {
                    existsSync: (p: string) => fsMod.existsSync(p),
                    readFileSync: (p: string) => fsMod.readFileSync(p, 'utf8'),
                },
            );

            const choices: VaultChoice[] = registered.map(vault => ({
                name: vault.name,
                path: vault.path,
                current: this.isSameVault(vault.path, basePath),
            }));
            choices.push({ name: t('exportVaultBrowse'), path: '', browse: true });

            const target = await this.pickExportTarget(choices, registered.length === 0, dialog);
            if (!target) return; // Cancelled — silent, like the folder export.

            if (this.isSameVault(target, basePath)) {
                new Notice(t('exportVaultSame'));
                return;
            }

            const result = await exportLiteratureToVault(
                items,
                basePath,
                target,
                fsMod.promises,
                pathMod,
            );

            const copied = result.entries + result.data + result.pdfs;
            if (copied > 0) {
                new Notice(t('exportVaultSuccess')
                    .replace('{n}', String(result.entries))
                    .replace('{d}', String(result.data))
                    .replace('{p}', String(result.pdfs))
                    .replace('{path}', target));
            } else if (result.skipped > 0) {
                new Notice(t('exportVaultAllSkipped').replace('{count}', String(result.skipped)));
            } else {
                new Notice(t('exportVaultNoFiles'));
            }
            if (copied > 0 && result.skipped > 0) {
                new Notice(t('exportVaultSkipped').replace('{count}', String(result.skipped)));
            }
            if (result.failed > 0) {
                new Notice(t('exportVaultFailedFiles').replace('{count}', String(result.failed)));
            }
        } catch (e) {
            console.error('Failed to export literature to another vault:', e);
            new Notice(t('exportFailed') + ': ' + (e as Error).message);
        }
    }

    /**
     * Same directory check that also resolves symlinks: the test vault is a
     * symlink into the real vault, so `obsidian.json` (real path) and the
     * running vault's base path (symlink path) must still compare equal.
     */
    private isSameVault(a: string, b: string): boolean {
        if (isSameVaultPath(a, b)) return true;
        try {
            const fsMod = require('fs');
            return isSameVaultPath(fsMod.realpathSync(a), fsMod.realpathSync(b));
        } catch {
            return false;
        }
    }

    /**
     * Resolve the export destination: picker over registered vaults, or the
     * system directory dialog when nothing is registered / "browse" is chosen.
     */
    private async pickExportTarget(
        choices: VaultChoice[],
        noRegisteredVaults: boolean,
        dialog: any,
    ): Promise<string | null> {
        const { app, t } = this.context;
        if (noRegisteredVaults) {
            return this.chooseExportDirectory(dialog, t('exportVaultPickTitle'));
        }

        const choice = await new Promise<VaultChoice | null>(resolve => {
            new VaultPickerModal(app, choices, resolve).open();
        });
        if (!choice) return null;
        if (choice.browse) {
            return this.chooseExportDirectory(dialog, t('exportVaultPickTitle'));
        }
        return choice.path;
    }

    private async chooseExportDirectory(dialog: any, title: string): Promise<string | null> {
        const picked = await dialog.showOpenDialog({
            title,
            properties: ['openDirectory', 'createDirectory'],
        });
        if (picked?.canceled || !picked?.filePaths?.length) return null;
        return picked.filePaths[0];
    }

    /** Candidate locations of Obsidian's own vault registry (`obsidian.json`). */
    private vaultListCandidates(pathMod: any): string[] {
        const candidates: string[] = [];
        try {
            const userData = require('electron').remote?.app?.getPath?.('userData');
            if (typeof userData === 'string' && userData) {
                candidates.push(pathMod.join(userData, 'obsidian.json'));
            }
        } catch {
            // Mobile / no remote: fall back to the well-known locations below.
        }
        const home = process.env.HOME || process.env.USERPROFILE || '';
        if (home) {
            candidates.push(pathMod.join(home, '.config', 'obsidian', 'obsidian.json'));
            candidates.push(pathMod.join(home, 'Library', 'Application Support', 'obsidian', 'obsidian.json'));
        }
        if (process.env.APPDATA) {
            candidates.push(pathMod.join(process.env.APPDATA, 'obsidian', 'obsidian.json'));
        }
        return candidates;
    }

    generateCitation(lit: LiteratureEntry): string {
        const authors = (lit.authors || []).join('; ');
        const year = lit.year || '';
        const title = lit.title || '';
        const journal = lit.journal || '';
        const volume = lit.volume || '';
        const issue = lit.issue || '';
        const pages = lit.pages || '';
        const doi = lit.doi || '';

        let citation = '';
        if (authors && year && title) {
            citation = `${authors} (${year}). ${title.replace(/\.+$/, '')}.`;
            if (journal) {
                citation += ` *${journal}*,`;
                if (volume) {
                    citation += ` ${volume}`;
                    if (issue) {
                        citation += `(${issue})`;
                    }
                    if (pages) {
                        citation += `, ${pages}`;
                    }
                }
            }
            if (doi) {
                citation += ` https://doi.org/${doi}`;
            }
        }
        return citation;
    }

    async aiAnalyzeLiterature(lit: LiteratureEntry): Promise<void> {
        const { app, storage, settings, t } = this.context;

        if (getOllamaRunning()) {
            new Notice(t('ollamaTaskRunning'));
            return;
        }

        const endpoint = settings.ollamaEndpoint?.trim();
        const model = settings.ollamaModel?.trim();

        if (!endpoint) {
            new Notice(t('aiAnalysisNoEndpoint'));
            return;
        }
        if (!model) {
            new Notice(t('aiAnalysisNoModel'));
            return;
        }

        const promptDef = await getPromptById(app, 'abstract');
        const authors = (lit.authors || []).join(', ');
        let prompt = promptDef?.content.replace(/{{title}}/g, lit.title || '') ?? '';
        prompt = prompt.replace(/{{authors}}/g, authors);
        prompt = prompt.replace(/{{journal}}/g, lit.journal || '');
        prompt = prompt.replace(/{{year}}/g, lit.year?.toString() || '');
        prompt = prompt.replace(/{{abstract}}/g, lit.abstract || '');

        new Notice(t('aiAnalyzing'));

        updateOllamaProgress({ running: true, current: 0, total: 1, label: 'AI Analysis' });

        try {
            const result = await ollamaGenerate(endpoint, model, prompt);
            updateOllamaProgress({ current: 1 });

            // Append to the entry's active note: the highest-numbered note, or
            // a freshly created #1 when the entry has none yet.
            const noteFile = await storage.getOrCreateActiveNote(lit.id);
            if (!noteFile) throw new Error(t('createNoteFailed'));

            const currentTime = new Date().toLocaleString().replace(/\//g, '-');
            const formattedResult = convertLatexForObsidian(result);
            const existingContent = await app.vault.adapter.read(noteFile.path);
            const analysisSection = `\n\n## AI Analysis (${model}, ${currentTime})\n\n${formattedResult}\n`;
            await app.vault.adapter.write(noteFile.path, existingContent + analysisSection);

            // Open the note
            const leaf = app.workspace.getLeaf('tab');
            await leaf.openFile(noteFile);

            new Notice(t('aiAnalysisNoteSaved'));
            resetOllamaProgress();
        } catch (e) {
            console.error('[AI Analysis] Failed:', e);
            resetOllamaProgress();
            new Notice(t('aiAnalysisError') + ': ' + (e as Error).message);
        }
    }

    /**
     * Analyze a specific section of a PDF's extracted OCR text using AI,
     * then append the result to the literature's reading note.
     *
     * @param lit The literature entry
     * @param sectionId The prompt ID (e.g. "introduction", "results", "discussion")
     * @param pdfFileName The original PDF filename (used to locate the OCR text file)
     */
    async aiAnalyzeSection(lit: LiteratureEntry, sectionId: string, pdfFileName: string): Promise<void> {
        const { app, storage, settings, t } = this.context;

        if (getOllamaRunning()) {
            new Notice(t('ollamaTaskRunning'));
            return;
        }

        const endpoint = settings.ollamaEndpoint?.trim();
        const model = settings.ollamaModel?.trim();

        if (!endpoint) {
            new Notice(t('aiAnalysisNoEndpoint'));
            return;
        }
        if (!model) {
            new Notice(t('aiAnalysisNoModel'));
            return;
        }

        // Read the extracted OCR text
        const ocrText = await storage.readOcrTextFile(lit.id, pdfFileName);
        if (!ocrText) {
            new Notice(t('noOcrTextAvailable'));
            return;
        }

        // Load the prompt template for this section
        const promptDef = await getPromptById(app, sectionId);
        if (!promptDef) {
            new Notice(t('aiAnalysisPromptNotFound'));
            return;
        }

        // Extract the relevant section from the full OCR text
        const sectionText = extractSectionFromOcr(ocrText, sectionId);

        // Build the prompt — replace both old and new template placeholders for legacy compatibility
        const prompt = promptDef.content.replace(/{{(fulltext|ocrtext)}}/g, sectionText);

        new Notice(t('aiAnalyzing'));

        updateOllamaProgress({ running: true, current: 0, total: 1, label: 'AI Analysis' });

        try {
            const result = await ollamaGenerate(endpoint, model, prompt);
            updateOllamaProgress({ current: 1 });

            // Append to the entry's active note: the highest-numbered note, or
            // a freshly created #1 when the entry has none yet.
            const noteFile = await storage.getOrCreateActiveNote(lit.id);
            if (!noteFile) throw new Error(t('createNoteFailed'));

            const currentTime = new Date().toLocaleString().replace(/\//g, '-');
            const formattedResult = convertLatexForObsidian(result);
            const existingContent = await app.vault.adapter.read(noteFile.path);
            const analysisSection = `\n\n## AI Analysis - ${promptDef.name} (${model}, ${currentTime})\n\n${formattedResult}\n`;
            await app.vault.adapter.write(noteFile.path, existingContent + analysisSection);

            // Open the note
            const leaf = app.workspace.getLeaf('tab');
            await leaf.openFile(noteFile);

            new Notice(t('aiAnalysisNoteSaved'));
            resetOllamaProgress();
        } catch (e) {
            console.error('[AI Analysis] Failed:', e);
            resetOllamaProgress();
            new Notice(t('aiAnalysisError') + ': ' + (e as Error).message);
        }
    }

    selectAllInGroup(selectedGroup: string | null, literature: LiteratureEntry[], groups: LiteratureGroup[]): string[] {
        if (selectedGroup === null || selectedGroup === NEW_MODIFIED_GROUP_ID) {
            return literature.map(l => l.id);
        }
        const group = groups.find(g => g.id === selectedGroup);
        if (!group) return [];
        const storage = this.context.storage;
        // Prefer the prebuilt index (rg-backed when keywords contain regex);
        // falls back to in-memory matchGroups when the index is not yet ready.
        return literature.filter(l => storage.getMatchedGroupsSync(l).some(g => g.id === selectedGroup)).map(l => l.id);
    }
}
