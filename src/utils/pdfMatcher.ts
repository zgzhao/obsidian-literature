/**
 * PDF attachment matching utilities.
 *
 * Supports two naming conventions for PDF files in the `pdfs/` directory:
 *
 * 1. New — ID-based pattern (default, current):
 *    - Main:      `{id}.pdf`            (e.g., `2024-Smith-tran48.pdf`)
 *    - Supplement: `{id}-*.pdf`          (e.g., `2024-Smith-tran48-s1.pdf`)
 *                  `{id}_*.pdf`          (e.g., `2024-Smith-tran48_supplement.pdf`)
 *    `{id}` is the citekey `{year}-{firstAuthor}-{6charSuffix}`; PDFs are
 *    auto-renamed to this scheme on import. This is the primary convention.
 *
 * 2. Legacy — Year-Author-Page pattern (compatibility):
 *    - Main:      `{year}-{firstAuthor}-p{firstPage}.pdf`
 *                 (e.g., `2020-Smith-p1234.pdf`)
 *    - Supplement: `{year}-{firstAuthor}-p{firstPage}-s{n}.pdf`
 *                 (e.g., `2020-Smith-p1234-s1.pdf`)
 *                 Also supports `{year}-{firstAuthor}-p{firstPage}_*.pdf`
 *                 for consistency with supplement matching.
 *
 * The legacy pattern is useful when PDFs are downloaded from publishers with
 * descriptive filenames and the user does not want to rename them.
 */

import { LiteratureEntry } from '../types';

/**
 * Extract the last name of an author from a full author string.
 * Handles common formats:
 *   - "Smith, John A."  → "Smith"        (BibTeX: Last, First)
 *   - "John A. Smith"   → "Smith"        (natural order)
 *   - "van der Berg, J" → "van der Berg" (multi-word last name via comma)
 *   - "Smith"           → "Smith"        (already a single name)
 *
 * Returns empty string if input is empty.
 */
export function extractFirstAuthorLastName(author: string): string {
    if (!author) return '';
    const trimmed = author.trim();
    if (!trimmed) return '';

    // "Smith, John A." format (Last, First) — common in BibTeX
    if (trimmed.includes(',')) {
        return trimmed.split(',')[0].trim();
    }

    // "John A. Smith" format — take the last whitespace-delimited token.
    // Note: this is a heuristic; multi-word last names in natural order
    // (e.g., "John van der Berg") may be partially captured. Users with
    // such names should use the BibTeX "Last, First" format in their
    // literature entries for accurate matching.
    const parts = trimmed.split(/\s+/).filter(Boolean);
    return parts[parts.length - 1] || '';
}

/**
 * Extract the first page from a pages string.
 * Keeps only digits (the implementation is intentionally narrow):
 *   - "1234-1245"  → "1234"
 *   - "e12345"     → "12345"   (electronic article — the 'e' prefix is dropped)
 *   - "1234"       → "1234"
 *   - "R1-R10"     → "1"       (letters are dropped)
 *   - ""           → ""         (empty)
 *
 * Returns empty string if input is empty or contains no digits.
 */
export function extractFirstPage(pages: string): string {
    if (!pages) return '';
    // Split on hyphen, en-dash, em-dash — take the first part
    const firstPart = pages.split(/[-–—]/)[0].trim();
    // Keep only alphanumeric characters (strip punctuation/whitespace)
    return firstPart.replace(/[^0-9]/g, '');
}

/**
 * Sanitize a string for use in a filename.
 * Performs Unicode NFD normalization first (so "Müller" → "Muller"),
 * then keeps Unicode letters and digits (so "赵志光" stays, "O'Brien" → "OBrien").
 *
 * Both sides of matching must use the same sanitization (see PdfIndex):
 * the pattern side sanitizes the author name, the filename side sanitizes
 * the actual file name — otherwise "Müller" never matches "Muller".
 */
export function sanitizeForFilename(s: string): string {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * Build the year-author-page pattern prefix for a literature entry.
 * Returns the pattern (e.g., "2020-Smith-p1234") or null if the entry
 * lacks the required fields (year, authors, pages).
 *
 * The returned pattern is sanitized for filename matching:
 *   - Author last name is stripped of non-alphanumeric characters
 *   - Case is preserved (matching is case-insensitive at match time)
 */
export function buildYearAuthorPagePattern(entry: LiteratureEntry): string | null {
    if (!entry.year || !entry.authors?.length || !entry.pages) return null;

    const year = String(entry.year);
    const firstAuthor = extractFirstAuthorLastName(entry.authors[0]);
    const firstPage = extractFirstPage(entry.pages);

    if (!year || !firstAuthor || !firstPage) return null;

    const sanitizedAuthor = sanitizeForFilename(firstAuthor);
    if (!sanitizedAuthor) return null;

    return `${year}-${sanitizedAuthor}-p${firstPage}`;
}

