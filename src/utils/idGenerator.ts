export function generateId(
    authors: string[] = [],
    year: number | null = null,
    doi: string | null = null,
    pmid: string | null = null,
    pages: string = ''
): string {
    const yearStr = year ? year.toString() : '0000';
    
    let firstAuthor = '';
    if (authors.length > 0) {
        firstAuthor = authors[0].trim();
        const commaIndex = firstAuthor.indexOf(',');
        if (commaIndex !== -1) {
            firstAuthor = firstAuthor.substring(0, commaIndex).trim();
        } else {
            const parts = firstAuthor.split(' ');
            firstAuthor = parts[parts.length - 1].trim();
        }
        if (!firstAuthor) firstAuthor = 'Unknown';
    } else {
        firstAuthor = 'Unknown';
    }
    
    let suffix = '';
    if (doi) {
        const numbers = doi.replace(/^.+\//, '').match(/\d+/g);
        if (numbers) {
            const allDigits = numbers.join('');
            suffix = allDigits.slice(-6);
        }
    }
    if (!suffix && pmid) {
        const numbers = pmid.match(/\d+/g);
        if (numbers) {
            const allDigits = numbers.join('');
            suffix = allDigits.slice(-6);
        }
    }
    if (!suffix && pages) {
        const numbers = pages.match(/\d+/g);
        if (numbers) {
            const allDigits = numbers.join('');
            suffix = allDigits.slice(-6);
        }
    }
    if (!suffix) {
        suffix = Math.random().toString(36).substring(2, 8);
    }
    
    return `${yearStr}-${firstAuthor}-${suffix}`;
}
