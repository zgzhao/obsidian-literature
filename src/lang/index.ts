import { en } from './en';
import { zh } from './zh';
import { zhTW } from './zh-TW';

const langMap: Record<string, Record<string, string>> = {
    'en': en,
    'zh': zh,
    'zh-cn': zh,
    'zh-CN': zh,
    'zh-tw': zhTW,
    'zh-TW': zhTW,
    'zh-hk': zhTW,
    'zh-HK': zhTW
};

export function getLang(app?: any): Record<string, string> {
    let langCode = '';

    // 1. Try Obsidian's explicit language setting (stored in localStorage when user sets it)
    if (typeof window !== 'undefined') {
        langCode = window.localStorage.getItem('language') || '';
    }

    // 2. Fall back to system/browser locale (matches Obsidian's auto-detection)
    if (!langCode && typeof navigator !== 'undefined') {
        langCode = navigator.language || '';
    }

    if (!langCode) {
        langCode = 'en';
    }

    // Normalize: try direct match first, then primary language subtag
    const lowerCode = langCode.toLowerCase();
    if (langMap[lowerCode]) return langMap[lowerCode];

    // e.g., 'zh-Hans-CN' → primary 'zh', 'en-US' → primary 'en'
    const primary = lowerCode.split(/[-_]/)[0];
    if (primary && langMap[primary]) return langMap[primary];

    return langMap['en'];
}

export function t(app: any, key: string): string {
    const lang = getLang(app);
    return lang[key] || key;
}

export { en, zh, zhTW };
