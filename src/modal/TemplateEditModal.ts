import { Modal, TextAreaComponent, ButtonComponent } from 'obsidian';
import { t as translate } from '../lang';

export class TemplateEditModal extends Modal {
    content: string;
    onSubmit: (content: string) => void;
    t: (key: string) => string;
    
    constructor(app: any, content: string, onSubmit: (content: string) => void) {
        super(app);
        this.content = content;
        this.onSubmit = onSubmit;
        this.t = (key: string) => translate(this.app, key);
    }
    
    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        
        contentEl.createEl('h2', { text: this.t('editTemplate') });
        
        const textArea = new TextAreaComponent(contentEl)
            .setValue(this.content)
            .setPlaceholder(this.t('templateContent'));
        
        textArea.inputEl.style.width = '100%';
        textArea.inputEl.style.height = '300px';
        textArea.inputEl.style.resize = 'vertical';
        
        const buttonContainer = contentEl.createDiv('modal-button-container');
        
        const cancelBtn = new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());
        
        const submitBtn = new ButtonComponent(buttonContainer)
            .setButtonText(this.t('confirm'))
            .setCta()
            .onClick(() => this.handleSubmit(textArea));
    }
    
    handleSubmit(textArea: TextAreaComponent) {
        const content = textArea.getValue();
        if (content === null) return;
        
        this.close();
        this.onSubmit(content);
    }
}