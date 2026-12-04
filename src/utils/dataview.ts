import { LiteratureEntry } from '../types';

export function registerDataviewIntegration(app: any, storage: any): void {
    const dataview = app.plugins.plugins.dataview;
    if (!dataview) {
        return;
    }
    
    dataview.api.registerFromType('literature', async (params: any) => {
        const allLiterature = storage.getAllLiterature();
        return allLiterature.map((entry: LiteratureEntry) => ({
            ...entry,
            type: 'literature',
            file: {
                path: storage.paths.entryFile(entry.year, entry.id),
                name: entry.title
            }
        }));
    });
    
    dataview.api.registerField('literature', (file: any) => {
        if (file.frontmatter?.id && file.frontmatter?.title) {
            return {
                id: file.frontmatter.id,
                title: file.frontmatter.title,
                authors: file.frontmatter.authors,
                year: file.frontmatter.year,
                journal: file.frontmatter.journal,
                journalFull: file.frontmatter.journalFull,
                doi: file.frontmatter.doi,
                institution: file.frontmatter.institution,
                issn: file.frontmatter.issn,
                url: file.frontmatter.url,
                fund: file.frontmatter.fund
            };
        }
        return null;
    });
}