import { LiteraturePaths } from '../storage/LiteraturePaths';

export interface OllamaPrompt {
    id: string;
    name: string;
    content: string;
}

export interface OllamaPromptsConfig {
    prompts: OllamaPrompt[];
}

export const DEFAULT_OLLAMA_PROMPTS: OllamaPrompt[] = [
    {
        id: 'abstract',
        name: 'Abstract',
        content: `Please analyze the following academic literature and provide a structured analysis and give a report in **Chinese**:

## Literature
- Title: {{title}}
- Authors: {{authors}}
- Journal: {{journal}}
- Year: {{year}}

## Abstract
{{abstract}}

## Analysis
Please provide the following sections:
1. **Research Objective** – What question(s) does this study address?
2. **Methodology** – What methods were used?
3. **Key Findings** – What are the main results?
4. **Strengths & Limitations** – What are the strong points and shortcomings?
5. **Relevance & Implications** – Why is this important and what are the implications for the field?`,
    },
    {
        id: 'introduction',
        name: 'Introduction',
        content: `Please analyze the introduction section of the following academic text. Provide a structured summary in **Chinese** covering:

1. **Research Background** – What is the context and motivation?
2. **Problem Statement** – What gap or issue does the study aim to address?
3. **Research Objectives** – What specific questions or goals are stated?

Full text:
{{ocrtext}}`,
    },
    {
        id: 'results',
        name: 'Results',
        content: `Please analyze the results section of the following academic text. Provide a structured summary in **Chinese** covering:

1. **Key Findings** – What are the main results and outcomes?
2. **Data Presentation** – What data, figures, or statistics support the findings?
3. **Statistical Significance** – Are significance levels or confidence intervals reported?

Full text:
{{ocrtext}}`,
    },
    {
        id: 'discussion',
        name: 'Discussion',
        content: `Please analyze the discussion section of the following academic text. Provide a structured summary in **Chinese** covering:

1. **Interpretation of Results** – How do the authors interpret their findings?
2. **Limitations** – What limitations are acknowledged?
3. **Future Work** – What future research directions are suggested?
4. **Conclusions** – What conclusions are drawn?

Full text:
{{ocrtext}}`,
    },
];

/**
 * Ensure the config/ollama.json file exists with default prompts.
 * Same pattern as ensureGroupsFile / ensureTagsFile in setDefaults.ts.
 */
export async function ensureOllamaPromptsFile(app: any): Promise<OllamaPrompt[]> {
    const paths = new LiteraturePaths();
    const filePath = `${paths.config}/ollama.json`;

    try {
        if (await app.vault.adapter.exists(filePath)) {
            const content = await app.vault.adapter.read(filePath);
            const data: OllamaPromptsConfig = JSON.parse(content);
            return data.prompts || [];
        } else {
            await app.vault.adapter.write(
                filePath,
                JSON.stringify({ prompts: DEFAULT_OLLAMA_PROMPTS }, null, 2),
            );
            return DEFAULT_OLLAMA_PROMPTS;
        }
    } catch (e) {
        console.error('Failed to ensure ollama prompts file:', e);
        return DEFAULT_OLLAMA_PROMPTS;
    }
}

/**
 * Load all Ollama prompts from config/ollama.json.
 */
export async function loadOllamaPrompts(app: any): Promise<OllamaPrompt[]> {
    const paths = new LiteraturePaths();
    const filePath = `${paths.config}/ollama.json`;

    try {
        if (await app.vault.adapter.exists(filePath)) {
            const content = await app.vault.adapter.read(filePath);
            const data: OllamaPromptsConfig = JSON.parse(content);
            let prompts = data.prompts || [];
            const existingIds = new Set(prompts.map(p => p.id));
            let needsUpdate = false;

            for (const defaultPrompt of DEFAULT_OLLAMA_PROMPTS) {
                if (!existingIds.has(defaultPrompt.id)) {
                    prompts.push(defaultPrompt);
                    existingIds.add(defaultPrompt.id);
                    needsUpdate = true;
                }
            }

            if (needsUpdate) {
                await app.vault.adapter.write(
                    filePath,
                    JSON.stringify({ prompts }, null, 2),
                );
            }

            return prompts;
        }
        return [];
    } catch (e) {
        console.error('Failed to load ollama prompts:', e);
        return [];
    }
}

/**
 * Get a single Ollama prompt by its ID.
 */
export async function getPromptById(app: any, id: string): Promise<OllamaPrompt | null> {
    const prompts = await loadOllamaPrompts(app);
    return prompts.find(p => p.id === id) || null;
}

/**
 * Save all Ollama prompts to config/ollama.json.
 */
export async function saveOllamaPrompts(app: any, prompts: OllamaPrompt[]): Promise<void> {
    const paths = new LiteraturePaths();
    const filePath = `${paths.config}/ollama.json`;

    try {
        await app.vault.adapter.write(
            filePath,
            JSON.stringify({ prompts }, null, 2),
        );
    } catch (e) {
        console.error('Failed to save ollama prompts:', e);
    }
}
