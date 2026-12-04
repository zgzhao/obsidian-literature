import { App, SuggestModal } from 'obsidian';
import { t as translate } from '../lang';

/** One row in the vault picker. `browse` opens the OS directory dialog. */
export interface VaultChoice {
    name: string;
    path: string;
    /** True for the vault this plugin is running in. */
    current?: boolean;
    /** True for the trailing "browse other directory…" entry. */
    browse?: boolean;
}

/**
 * Picker over the vaults Obsidian has registered, plus an escape hatch to any
 * directory. Obsidian gives plugins no way to open its own vault switcher, so
 * this reproduces the useful part of it: a searchable list of known vaults.
 */
export class VaultPickerModal extends SuggestModal<VaultChoice> {
    private settled = false;

    constructor(
        app: App,
        private readonly choices: VaultChoice[],
        private readonly onPick: (choice: VaultChoice | null) => void,
    ) {
        super(app);
    }

    onOpen(): void {
        super.onOpen();
        try {
            // `inputEl` only exists after open, so the placeholder is set here
            // rather than in the constructor.
            this.setPlaceholder(translate(this.app, 'exportVaultPickPlaceholder'));
        } catch {
            // Older API without setPlaceholder — the list still works.
        }
    }

    getSuggestions(query: string): VaultChoice[] {
        const needle = query.trim().toLowerCase();
        if (!needle) return this.choices;
        return this.choices.filter(choice => {
            if (choice.browse) return true;
            return `${choice.name} ${choice.path}`.toLowerCase().includes(needle);
        });
    }

    renderSuggestion(choice: VaultChoice, el: HTMLElement): void {
        if (choice.browse) {
            el.createDiv({ text: translate(this.app, 'exportVaultBrowse') });
            return;
        }
        el.createDiv({ text: choice.name });
        const detail = el.createDiv({ cls: 'literature-vault-path', text: choice.path });
        if (choice.current) {
            detail.setText(`${choice.path} ${translate(this.app, 'exportVaultCurrent')}`);
        }
    }

    /**
     * Obsidian's own `selectSuggestion` closes the modal **before** calling
     * `onChooseSuggestion`, and closing runs `onClose` — which is exactly where
     * "no choice" is decided. Settling here, before `super`, keeps the picked
     * vault from being overwritten by that cancellation.
     */
    selectSuggestion(choice: VaultChoice, evt: MouseEvent | KeyboardEvent): void {
        this.settle(choice);
        super.selectSuggestion(choice, evt);
    }

    onChooseSuggestion(choice: VaultChoice): void {
        this.settle(choice);
    }

    onClose(): void {
        super.onClose();
        // Deferred so a click/Enter that closes and chooses in the same tick
        // still wins; only a real Esc / click-outside resolves to null.
        setTimeout(() => this.settle(null), 0);
    }

    private settle(choice: VaultChoice | null): void {
        if (this.settled) return;
        this.settled = true;
        this.onPick(choice);
    }
}
