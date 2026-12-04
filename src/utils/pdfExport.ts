/**
 * Batch copy of PDF attachments into a user-chosen directory.
 *
 * Kept free of Obsidian/Electron dependencies (the fs module and the source
 * directory are injected) so the copy semantics can be exercised directly
 * against a real filesystem. Folder selection and user messaging live in
 * `literatureActions.batchExportPdfs`.
 */

import type { PdfFile } from '../types';

/** Minimal `fs` surface used here — `require('fs').promises` satisfies it. */
export interface PdfCopyFs {
    copyFile(src: string, dest: string): Promise<void>;
    mkdir(dir: string, opts: { recursive: boolean }): Promise<string | undefined>;
}

export interface PdfExportResult {
    /** Files copied successfully. */
    copied: number;
    /** Files that could not be copied (source missing, permission denied, …). */
    failed: number;
    /** Basenames written, in copy order — useful for messaging and tests. */
    names: string[];
}

/**
 * Copy every PDF into `targetDir`, keeping its basename.
 *
 * Basenames are `{id}-s{n}.pdf`, unique across entries and within one entry,
 * so exports never collide with each other; an existing file at the same name
 * in the target directory is overwritten (copyFile default).
 *
 * A failure on one file does not abort the batch — it is counted and the copy
 * continues, so a single unreadable attachment cannot block the rest.
 */
export async function exportPdfFiles(
    files: PdfFile[],
    sourceDir: string,
    targetDir: string,
    fs: PdfCopyFs,
    pathJoin: (dir: string, name: string) => string,
): Promise<PdfExportResult> {
    const result: PdfExportResult = { copied: 0, failed: 0, names: [] };
    if (files.length === 0) return result;

    await fs.mkdir(targetDir, { recursive: true });

    for (const file of files) {
        const baseName = file.name.split('/').pop() as string;
        const source = pathJoin(sourceDir, baseName);
        const dest = pathJoin(targetDir, baseName);
        try {
            await fs.copyFile(source, dest);
            result.copied++;
            result.names.push(baseName);
        } catch (e) {
            console.error('Failed to export PDF:', source, e);
            result.failed++;
        }
    }
    return result;
}
