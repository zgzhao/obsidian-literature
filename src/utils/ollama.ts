/**
 * Ollama API client for local LLM inference.
 *
 * Communicates with the Ollama HTTP API (default http://localhost:11434).
 * Supports fetching installed models and generating text without streaming.
 * Also supports file-based generation (e.g., OCR) via the `files` field.
 */

import { requestUrl } from 'obsidian';

/**
 * Global concurrent-task guard.
 * Prevents multiple Ollama tasks (analysis, OCR) from running simultaneously.
 */
let _isOllamaRunning = false;

export function getOllamaRunning(): boolean {
  return _isOllamaRunning;
}

export function setOllamaRunning(v: boolean): void {
  _isOllamaRunning = v;
}

// ── Progress tracking ──────────────────────────────────────────

export interface OllamaProgressState {
  running: boolean;
  current: number;
  total: number;
  label: string;
}

type ProgressListener = (state: OllamaProgressState) => void;

let _progressState: OllamaProgressState = { running: false, current: 0, total: 0, label: '' };
const _progressListeners: ProgressListener[] = [];

export function addProgressListener(fn: ProgressListener): void {
  _progressListeners.push(fn);
}

export function removeProgressListener(fn: ProgressListener): void {
  const idx = _progressListeners.indexOf(fn);
  if (idx >= 0) _progressListeners.splice(idx, 1);
}

function _notifyProgress(): void {
  const snapshot = { ..._progressState };
  for (const fn of _progressListeners) {
    fn(snapshot);
  }
}

export function updateOllamaProgress(partial: Partial<OllamaProgressState>): void {
  _progressState = { ..._progressState, ...partial };
  _notifyProgress();
}

export function resetOllamaProgress(): void {
  _progressState = { running: false, current: 0, total: 0, label: '' };
  _notifyProgress();
}

export interface OllamaModelInfo {
    name: string;
    modified_at: string;
    size: number;
}

export interface OllamaListResponse {
    models: OllamaModelInfo[];
}

export interface OllamaGenerateResponse {
    model: string;
    created_at: string;
    response: string;
    done: boolean;
    context?: number[];
    total_duration?: number;
    load_duration?: number;
    prompt_eval_count?: number;
    eval_count?: number;
}

/**
 * Fetch the list of locally installed Ollama models.
 * Returns model names in "name:tag" format (empty array on error).
 */
export async function fetchOllamaModels(endpoint: string): Promise<string[]> {
    try {
        const url = endpoint.replace(/\/+$/, '') + '/api/tags';
        const res = await requestUrl({ url, method: 'GET' });
        const data: OllamaListResponse = res.json;
        if (data?.models && Array.isArray(data.models)) {
            return data.models.map(m => m.name);
        }
        return [];
    } catch (e) {
        console.error('[Ollama] Failed to fetch models:', e);
        return [];
    }
}

/**
 * Send a prompt to Ollama and return the generated text.
 * Uses non-streaming mode for simplicity.
 * Acquires the concurrent-task guard.
 */
export async function ollamaGenerate(
    endpoint: string,
    model: string,
    prompt: string,
): Promise<string> {
    _isOllamaRunning = true;
    try {
        const url = endpoint.replace(/\/+$/, '') + '/api/generate';
        const body = JSON.stringify({
            model,
            prompt,
            stream: false,
        });

        const res = await requestUrl({
            url,
            method: 'POST',
            body,
            headers: { 'Content-Type': 'application/json' },
        });

        const data: OllamaGenerateResponse = res.json;
        if (data?.response !== undefined) {
            return data.response;
        }
        throw new Error('Ollama response missing "response" field');
    } finally {
        _isOllamaRunning = false;
    }
}

/**
 * Send a prompt to Ollama with image attachments for vision/OCR models.
 * Acquires and releases the concurrent-task guard.
 *
 * @param endpoint Ollama server URL
 * @param model Model name (e.g. "frob/unlimited-ocr:q8_0", "glm-ocr:latest")
 * @param prompt Text prompt alongside the images
 * @param images Array of base64-encoded JPEG/PNG image data
 * @returns Generated text response
 */
export async function ollamaGenerateWithImages(
    endpoint: string,
    model: string,
    prompt: string,
    images: string[],
): Promise<string> {
    _isOllamaRunning = true;
    try {
        const url = endpoint.replace(/\/+$/, '') + '/api/generate';
        const body = JSON.stringify({
            model,
            prompt,
            images,
            stream: false,
            options: {
                temperature: 0,
            },
        });

        const res = await requestUrl({
            url,
            method: 'POST',
            body,
            headers: { 'Content-Type': 'application/json' },
        });

        const data: OllamaGenerateResponse = res.json;
        if (data?.response !== undefined) {
            return data.response;
        }
        throw new Error('Ollama response missing "response" field');
    } finally {
        _isOllamaRunning = false;
    }
}
