/**
 * Copy selected literature — entry markdown, data folder and PDF
 * attachments — from the current vault into another vault/directory.
 *
 * Kept free of Obsidian/Electron dependencies (`fs` and `path` are injected so
 * the copy semantics run against a real filesystem in tests). Vault picking
 * and user messaging live in `literatureActions.exportToVault`.
 *
 * Layout matches `LiteraturePaths`, so the target library is directly usable
 * by the plugin when the target is another Obsidian vault:
 *
 *   literatures/entries/{year|_unknown}/{id}.md
 *   literatures/data/{id}/**            (recursive)
 *   literatures/pdfs/{id}-s{n}.pdf
 */

import { LiteraturePaths } from '../storage/LiteraturePaths';

/** Minimal `fs.Dirent` surface (from `readdir(..., { withFileTypes: true })`). */
export interface DirEntryLike {
    name: string;
    isDirectory(): boolean;
}

/** Minimal `fs` surface — `require('fs').promises` satisfies it. */
export interface VaultExportFs {
    mkdir(dir: string, opts: { recursive: boolean }): Promise<unknown>;
    copyFile(src: string, dest: string): Promise<void>;
    readdir(dir: string, opts: { withFileTypes: true }): Promise<DirEntryLike[]>;
    stat(path: string): Promise<{ isFile(): boolean; isDirectory(): boolean }>;
}

/** Minimal `path` surface — `require('path')` satisfies it. */
export interface VaultPathOps {
    join(...parts: string[]): string;
    dirname(path: string): string;
}

export interface VaultExportItem {
    id: string;
    /** Year directory of the entry file; null → `_unknown`. */
    year: string | null;
    /** PDF basenames, as indexed by PdfIndex. */
    pdfNames: string[];
}

export interface VaultExportResult {
    /** Entry markdown files copied. */
    entries: number;
    /** Data files copied (recursively, all nesting levels). */
    data: number;
    /** PDF files copied. */
    pdfs: number;
    /** Files left untouched because the target already had that path. */
    skipped: number;
    /** Files that could not be copied (permission denied, source vanished, …). */
    failed: number;
}

async function pathExists(fs: VaultExportFs, absolute: string): Promise<boolean> {
    try {
        await fs.stat(absolute);
        return true;
    } catch {
        return false;
    }
}

/** Strip any directory part from a PDF name coming from the index. */
function baseName(name: string): string {
    return name.split(/[\\/]/).pop() || '';
}

/**
 * Copy every listed item into `targetRoot`, mirroring the `literatures/`
 * layout.
 *
 * Rules:
 * - A file already present at the target path is **skipped**, never
 *   overwritten (the user's "目标存在则忽略").
 * - A missing source is skipped silently: an entry may legitimately have no
 *   data folder or no PDFs, and rows can outlive their files.
 * - One unreadable file does not abort the batch; it is counted in `failed`
 *   and the copy continues.
 */
export async function exportLiteratureToVault(
    items: VaultExportItem[],
    sourceRoot: string,
    targetRoot: string,
    fs: VaultExportFs,
    pathOps: VaultPathOps,
): Promise<VaultExportResult> {
    const paths = new LiteraturePaths();
    const result: VaultExportResult = { entries: 0, data: 0, pdfs: 0, skipped: 0, failed: 0 };

    /** Copy one vault-relative file; returns false when the source is absent. */
    const copyFile = async (
        relative: string,
        counter: 'entries' | 'data' | 'pdfs',
    ): Promise<boolean> => {
        const source = pathOps.join(sourceRoot, relative);
        if (!(await pathExists(fs, source))) return false;

        const dest = pathOps.join(targetRoot, relative);
        if (await pathExists(fs, dest)) {
            result.skipped++;
            return true;
        }

        try {
            await fs.mkdir(pathOps.dirname(dest), { recursive: true });
            await fs.copyFile(source, dest);
            result[counter]++;
        } catch (e) {
            console.error('[vaultExport] failed to copy:', source, e);
            result.failed++;
        }
        return true;
    };

    /** Recursively copy `literatures/data/{id}` (all nesting levels). */
    const copyDataDir = async (relativeDir: string): Promise<void> => {
        const sourceDir = pathOps.join(sourceRoot, relativeDir);
        if (!(await pathExists(fs, sourceDir))) return;

        let children: DirEntryLike[];
        try {
            children = await fs.readdir(sourceDir, { withFileTypes: true });
        } catch (e) {
            console.error('[vaultExport] failed to list data folder:', sourceDir, e);
            result.failed++;
            return;
        }

        children.sort((a, b) => a.name.localeCompare(b.name));
        for (const child of children) {
            const relative = `${relativeDir}/${child.name}`;
            if (child.isDirectory()) {
                await copyDataDir(relative);
            } else {
                await copyFile(relative, 'data');
            }
        }
    };

    for (const item of items) {
        const id = (item.id || '').trim();
        if (!id) continue;

        await copyFile(paths.entryFile(item.year, id), 'entries');
        await copyDataDir(`${paths.data}/${id}`);
        for (const name of item.pdfNames) {
            const pdf = baseName(name);
            if (pdf) await copyFile(`${paths.papers}/${pdf}`, 'pdfs');
        }
    }

    return result;
}
