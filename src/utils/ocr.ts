import { Notice } from 'obsidian';
import { ollamaGenerateWithImages, updateOllamaProgress, resetOllamaProgress } from './ollama';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { execSync } from 'child_process';

/**
 * Determine whether a JPEG image is essentially blank (mostly white / no content).
 * Uses file size as a heuristic — blank pages at 200 DPI compress far smaller
 * (~10–30 KB) than pages with actual text (~200–800 KB).
 */
function isBlankImage(imagePath: string, thresholdKb: number = 40): boolean {
    try {
        const stat = fs.statSync(imagePath);
        return stat.size < thresholdKb * 1024;
    } catch {
        return false;
    }
}

/**
 * Extract text from a PDF file by converting each page to a JPEG image
 * via pdftoppm, then sending each image to an Ollama vision/OCR model.
 *
 * For deepseek-based models, blank pages are automatically skipped to
 * save time and avoid spurious output.
 *
 * @param app Obsidian App instance (for vault.adapter access)
 * @param endpoint Ollama server endpoint (e.g. http://localhost:11434)
 * @param model OCR model name (e.g. deepseek-ocr:latest, glm-ocr:latest)
 * @param pdfVaultPath Vault-relative path to the PDF file
 * @param pageRange Optional page range (e.g. {first: 1, last: 5}) to extract only specific pages
 * @returns Extracted text merged across all pages, or null on failure
 */
export async function ocrExtractText(
    app: any,
    endpoint: string,
    model: string,
    pdfVaultPath: string,
    pageRange?: { first: number; last: number },
): Promise<string | null> {
    try {
        // 1. Validate the PDF file
        const stat = await app.vault.adapter.stat(pdfVaultPath);
        if (!stat) {
            new Notice('PDF file not found');
            return null;
        }

        const MAX_SIZE = 200 * 1024 * 1024; // 200 MB
        if (stat.size > MAX_SIZE) {
            new Notice(`PDF too large (${(stat.size / 1024 / 1024).toFixed(1)} MB). Max: 200 MB.`);
            return null;
        }

        // 2. Resolve the full filesystem path to the PDF
        const basePath = app.vault.adapter.getBasePath?.() || '';
        if (!basePath) {
            new Notice('Cannot resolve vault base path');
            return null;
        }
        const fullPdfPath = path.join(basePath, pdfVaultPath);

        // 3. Verify pdftoppm is available
        try {
            execSync('which pdftoppm', { stdio: 'pipe' });
        } catch {
            new Notice('pdftoppm not found. Please install poppler-utils:\nsudo apt install poppler-utils   (Linux)\nbrew install poppler               (macOS)');
            return null;
        }

        // 4. Determine whether to skip blank pages (deepseek-based models
        //    can produce noisy output on blank pages)
        const skipBlank = /deepseek/i.test(model);

        // 5. Create a temporary directory for the page images
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-'));

        try {
            // 6. Convert PDF pages to JPEG images (200 DPI — good balance)
            const outputPrefix = path.join(tmpDir, 'p');
            let pdftoppmCmd = `pdftoppm -jpeg -r 200`;
            if (pageRange) {
                pdftoppmCmd += ` -f ${pageRange.first} -l ${pageRange.last}`;
            }
            pdftoppmCmd += ` ${JSON.stringify(fullPdfPath)} ${JSON.stringify(outputPrefix)}`;
            execSync(pdftoppmCmd, {
                timeout: 300_000,
                stdio: 'pipe',
                maxBuffer: 50 * 1024 * 1024,
            });

            // 7. List generated images sorted by page number
            const imageFiles = fs.readdirSync(tmpDir)
                .filter(f => /^p-\d+\.jpe?g$/i.test(f))
                .sort((a, b) => {
                    const na = parseInt(a.match(/p-(\d+)/i)?.[1] || '0', 10);
                    const nb = parseInt(b.match(/p-(\d+)/i)?.[1] || '0', 10);
                    return na - nb;
                });

            if (imageFiles.length === 0) {
                new Notice('Failed to convert PDF to images — no pages produced');
                return null;
            }

            // 8. Process each page through Ollama
            const textParts: string[] = [];
            updateOllamaProgress({ running: true, current: 0, total: imageFiles.length, label: 'OCR' });
	    let ipage = 1;
	    const npage = imageFiles.length;

            for (const imgFile of imageFiles) {
                const imgPath = path.join(tmpDir, imgFile);
		        textParts.push("<!-- page " + ipage++ + " of " + npage + " -->");

                // Skip blank pages for deepseek models
                if (skipBlank && isBlankImage(imgPath)) {
                    updateOllamaProgress({ current: ipage });
                    continue;
                }

                const imgBuffer = fs.readFileSync(imgPath);
                const base64 = imgBuffer.toString('base64');

                const result = await ollamaGenerateWithImages(
                    endpoint,
                    model,
                    'Text Recognition. Return clean text only.',
                    [base64],
                );
                const trimmed = result.trim();
                if (trimmed) {
                    textParts.push(trimmed);
                }

                updateOllamaProgress({ current: ipage });
            }

            resetOllamaProgress();
            return textParts.join('\n\n');
        } finally {
            // 9. Always clean up temporary files
            try {
                const tmpFiles = fs.readdirSync(tmpDir);
                for (const f of tmpFiles) {
                    fs.unlinkSync(path.join(tmpDir, f));
                }
                fs.rmdirSync(tmpDir);
            } catch (cleanupErr) {
                console.error('[OCR] Failed to clean up temp files:', cleanupErr);
            }
        }
    } catch (e) {
        console.error('[OCR] Failed to extract text:', e);
        resetOllamaProgress();
        new Notice('Text extraction failed: ' + (e as Error).message);
        return null;
    }
}
