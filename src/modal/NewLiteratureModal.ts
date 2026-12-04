import { Modal, Notice, TextComponent, TextAreaComponent, ButtonComponent } from 'obsidian';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { NewLiteratureInput } from '../types';
import { t as translate } from '../lang';

export class NewLiteratureModal extends Modal {
    storage: LiteratureStorage;
    onSave: (literature: any) => void;
    t: (key: string) => string;

    constructor(app: any, storage: LiteratureStorage, onSave: (literature: any) => void) {
        super(app);
        this.storage = storage;
        this.onSave = onSave;
        this.t = (key: string) => translate(this.app, key);
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass('literature-modal-content');

        contentEl.createEl('h2', { text: this.t('addLiterature'), cls: 'literature-modal-title' });
        contentEl.createEl('p', { text: this.t('newLitTip'), cls: 'literature-modal-subtitle' });

        const form = contentEl.createDiv('literature-form');

        const titleField = form.createDiv('literature-form-field');
        const titleLabel = titleField.createEl('label');
        titleLabel.innerHTML = this.t('title') + ' <span class="literature-required">*</span>';
        const titleInput = new TextComponent(titleField)
            .setPlaceholder(this.t('enterTitle'))
            .setValue('');

        const row1 = form.createDiv('literature-form-row');

        const authorsField = row1.createDiv('literature-form-field');
        const authorsLabel = authorsField.createEl('label');
        authorsLabel.innerHTML = this.t('authors') + ' <span class="literature-required">*</span>';
        const authorsInput = new TextComponent(authorsField)
            .setPlaceholder(this.t('enterAuthors'))
            .setValue('');
        authorsField.createEl('span', { text: this.t('authorsTip'), cls: 'literature-form-hint' });

        const yearField = row1.createDiv('literature-form-field');
        const yearLabel = yearField.createEl('label');
        yearLabel.innerHTML = this.t('year') + ' <span class="literature-required">*</span>';
        const yearInput = new TextComponent(yearField)
            .setPlaceholder(this.t('enterYear'))
            .setValue(new Date().getFullYear().toString());

        const journalField = form.createDiv('literature-form-field');
        const journalLabel = journalField.createEl('label');
        journalLabel.innerHTML = this.t('journal') + ' <span class="literature-required">*</span>';
        const journalInput = new TextComponent(journalField)
            .setPlaceholder(this.t('enterJournal'))
            .setValue('');

        const row2 = form.createDiv('literature-form-row');

        const volumeField = row2.createDiv('literature-form-field');
        const volumeLabel = volumeField.createEl('label');
        volumeLabel.textContent = this.t('volume');
        const volumeInput = new TextComponent(volumeField)
            .setPlaceholder(this.t('enterVolume'))
            .setValue('');

        const issueField = row2.createDiv('literature-form-field');
        const issueLabel = issueField.createEl('label');
        issueLabel.textContent = this.t('issue');
        const issueInput = new TextComponent(issueField)
            .setPlaceholder(this.t('enterIssue'))
            .setValue('');

        const row3 = form.createDiv('literature-form-row');

        const pagesField = row3.createDiv('literature-form-field');
        const pagesLabel = pagesField.createEl('label');
        pagesLabel.textContent = this.t('pages');
        const pagesInput = new TextComponent(pagesField)
            .setPlaceholder(this.t('enterPages'))
            .setValue('');

        const doiField = row3.createDiv('literature-form-field');
        const doiLabel = doiField.createEl('label');
        doiLabel.textContent = this.t('doi');
        const doiInput = new TextComponent(doiField)
            .setPlaceholder(this.t('enterDoi'))
            .setValue('');

        const row4 = form.createDiv('literature-form-row');

        const urlField = row4.createDiv('literature-form-field');
        const urlLabel = urlField.createEl('label');
        urlLabel.textContent = this.t('url');
        const urlInput = new TextComponent(urlField)
            .setPlaceholder(this.t('enterUrl'))
            .setValue('');

        const fundField = row4.createDiv('literature-form-field');
        const fundLabel = fundField.createEl('label');
        fundLabel.textContent = this.t('fund');
        const fundInput = new TextComponent(fundField)
            .setPlaceholder(this.t('enterFund'))
            .setValue('');

        const abstractField = form.createDiv('literature-form-field');
        const abstractLabel = abstractField.createEl('label');
        abstractLabel.innerHTML = this.t('abstract') + ' <span class="literature-required">*</span>';
        const abstractInput = new TextAreaComponent(abstractField)
            .setPlaceholder(this.t('enterAbstract'))
            .setValue('');

        const actions = contentEl.createDiv('literature-modal-actions');

        const cancelBtn = new ButtonComponent(actions)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());
        cancelBtn.buttonEl.addClasses(['literature-btn', 'literature-btn-secondary']);

        const confirmBtn = new ButtonComponent(actions)
            .setButtonText(this.t('confirm'))
            .setDisabled(true);
        confirmBtn.buttonEl.addClasses(['literature-btn', 'literature-btn-primary']);

        const validateForm = () => {
            const title = titleInput.getValue().trim();
            const authors = authorsInput.getValue().trim();
            const year = yearInput.getValue().trim();
            const journal = journalInput.getValue().trim();
            const abstract = abstractInput.getValue().trim();
            const pages = pagesInput.getValue().trim();
            const doi = doiInput.getValue().trim();
            const isValid = title && authors && year && journal && abstract && (pages || doi);
            confirmBtn.setDisabled(!isValid);
        };

        titleInput.onChange(validateForm);
        authorsInput.onChange(validateForm);
        yearInput.onChange(validateForm);
        journalInput.onChange(validateForm);
        abstractInput.onChange(validateForm);
        pagesInput.onChange(validateForm);
        doiInput.onChange(validateForm);

        confirmBtn.onClick(async () => {
            try {
                const title = titleInput.getValue().trim();
                const authorsStr = authorsInput.getValue().trim();
                const authors = authorsStr.split(/[,;，；]/).map(a => a.trim()).filter(a => a);
                const year = parseInt(yearInput.getValue().trim());
                const journal = journalInput.getValue().trim();
                const abstract = abstractInput.getValue().trim();
                const volume = volumeInput.getValue().trim();
                const issue = issueInput.getValue().trim();
                const pages = pagesInput.getValue().trim();
                const doi = doiInput.getValue().trim() || null;
                const url = urlInput.getValue().trim();
                const fund = fundInput.getValue().trim();

                if (!title || authors.length === 0 || isNaN(year) || !journal || !abstract) {
                    new Notice(this.t('newLitInvalid'));
                    return;
                }
                // Author placeholder "Unknown" is not a real author
                if (authors.some((a) => a.toLowerCase() === 'unknown')) {
                    new Notice(this.t('newLitUnknownAuthor'));
                    return;
                }
                // A stable literature ID needs a suffix source (doi or pages);
                // otherwise generateId() would fall back to a random suffix
                if (!doi && !pages) {
                    new Notice(this.t('newLitNoStableId'));
                    return;
                }

                const literature: NewLiteratureInput = {
                    title,
                    authors,
                    year,
                    journal,
                    journalFull: '',
                    volume,
                    issue,
                    pages,
                    doi,
                    pmid: null,
                    institution: '',
                    issn: '',
                    abstract,
                    keywords: [],
                    pubtype: [],
                    url,
                    fund,
                };

                const saved = await this.storage.addLiterature(literature);
                this.close();
                this.onSave(saved);
            } catch (e) {
                console.error('Failed to create literature:', e);
                new Notice(this.t('createLitError'));
            }
        });

        validateForm();
    }
}
