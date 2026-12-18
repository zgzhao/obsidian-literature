"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  Modal: () => import_obsidian24.Modal,
  Notice: () => import_obsidian24.Notice,
  default: () => LiteraturePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian24 = require("obsidian");

// src/types/index.ts
var MAX_LITERATURE_RANK = 5;
var NEW_MODIFIED_GROUP_ID = "__new_modified__";
var DEFAULT_PLUGIN_SETTINGS = {
  listFontSize: 14,
  detailFontSize: 14,
  defaultTemplate: "",
  templates: [],
  pubmedApiKey: "",
  rgPath: "",
  ollamaEndpoint: "http://localhost:11434",
  ollamaModel: "",
  ollamaAvailableModels: [],
  ocrModel: ""
};
var DEFAULT_LAYOUT_SETTINGS = {
  sidebarWidth: 220,
  tableHeight: 40,
  miscPanelWidth: 200,
  showRightPanel: true,
  columnWidths: {}
};
var DEFAULT_CITATION_SETTINGS = {
  citeOneAuthor: "({author}, {year})",
  citeTwoAuthors: "({author1} & {author2}, {year})",
  citeManyAuthors: "({author1} et al., {year})",
  authorFormat: "apa",
  etAlToken: "et al.",
  bracketLeft: "(",
  bracketRight: ")",
  biblioTemplate: `{author} ({year}). {title}. {journal}, {volume}({issue}), {pages}.`,
  biblioPreset: "apa",
  biblioSort: "order",
  biblioNumbering: "none",
  biblioAuthorSeparator: ", ",
  biblioLastAuthorConnector: ", & ",
  biblioMaxAuthors: 6
};

// src/utils/idGenerator.ts
function generateId(authors = [], year = null, doi = null, pmid = null, pages = "") {
  const yearStr = year ? year.toString() : "0000";
  let firstAuthor = "";
  if (authors.length > 0) {
    firstAuthor = authors[0].trim();
    const commaIndex = firstAuthor.indexOf(",");
    if (commaIndex !== -1) {
      firstAuthor = firstAuthor.substring(0, commaIndex).trim();
    } else {
      const parts = firstAuthor.split(" ");
      firstAuthor = parts[parts.length - 1].trim();
    }
    if (!firstAuthor) firstAuthor = "Unknown";
  } else {
    firstAuthor = "Unknown";
  }
  let suffix = "";
  if (doi) {
    const numbers = doi.replace(/^.+\//, "").match(/\d+/g);
    if (numbers) {
      const allDigits = numbers.join("");
      suffix = allDigits.slice(-6);
    }
  }
  if (!suffix && pmid) {
    const numbers = pmid.match(/\d+/g);
    if (numbers) {
      const allDigits = numbers.join("");
      suffix = allDigits.slice(-6);
    }
  }
  if (!suffix && pages) {
    const numbers = pages.match(/\d+/g);
    if (numbers) {
      const allDigits = numbers.join("");
      suffix = allDigits.slice(-6);
    }
  }
  if (!suffix) {
    suffix = Math.random().toString(36).substring(2, 8);
  }
  return `${yearStr}-${firstAuthor}-${suffix}`;
}

// src/utils/queryParser.ts
var REGEX_META = /[\\{}[|^$]/;
var REGEX_QUANTIFIER_COMBO = /\.[*+?]/;
function normalizeQueryBackslashes(query) {
  return query.replace(/\\\\/g, "\\");
}
function normalizeRegexQuantifierSpaces(query) {
  return query.replace(/(?<!\\)\{\s*(\d+)\s*,\s*(\d*)\s*\}/g, "{$1,$2}");
}
function isRegexKeyword(value) {
  return REGEX_META.test(value) || REGEX_QUANTIFIER_COMBO.test(value);
}
function mergeRegexPhrases(query) {
  let prevIsQuote = false;
  return query.split(/((?<!\\)\b(?:and|or)\b|\(|\)|"|')/gi).map((seg) => {
    const trimmed = seg.trim();
    const isQuote = /^["']$/.test(trimmed);
    const wasQuoted = prevIsQuote;
    prevIsQuote = isQuote;
    if (!trimmed || isQuote || /^[()]$/.test(trimmed) || /^(?:and|or)$/i.test(trimmed)) return seg;
    if (wasQuoted) return seg;
    const words = trimmed.split(/\s+/);
    if (words.length < 2 || !words.some((w) => isRegexKeyword(w))) return seg;
    const lead = seg.slice(0, seg.indexOf(trimmed));
    const trail = seg.slice(seg.indexOf(trimmed) + trimmed.length);
    return lead + '"' + trimmed + '"' + trail;
  }).join("");
}
function escapeLiteralKeyword(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function splitGroupKeywords(input) {
  const parts = [];
  let current = "";
  let braceDepth = 0;
  let bracketDepth = 0;
  let prevIsBackslash = false;
  for (const ch of input) {
    if (prevIsBackslash) {
      current += ch;
      prevIsBackslash = false;
      continue;
    }
    if (ch === "\\") {
      current += ch;
      prevIsBackslash = true;
      continue;
    }
    if (ch === "{") braceDepth++;
    else if (ch === "}" && braceDepth > 0) braceDepth--;
    else if (ch === "[") bracketDepth++;
    else if (ch === "]" && bracketDepth > 0) bracketDepth--;
    if (ch === "," && braceDepth === 0 && bracketDepth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
function findKeywordRanges(text, keywords) {
  const lowerText = text.toLowerCase();
  const ranges = [];
  for (const rawKw of keywords) {
    const kw = normalizeRegexQuantifierSpaces(normalizeQueryBackslashes(rawKw));
    if (isRegexKeyword(kw)) {
      let re = null;
      try {
        re = new RegExp(kw, "gi");
      } catch {
      }
      if (re) {
        let m;
        while ((m = re.exec(text)) !== null) {
          if (m[0].length === 0) {
            re.lastIndex += 1;
            continue;
          }
          ranges.push({ start: m.index, end: m.index + m[0].length });
        }
        continue;
      }
    }
    const lowerKw = kw.toLowerCase();
    let pos = 0;
    while ((pos = lowerText.indexOf(lowerKw, pos)) !== -1) {
      ranges.push({ start: pos, end: pos + kw.length });
      pos += 1;
    }
  }
  if (ranges.length === 0) return [];
  ranges.sort((a, b) => a.start - b.start);
  const merged = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const last = merged[merged.length - 1];
    if (ranges[i].start <= last.end) {
      last.end = Math.max(last.end, ranges[i].end);
    } else {
      merged.push(ranges[i]);
    }
  }
  return merged;
}
function tokenize(query) {
  const tokens = [];
  let i = 0;
  const s = query.trim();
  while (i < s.length) {
    if (/\s/.test(s[i])) {
      i++;
      continue;
    }
    if (s[i] === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (s[i] === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (s[i] === '"' || s[i] === "'") {
      const quote = s[i];
      let j2 = i + 1;
      while (j2 < s.length && s[j2] !== quote) j2++;
      const value = s.slice(i + 1, j2);
      tokens.push({ type: "word", value });
      i = j2 + 1;
      continue;
    }
    let j = i;
    while (j < s.length && !/\s/.test(s[j]) && s[j] !== "(" && s[j] !== ")") j++;
    const word = s.slice(i, j).toLowerCase();
    if (word === "and") {
      tokens.push({ type: "and" });
    } else if (word === "or") {
      tokens.push({ type: "or" });
    } else {
      tokens.push({ type: "word", value: s.slice(i, j) });
    }
    i = j;
  }
  return tokens;
}
var Parser = class {
  constructor(tokens) {
    this.pos = 0;
    this.tokens = tokens;
  }
  parse() {
    if (this.tokens.length === 0) return null;
    const result = this.parseOr();
    return result;
  }
  /** or_expr → and_expr (('or') and_expr)* */
  parseOr() {
    let left = this.parseAnd();
    while (this.peek()?.type === "or") {
      this.consume();
      const right = this.parseAnd();
      left = { type: "or", left, right };
    }
    return left;
  }
  /** and_expr → primary (('and' | implicit-and) primary)* */
  parseAnd() {
    let left = this.parsePrimary();
    while (this.peek()?.type === "and" || this.peek()?.type === "word" || this.peek()?.type === "lparen") {
      if (this.peek()?.type === "and") {
        this.consume();
      }
      const right = this.parsePrimary();
      left = { type: "and", left, right };
    }
    return left;
  }
  /** primary → '(' expression ')' | word */
  parsePrimary() {
    const token = this.peek();
    if (!token) throw new Error("Unexpected end of expression");
    if (token.type === "lparen") {
      this.consume();
      const expr = this.parseOr();
      const closing = this.peek();
      if (!closing || closing.type !== "rparen") {
        throw new Error("Missing closing parenthesis");
      }
      this.consume();
      return expr;
    }
    if (token.type === "word") {
      this.consume();
      return { type: "keyword", value: token.value };
    }
    throw new Error(`Unexpected token: ${JSON.stringify(token)}`);
  }
  peek() {
    return this.tokens[this.pos];
  }
  consume() {
    return this.tokens[this.pos++];
  }
};
function parseQuery(query) {
  const normalized = normalizeRegexQuantifierSpaces(normalizeQueryBackslashes(query));
  const merged = mergeRegexPhrases(normalized);
  const tokens = tokenize(merged);
  const parser = new Parser(tokens);
  try {
    return parser.parse();
  } catch (e) {
    console.warn("[queryParser] Failed to parse query:", query, e);
    return merged.trim() ? { type: "keyword", value: merged.trim() } : null;
  }
}
function evaluateQuery(node, text) {
  switch (node.type) {
    case "keyword": {
      const value = node.value;
      if (isRegexKeyword(value)) {
        try {
          return new RegExp(value, "i").test(text);
        } catch {
          return text.toLowerCase().includes(value.toLowerCase());
        }
      }
      return text.toLowerCase().includes(value.toLowerCase());
    }
    case "and":
      return evaluateQuery(node.left, text) && evaluateQuery(node.right, text);
    case "or":
      return evaluateQuery(node.left, text) || evaluateQuery(node.right, text);
  }
}
function extractAllKeywords(node) {
  const results = [];
  function walk(n) {
    if (n.type === "keyword") {
      results.push(`${n.value}`);
    } else {
      walk(n.left);
      walk(n.right);
    }
  }
  walk(node);
  return results;
}
function getEntryText(entry) {
  return [
    entry.id || "",
    entry.doi || "",
    entry.pmid || "",
    entry.title || "",
    (entry.authors || []).join(" "),
    entry.abstract || "",
    entry.journal || "",
    entry.journalFull || "",
    entry.institution || "",
    (entry.keywords || []).join(" ")
  ].join(" ");
}
function getScopedEntryText(entry, scope) {
  switch (scope) {
    case "title":
      return entry.title || "";
    case "abstract":
      return entry.abstract || "";
    case "journal":
      return `${entry.journal || ""} ${entry.journalFull || ""}`;
    case "authors":
      return (entry.authors || []).join(" ");
    case "all":
    default:
      return getEntryText(entry);
  }
}
function evaluateScopedQuery(node, entry, scope) {
  if (scope === "journal") {
    return evaluateJournalQuery(node, entry);
  }
  return evaluateQuery(node, getScopedEntryText(entry, scope));
}
function evaluateJournalQuery(node, entry) {
  const candidates = [entry.journal || "", entry.journalFull || ""];
  const text = candidates.join(" ");
  switch (node.type) {
    case "keyword": {
      const value = node.value;
      if (isRegexKeyword(value)) {
        try {
          return new RegExp(value, "i").test(text);
        } catch {
        }
      }
      const kw = value.trim().toLowerCase();
      return candidates.some((c) => c.trim().toLowerCase() === kw);
    }
    case "and":
      return evaluateJournalQuery(node.left, entry) && evaluateJournalQuery(node.right, entry);
    case "or":
      return evaluateJournalQuery(node.left, entry) || evaluateJournalQuery(node.right, entry);
  }
}
function detectLiteratureId(query) {
  const trimmed = query.trim();
  if (/^\d{1,10}$/.test(trimmed)) {
    return { type: "pmid", value: trimmed };
  }
  if (/^10\.\d{4,9}\/[\w\-._;()/:]+$/i.test(trimmed)) {
    return { type: "doi", value: trimmed };
  }
  if (/^\d{4}-.+-\d{1,6}$/i.test(trimmed) && trimmed.length >= 3) {
    return { type: "id", value: trimmed };
  }
  return null;
}
function findEntryById(entries, idInfo) {
  const { type, value } = idInfo;
  if (type === "id") {
    let found = entries.find((e) => e.id === value);
    if (found) return found;
    const lowerValue = value.toLowerCase();
    found = entries.find((e) => e.id.toLowerCase() === lowerValue);
    if (found) return found;
    found = entries.find((e) => e.id.toLowerCase().startsWith(lowerValue));
    return found || null;
  }
  if (type === "pmid") {
    return entries.find((e) => e.pmid === value) || null;
  }
  if (type === "doi") {
    const doiLower = value.toLowerCase().replace(/\/$/, "");
    return entries.find((e) => {
      if (!e.doi) return false;
      const eDoi = e.doi.toLowerCase().replace(/\/$/, "");
      return eDoi === doiLower || eDoi.startsWith(doiLower);
    }) || null;
  }
  return null;
}
function queryHasRegex(query) {
  const node = parseQuery(query);
  return node ? extractAllKeywords(node).some(isRegexKeyword) : false;
}
function keywordsHaveRegex(keywords) {
  return keywords.some(queryHasRegex);
}

// src/utils/groupMatcher.ts
function matchGroups(literature, groups) {
  const matchedGroups = [];
  const text = getEntryText(literature);
  for (const group of groups) {
    const keywords = group.keywords;
    if (keywords.length === 0) continue;
    const allMatch = keywords.every((keyword) => {
      const node = parseQuery(keyword);
      return node ? evaluateQuery(node, text) : false;
    });
    if (allMatch) {
      matchedGroups.push(group);
    }
  }
  return matchedGroups;
}

// src/storage/LiteraturePaths.ts
var _LiteraturePaths = class _LiteraturePaths {
  constructor() {
    /** Vault-root-relative root of all literature storage. */
    this.root = "literatures";
    this.entries = "literatures/entries";
    this.notes = "literatures/notes";
    this.papers = "literatures/pdfs";
    this.data = "literatures/data";
    this.config = "literatures/config";
    this.canvas = "literatures/canvas";
  }
  /** Full path to an entry markdown file: literatures/entries/{year}/{id}.md (or literatures/entries/_unknown/{id}.md when year is null) */
  entryFile(year, id) {
    const yearDir = year ? String(year) : "_unknown";
    return `${this.entries}/${yearDir}/${id}.md`;
  }
  /** Directory for a specific year under entries/: literatures/entries/{year} */
  entryYearDir(year) {
    return `${this.entries}/${year ? String(year) : "_unknown"}`;
  }
  /** Full path to reading note #{n}: literatures/notes/{id}@notes-{n}.md (n ≥ 1) */
  noteFile(id, n = 1) {
    const num = Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
    return `${this.notes}/${id}@notes-${num}.md`;
  }
  /**
   * Full path to the legacy (pre-multi-note) reading note:
   * literatures/notes/{id}@notes.md. Never written any more — only read and
   * migrated to note #1 (see LiteratureStorage.migrateLegacyNote).
   */
  legacyNoteFile(id) {
    return `${this.notes}/${id}@notes.md`;
  }
  /** True when `name` (a bare file name) is a reading-note file. */
  static isNoteFileName(name) {
    return _LiteraturePaths.NOTE_FILE_RE.test(name);
  }
  /**
   * Note number encoded in a reading-note file name: `{id}@notes-{n}.md` → n,
   * the legacy `{id}@notes.md` → 0, any other name → null. 0 (rather than 1)
   * keeps the legacy file distinguishable from #1 when both happen to exist.
   */
  static noteNumber(name) {
    const m = _LiteraturePaths.NOTE_FILE_RE.exec(name);
    if (!m) return null;
    return m[2] ? parseInt(m[2], 10) : 0;
  }
  /** Entry id encoded in a reading-note or OCR file name; null for other names. */
  static noteIdFromFileName(name) {
    const m = _LiteraturePaths.NOTE_FILE_RE.exec(name) ?? _LiteraturePaths.OCR_FILE_RE.exec(name);
    return m ? m[1] : null;
  }
  /** Full path to a data sub-folder: literatures/data/{id}/ */
  dataFolder(id) {
    return `${this.data}/${id}`;
  }
  /** Full path to the groups config file: literatures/config/groups.json */
  groupsFile() {
    return `${this.config}/groups.json`;
  }
  /** Full path to the tags config file: literatures/config/tags.json */
  tagsFile() {
    return `${this.config}/tags.json`;
  }
  /** Full path to the views config file: literatures/config/views.json */
  viewsFile() {
    return `${this.config}/views.json`;
  }
  /** Full path to the settings config file: literatures/config/settings.json */
  settingsFile() {
    return `${this.config}/settings.json`;
  }
  /** Full path to the OCR text file for an entry: literatures/notes/{id}@ocr.md */
  ocrTextFile(id) {
    return `${this.notes}/${id}@ocr.md`;
  }
  /** Full path to the PDF index cache file: literatures/config/pdfIndex.json */
  pdfIndexFile() {
    return `${this.config}/pdfIndex.json`;
  }
};
/**
 * Reading-note file names: `{id}@notes-{n}.md` (n ≥ 1) or the legacy
 * unnumbered `{id}@notes.md` (group 2 absent). The id is captured greedily
 * so an id that itself contains "@notes" still parses.
 */
_LiteraturePaths.NOTE_FILE_RE = /^(.+)@notes(?:-([1-9]\d*))?\.md$/;
/** OCR text file names: `{id}@ocr.md`. */
_LiteraturePaths.OCR_FILE_RE = /^(.+)@ocr\.md$/;
var LiteraturePaths = _LiteraturePaths;

// src/utils/setDefaults.ts
var DEFAULT_GROUPS = [
  { id: "review", name: "Review", keywords: ["review or survey or state-of-the-art"], color: "#FF6B6B" }
];
var DEFAULT_TAGS = [
  { id: "read", name: "Read", color: "#1E90FF" },
  { id: "important", name: "Important", color: "#FFA502" },
  { id: "pending", name: "Pending", color: "#2ED573" }
];
async function ensureGroupsFile(app) {
  const paths = new LiteraturePaths();
  const filePath = paths.groupsFile();
  try {
    if (await app.vault.adapter.exists(filePath)) {
      const content = await app.vault.adapter.read(filePath);
      const data = JSON.parse(content);
      return data.groups || [];
    } else {
      await app.vault.adapter.write(filePath, JSON.stringify({ groups: DEFAULT_GROUPS }, null, 2));
      return DEFAULT_GROUPS;
    }
  } catch (e) {
    console.error("Failed to ensure groups file:", e);
    return DEFAULT_GROUPS;
  }
}
async function ensureTagsFile(app) {
  const paths = new LiteraturePaths();
  const filePath = paths.tagsFile();
  try {
    if (await app.vault.adapter.exists(filePath)) {
      const content = await app.vault.adapter.read(filePath);
      const data = JSON.parse(content);
      return data.tags || [];
    } else {
      await app.vault.adapter.write(filePath, JSON.stringify({ tags: DEFAULT_TAGS }, null, 2));
      return DEFAULT_TAGS;
    }
  } catch (e) {
    console.error("Failed to ensure tags file:", e);
    return DEFAULT_TAGS;
  }
}

// src/utils/ollamaPrompts.ts
var DEFAULT_OLLAMA_PROMPTS = [
  {
    id: "abstract",
    name: "Abstract",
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
1. **Research Objective** \u2013 What question(s) does this study address?
2. **Methodology** \u2013 What methods were used?
3. **Key Findings** \u2013 What are the main results?
4. **Strengths & Limitations** \u2013 What are the strong points and shortcomings?
5. **Relevance & Implications** \u2013 Why is this important and what are the implications for the field?`
  },
  {
    id: "introduction",
    name: "Introduction",
    content: `Please analyze the introduction section of the following academic text. Provide a structured summary in **Chinese** covering:

1. **Research Background** \u2013 What is the context and motivation?
2. **Problem Statement** \u2013 What gap or issue does the study aim to address?
3. **Research Objectives** \u2013 What specific questions or goals are stated?

Full text:
{{ocrtext}}`
  },
  {
    id: "results",
    name: "Results",
    content: `Please analyze the results section of the following academic text. Provide a structured summary in **Chinese** covering:

1. **Key Findings** \u2013 What are the main results and outcomes?
2. **Data Presentation** \u2013 What data, figures, or statistics support the findings?
3. **Statistical Significance** \u2013 Are significance levels or confidence intervals reported?

Full text:
{{ocrtext}}`
  },
  {
    id: "discussion",
    name: "Discussion",
    content: `Please analyze the discussion section of the following academic text. Provide a structured summary in **Chinese** covering:

1. **Interpretation of Results** \u2013 How do the authors interpret their findings?
2. **Limitations** \u2013 What limitations are acknowledged?
3. **Future Work** \u2013 What future research directions are suggested?
4. **Conclusions** \u2013 What conclusions are drawn?

Full text:
{{ocrtext}}`
  }
];
async function ensureOllamaPromptsFile(app) {
  const paths = new LiteraturePaths();
  const filePath = `${paths.config}/ollama.json`;
  try {
    if (await app.vault.adapter.exists(filePath)) {
      const content = await app.vault.adapter.read(filePath);
      const data = JSON.parse(content);
      return data.prompts || [];
    } else {
      await app.vault.adapter.write(
        filePath,
        JSON.stringify({ prompts: DEFAULT_OLLAMA_PROMPTS }, null, 2)
      );
      return DEFAULT_OLLAMA_PROMPTS;
    }
  } catch (e) {
    console.error("Failed to ensure ollama prompts file:", e);
    return DEFAULT_OLLAMA_PROMPTS;
  }
}
async function loadOllamaPrompts(app) {
  const paths = new LiteraturePaths();
  const filePath = `${paths.config}/ollama.json`;
  try {
    if (await app.vault.adapter.exists(filePath)) {
      const content = await app.vault.adapter.read(filePath);
      const data = JSON.parse(content);
      let prompts = data.prompts || [];
      const existingIds = new Set(prompts.map((p) => p.id));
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
          JSON.stringify({ prompts }, null, 2)
        );
      }
      return prompts;
    }
    return [];
  } catch (e) {
    console.error("Failed to load ollama prompts:", e);
    return [];
  }
}
async function getPromptById(app, id) {
  const prompts = await loadOllamaPrompts(app);
  return prompts.find((p) => p.id === id) || null;
}
async function saveOllamaPrompts(app, prompts) {
  const paths = new LiteraturePaths();
  const filePath = `${paths.config}/ollama.json`;
  try {
    await app.vault.adapter.write(
      filePath,
      JSON.stringify({ prompts }, null, 2)
    );
  } catch (e) {
    console.error("Failed to save ollama prompts:", e);
  }
}

// src/storage/LiteratureMarkdown.ts
var LiteratureMarkdown = class {
  constructor(app) {
    this.app = app;
  }
  // ── Serialization ──────────────────────────────────────────
  async entryToMarkdown(entry) {
    const frontmatterStr = `---
${JSON.stringify(entry, null, 2).replace(/"([^"]+)":/g, "$1:")}
---

`;
    return frontmatterStr;
  }
  async markdownToEntry(content) {
    const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
    let raw = {};
    if (frontmatterMatch) {
      const yamlStr = frontmatterMatch[1];
      raw = this.tryParseJsonFrontmatter(yamlStr);
      if (raw === null) {
        raw = this.tryParseYamlFrontmatter(yamlStr);
      }
      if (raw === null) {
        raw = this.tryParseLineByLine(yamlStr);
      }
    }
    return this.normalizeFrontmatter(raw);
  }
  /**
   * Parse frontmatter that uses JSON-like formatting:
   *   key: "value"
   *   key: ["item1", "item2"]
   */
  tryParseJsonFrontmatter(yamlStr) {
    try {
      const jsonStr = yamlStr.replace(/^\s*(\w+):/gm, '"$1":');
      const fixedJson = jsonStr.replace(/(?<!\\)\\([^"\\\/bfnrtu])/g, "\\\\$1");
      return JSON.parse(fixedJson);
    } catch {
      return null;
    }
  }
  /**
   * Parse native YAML frontmatter:
   *   key: value
   *   key:
   *     - item1
   *     - item2
   *   long_value: starts here
   *     continues here
   *
   * Handles the subset of YAML needed for literature entry frontmatter.
   */
  tryParseYamlFrontmatter(yaml) {
    try {
      const result = {};
      const lines = yaml.split("\n");
      let currentKey = null;
      let currentArray = null;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        if (trimmed.startsWith("- ") && currentArray) {
          currentArray.push(trimmed.slice(2).trim());
          continue;
        }
        const sepIdx = trimmed.indexOf(":");
        if (sepIdx === -1) {
          if (currentKey && !currentArray) {
            const existing = result[currentKey];
            if (typeof existing === "string") {
              result[currentKey] = existing + " " + trimmed;
            }
          }
          continue;
        }
        if (currentArray !== null && currentKey) {
          result[currentKey] = currentArray;
          currentArray = null;
        }
        const key = trimmed.slice(0, sepIdx).trim();
        let val = trimmed.slice(sepIdx + 1).trim();
        if (!val) {
          currentKey = key;
          currentArray = [];
          continue;
        }
        currentKey = key;
        currentArray = null;
        if (val.startsWith("[") && val.endsWith("]")) {
          try {
            result[key] = JSON.parse(val.replace(/'/g, '"'));
          } catch {
            result[key] = val.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter((s) => s);
          }
          continue;
        }
        val = val.replace(/^["']|["']$/g, "");
        if (/^-?\d+(\.\d+)?$/.test(val)) {
          result[key] = parseFloat(val);
          continue;
        }
        if (val === "true") {
          result[key] = true;
          continue;
        }
        if (val === "false") {
          result[key] = false;
          continue;
        }
        if (val === "null") {
          result[key] = null;
          continue;
        }
        result[key] = val;
      }
      if (currentArray !== null && currentArray.length > 0 && currentKey) {
        result[currentKey] = currentArray;
      }
      if (result.id) return result;
      return null;
    } catch {
      return null;
    }
  }
  /**
   * Minimal line-by-line fallback for files that are neither valid JSON
   * nor valid YAML frontmatter.
   */
  tryParseLineByLine(yamlStr) {
    try {
      const raw = {};
      for (const line of yamlStr.split("\n")) {
        const sepIdx = line.indexOf(":");
        if (sepIdx === -1) continue;
        const key = line.slice(0, sepIdx).trim();
        let val = line.slice(sepIdx + 1).trim();
        if (!key) continue;
        if (val.startsWith("[") && val.endsWith("]")) {
          try {
            raw[key] = JSON.parse(val.replace(/'/g, '"'));
          } catch {
            raw[key] = val.slice(1, -1).split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter((s) => s);
          }
          continue;
        }
        if (/^-?\d+(\.\d+)?$/.test(val)) {
          raw[key] = parseFloat(val);
          continue;
        }
        if (val === "true") {
          raw[key] = true;
          continue;
        }
        if (val === "false") {
          raw[key] = false;
          continue;
        }
        if (val === "null") {
          raw[key] = null;
          continue;
        }
        raw[key] = val.replace(/^["']|["']$/g, "").replace(/,$/, "");
      }
      return Object.keys(raw).length > 0 ? raw : null;
    } catch {
      return null;
    }
  }
  normalizeFrontmatter(raw) {
    const getYear = (value) => {
      if (value === null || value === void 0) return null;
      if (typeof value === "number") return value;
      const parsed = parseInt(String(value), 10);
      return isNaN(parsed) ? null : parsed;
    };
    const getStringArray = (value) => {
      if (!value) return [];
      if (Array.isArray(value)) return value.filter((v) => typeof v === "string");
      if (typeof value === "string") return [value.trim()];
      return [];
    };
    const getString = (value) => {
      if (!value) return "";
      return String(value).trim();
    };
    const getOptionalString = (value) => {
      const str = getString(value);
      return str || null;
    };
    const getRank = (value) => {
      if (value === null || value === void 0 || value === "") return void 0;
      const parsed = typeof value === "number" ? value : parseFloat(String(value));
      if (!Number.isFinite(parsed)) return void 0;
      return Math.max(0, Math.min(MAX_LITERATURE_RANK, Math.round(parsed)));
    };
    const entry = {
      id: getString(raw.id),
      title: getString(raw.title),
      authors: getStringArray(raw.authors),
      year: getYear(raw.year),
      journal: getString(raw.journal),
      journalFull: getString(raw.journalFull),
      volume: getString(raw.volume),
      issue: getString(raw.issue),
      pages: getString(raw.pages),
      doi: getOptionalString(raw.doi),
      pmid: getOptionalString(raw.pmid),
      institution: getString(raw.institution),
      issn: getString(raw.issn),
      abstract: getString(raw.abstract),
      keywords: getStringArray(raw.keywords),
      pubtype: getStringArray(raw.pubtype),
      url: getString(raw.url),
      fund: getString(raw.fund)
    };
    const rank = getRank(raw.rank);
    if (rank !== void 0) entry.rank = rank;
    return entry;
  }
  // ── File I/O (paths provided by caller) ────────────────────
  async saveLiterature(filePath, entry) {
    const content = await this.entryToMarkdown(entry);
    await this.app.vault.adapter.write(filePath, content);
  }
  async loadLiterature(filePath) {
    try {
      if (!await this.app.vault.adapter.exists(filePath)) {
        return null;
      }
      const content = await this.app.vault.adapter.read(filePath);
      const frontmatter = await this.markdownToEntry(content);
      if (!frontmatter) return null;
      return frontmatter;
    } catch (e) {
      console.error(`Failed to load literature at ${filePath}:`, e);
      return null;
    }
  }
  async deleteLiterature(filePath) {
    if (await this.app.vault.adapter.exists(filePath)) {
      await this.app.vault.delete(this.app.vault.getAbstractFileByPath(filePath));
    }
  }
  /**
   * Lightweight extraction of the fields needed for PDF legacy-pattern matching.
   * Returns null on read/parse failure (caller can skip).
   */
  async readEntryMini(filePath) {
    try {
      const content = await this.app.vault.adapter.read(filePath);
      const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
      if (!frontmatterMatch) return null;
      const yamlStr = frontmatterMatch[1];
      let raw = this.tryParseJsonFrontmatter(yamlStr);
      if (raw === null) raw = this.tryParseYamlFrontmatter(yamlStr);
      if (raw === null) raw = this.tryParseLineByLine(yamlStr);
      if (!raw) return null;
      const getYear = (v) => {
        if (v === null || v === void 0) return null;
        if (typeof v === "number") return v;
        const p = parseInt(String(v), 10);
        return isNaN(p) ? null : p;
      };
      const getAuthors = (v) => {
        if (!v) return [];
        if (Array.isArray(v)) return v.filter((x) => typeof x === "string");
        if (typeof v === "string") return [v.trim()];
        return [];
      };
      const getStr = (v) => v ? String(v).trim() : "";
      return {
        id: getStr(raw.id),
        year: getYear(raw.year),
        authors: getAuthors(raw.authors),
        pages: getStr(raw.pages)
      };
    } catch {
      return null;
    }
  }
  // ── Note content generation ────────────────────────────────
  /** Generate initial note content using a template (with {{template}} placeholders) */
  generateNoteContent(entry, template) {
    if (template) {
      return template.replace("{{title}}", entry.title).replace("{{authors}}", entry.authors.join(", ")).replace("{{year}}", entry.year?.toString() || "").replace("{{journal}}", entry.journal).replace("{{doi}}", entry.doi || "").replace("{{institution}}", entry.institution).replace("{{issn}}", entry.issn).replace("{{url}}", entry.url).replace("{{fund}}", entry.fund).replace("{{abstract}}", entry.abstract);
    }
    return "---\n---\n\n";
  }
};

// src/utils/pdfMatcher.ts
function extractFirstAuthorLastName(author) {
  if (!author) return "";
  const trimmed = author.trim();
  if (!trimmed) return "";
  if (trimmed.includes(",")) {
    return trimmed.split(",")[0].trim();
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  return parts[parts.length - 1] || "";
}
function extractFirstPage(pages) {
  if (!pages) return "";
  const firstPart = pages.split(/[-–—]/)[0].trim();
  return firstPart.replace(/[^0-9]/g, "");
}
function sanitizeForFilename(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]/gu, "");
}
function buildYearAuthorPagePattern(entry) {
  if (!entry.year || !entry.authors?.length || !entry.pages) return null;
  const year = String(entry.year);
  const firstAuthor = extractFirstAuthorLastName(entry.authors[0]);
  const firstPage = extractFirstPage(entry.pages);
  if (!year || !firstAuthor || !firstPage) return null;
  const sanitizedAuthor = sanitizeForFilename(firstAuthor);
  if (!sanitizedAuthor) return null;
  return `${year}-${sanitizedAuthor}-p${firstPage}`;
}

// src/storage/PdfIndex.ts
function toIndexKey(s) {
  return s.split(/[- _]+/).map((seg) => sanitizeForFilename(seg)).filter(Boolean).join("-").toLowerCase();
}
function buildLoosePattern(entry) {
  if (!entry.year || !entry.authors?.length || !entry.pages) return null;
  const year = String(entry.year);
  const author = extractFirstAuthorLastName(entry.authors[0]);
  const firstPage = extractFirstPage(entry.pages);
  if (!year || !author || !firstPage) return null;
  const segments = author.split(/[- ]+/).map((s) => sanitizeForFilename(s)).filter(Boolean);
  if (segments.length === 0) return null;
  return `${year}-${segments.join("-")}-p${firstPage}`;
}
function longestMatch(trie, key) {
  let node = trie;
  let best = null;
  for (let i = 0; i < key.length; i++) {
    const next = node.children.get(key[i]);
    if (!next) break;
    node = next;
    if (node.owner) best = { id: node.owner.id, key: node.owner.key, matchedLen: i + 1 };
  }
  return best;
}
var PdfIndex = class {
  constructor(app, paths) {
    /** The file ↔ entry association. Null until first load/refresh. */
    this.data = null;
    /** All known entry ids (from allEntryMeta) — trie covers the full library. */
    this.ids = [];
    /** Loaded entries — sources of legacy year-author-page patterns. */
    this.entries = [];
    /** Normalized id set — used to keep associations for entries not loaded yet. */
    this.idSet = null;
    /** Ownership map: entry id → matched PDF files (built from data.files). */
    this.byId = /* @__PURE__ */ new Map();
    /** Trie root over ids + patterns (build-time only; queries use byId). */
    this.trie = { children: /* @__PURE__ */ new Map() };
    /** Keys (lowercased patterns) shared by more than one entry. */
    this.ambiguous = /* @__PURE__ */ new Set();
    /** Whether the trie reflects the current ids + entries. */
    this.trieBuilt = false;
    /** Whether an idle refresh is already scheduled. */
    this.refreshScheduled = false;
    /** Fingerprint of the last rebuild — skips redundant rebuilds. */
    this.lastRebuildKey = "";
    /** Called after a refresh finished (association may have changed). */
    this.onRefresh = null;
    this.app = app;
    this.paths = paths;
  }
  /** Load the persisted association at startup. Missing/corrupt file → empty state. */
  async load() {
    try {
      const raw = await this.app.vault.adapter.read(this.paths.pdfIndexFile());
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.version === "number" && Array.isArray(parsed.files)) {
        this.data = {
          version: parsed.version,
          updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
          files: parsed.files.filter(
            (f) => f && typeof f.name === "string" && typeof f.entryId === "string"
          )
        };
      }
    } catch (e) {
      console.debug("[PdfIndex] no cached index (fresh or corrupt):", e);
      this.data = null;
    }
    const total = this.data?.files.length ?? 0;
    const associated = this.data?.files.filter((f) => f.entryId).length ?? 0;
    console.log(`[PdfIndex] load: ${total} files, ${associated} associated`);
    this.buildById();
  }
  /**
   * Register the full id list (from allEntryMeta). Must be called before
   * any recompute: it lets recomputeFiles keep associations for entries
   * that are not loaded (their legacy patterns are not in the trie yet).
   * The normalized idSet is built lazily (first recompute, which runs in
   * the background) so startup stays fast.
   */
  setIds(ids) {
    this.ids = ids;
    this.idSet = null;
  }
  /**
   * Set entry IDs on the index, reusing an already-scanned metadata list
   * when available to avoid a duplicate walk of the entries/ directory tree.
   *
   * Primary path: when `meta` is provided and non-empty, it is the result
   * of `ensureEntryMeta()` (which uses vault.getFiles(), in-memory), so we
   * reuse its id list directly — no extra I/O.
   *
   * Fallback: when `meta` is missing or empty (vault.getFiles() returned
   * [] during early init), independently scan the entries/ directory via
   * `_scanEntryIds()`. This is critical: an empty id list would make
   * `recomputeFiles()` treat every persisted entryId as "deleted" and wipe
   * all associations on the first background refresh.
   */
  async scanIds(meta) {
    if (meta && meta.length > 0) {
      this.setIds(meta.map((m) => m.id));
      return;
    }
    const { ids } = await this._scanEntryIds();
    this.setIds(ids);
  }
  /** Whether the loaded index has at least one file with a non-empty entryId. */
  hasAssociations() {
    return this.data?.files.some((f) => f.entryId) ?? false;
  }
  /** Build the normalized id set on first use. */
  ensureIdSet() {
    if (!this.idSet) this.idSet = new Set(this.ids.map((id) => toIndexKey(id)));
  }
  /** List all PDF filenames in the papers/ directory. */
  async listPdfFiles() {
    const papersPath = this.paths.papers;
    if (!await this.app.vault.adapter.exists(papersPath)) return [];
    const result = await this.app.vault.adapter.list(papersPath);
    return result.files.filter((f) => /\.pdf$/i.test(f)).map((f) => f.split("/").pop() || "").filter(Boolean).sort((a, b) => a.localeCompare(b));
  }
  /**
   * Independent full initialization: match ALL PDFs with ALL entries.
   *
   * This method is self-contained — it scans the `entries/` directory
   * directly to obtain the full entry ID list (filenames without `.md`
   * extension) and the `pdfs/` directory for PDF filenames. It does NOT
   * depend on `LiteratureStorage.allEntryMeta` or any cached state.
   *
   * Strategy:
   *   Phase 1 — ID-based matching (fast, covers ~99% of files):
   *     Scan `entries/{year}/{id}.md` → build trie from IDs only.
   *     Match each PDF filename against this trie. Most PDFs use the
   *     `{id}.pdf` naming scheme and resolve directly.
   *
   *   Phase 2 — Legacy pattern matching (slow, covers the remaining <1%):
   *     For PDFs that did NOT match by ID, read the entries that MIGHT
   *     match them (year-author-page pattern). Only entries matching the
   *     year prefix of unmatched PDFs are read, keeping this phase tight.
   */
  async fullInitialize(readEntry) {
    const { ids, idYearMap } = await this._scanEntryIds();
    this.ids = ids;
    this.idSet = null;
    const pdfNames = await this.listPdfFiles();
    this.data = {
      version: 0,
      updatedAt: Date.now(),
      files: pdfNames.map((name) => ({ name, entryId: "" }))
    };
    this._buildIdTrie(ids);
    const matchResults = this._matchAllPdfs();
    const matched = /* @__PURE__ */ new Set();
    for (const { name, entryId } of matchResults) {
      if (entryId) {
        matched.add(name);
        const f = this.data.files.find((x) => x.name === name);
        if (f) f.entryId = entryId;
      }
    }
    const unmatched = this.data.files.filter((f) => !matched.has(f.name));
    if (unmatched.length > 0) {
      await this._matchLegacyPattern(unmatched, ids, idYearMap, readEntry);
    }
    this.rebuildById();
    await this.save();
    this.onRefresh?.();
  }
  /** Indexed file count and how many of them are matched to an entry. */
  getStats() {
    const files = this.data?.files ?? [];
    return { files: files.length, associated: files.filter((f) => f.entryId).length };
  }
  /**
   * Scan the `entries/` directory to extract all entry IDs and their years.
   * Entry files are at `entries/{year}/{id}.md` (or `entries/_unknown/{id}.md`
   * when year is null). The filename (without `.md`) IS the entry ID.
   *
   * This is the authoritative source of entry IDs — independent of any
   * cached metadata in LiteratureStorage.
   */
  async _scanEntryIds() {
    const entriesPath = this.paths.entries;
    const ids = [];
    const idYearMap = /* @__PURE__ */ new Map();
    if (!await this.app.vault.adapter.exists(entriesPath)) {
      return { ids, idYearMap };
    }
    const yearDirs = await this.app.vault.adapter.list(entriesPath);
    for (const dirPath of yearDirs.folders) {
      const dirName = dirPath.split("/").pop() || "";
      const year = dirName === "_unknown" ? null : dirName;
      const yearFiles = await this.app.vault.adapter.list(dirPath);
      for (const filePath of yearFiles.files) {
        if (!filePath.endsWith(".md")) continue;
        const fileName = filePath.split("/").pop() || "";
        const id = fileName.replace(/\.md$/, "");
        if (!id) continue;
        ids.push(id);
        idYearMap.set(id, year);
      }
    }
    return { ids, idYearMap };
  }
  /** Phase 1 trie: only entry IDs — handles `{id}.pdf` naming. */
  _buildIdTrie(ids) {
    const trie = { children: /* @__PURE__ */ new Map() };
    const insert = (key, id) => {
      if (!key) return;
      let node = trie;
      for (const ch of key) {
        let next = node.children.get(ch);
        if (!next) {
          next = { children: /* @__PURE__ */ new Map() };
          node.children.set(ch, next);
        }
        node = next;
      }
      node.owner = { id, key };
    };
    for (const id of ids) insert(toIndexKey(id), id);
    this.trie = trie;
    this.ambiguous = /* @__PURE__ */ new Set();
    this.trieBuilt = true;
  }
  /** Match all PDFs against the current trie. Returns per-file match results. */
  _matchAllPdfs() {
    if (!this.data || !this.data.files.length) return [];
    this.ensureIdSet();
    const idSet = this.idSet;
    return this.data.files.map((f) => {
      if (f.entryId && idSet.has(toIndexKey(f.entryId))) {
        return { name: f.name, entryId: f.entryId };
      }
      const key = toIndexKey(f.name.replace(/\.pdf$/i, ""));
      const match = longestMatch(this.trie, key);
      if (!match) return { name: f.name, entryId: null };
      const remainder = key.slice(match.matchedLen);
      const isMatch = remainder.length === 0 || remainder.startsWith("-") || remainder.startsWith("_");
      return { name: f.name, entryId: isMatch ? match.id : null };
    });
  }
  /** Phase 2: For unmatched PDFs, build legacy patterns from candidate entries and retry. */
  async _matchLegacyPattern(unmatched, allIds, idYearMap, readEntry) {
    const yearPrefixes = /* @__PURE__ */ new Set();
    for (const f of unmatched) {
      const m = f.name.match(/^(\d{4})/);
      if (m) yearPrefixes.add(m[1]);
    }
    if (yearPrefixes.size === 0) return;
    const candidateIds = [];
    for (const id of allIds) {
      const year = idYearMap.get(id) ?? null;
      if (year && yearPrefixes.has(year)) {
        candidateIds.push({ id, year });
      }
    }
    if (candidateIds.length === 0) return;
    const candidates = await this._readCandidates(candidateIds, readEntry);
    const legacyTrie = this._buildLegacyTrie(candidates);
    this.data = this.data;
    for (const f of this.data.files) {
      if (f.entryId) continue;
      const key = toIndexKey(f.name.replace(/\.pdf$/i, ""));
      const match = longestMatch(legacyTrie, key);
      if (!match) continue;
      const remainder = key.slice(match.matchedLen);
      const isMatch = remainder.length === 0 || remainder.startsWith("-") || remainder.startsWith("_");
      if (isMatch) f.entryId = match.id;
    }
  }
  /** Read candidate entries concurrently for legacy pattern building. */
  async _readCandidates(candidates, readEntry) {
    const results = [];
    const batchSize = 16;
    for (let i = 0; i < candidates.length; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async ({ id, year }) => {
          try {
            const mini = await readEntry(id, year);
            if (!mini) return null;
            return {
              id: mini.id,
              pattern: this._buildPattern(mini),
              loosePattern: this._buildLoosePattern(mini)
            };
          } catch {
            return null;
          }
        })
      );
      for (const r of batchResults) {
        if (r && (r.pattern || r.loosePattern)) results.push(r);
      }
    }
    return results;
  }
  /** Build a secondary trie with legacy year-author-page patterns. */
  _buildLegacyTrie(candidates) {
    const trie = { children: /* @__PURE__ */ new Map() };
    const insert = (key, id) => {
      if (!key) return;
      let node = trie;
      for (const ch of key) {
        let next = node.children.get(ch);
        if (!next) {
          next = { children: /* @__PURE__ */ new Map() };
          node.children.set(ch, next);
        }
        node = next;
      }
      node.owner = { id, key };
    };
    for (const c of candidates) {
      if (c.pattern) insert(toIndexKey(c.pattern), c.id);
      if (c.loosePattern && c.loosePattern !== c.pattern) {
        insert(toIndexKey(c.loosePattern), c.id);
      }
    }
    return trie;
  }
  /** Build year-author-page pattern from minimal entry data. */
  _buildPattern(mini) {
    if (!mini.year || !mini.authors?.length || !mini.pages) return null;
    const year = String(mini.year);
    const firstAuthor = extractFirstAuthorLastName(mini.authors[0]);
    const firstPage = extractFirstPage(mini.pages);
    if (!year || !firstAuthor || !firstPage) return null;
    const sanitizedAuthor = sanitizeForFilename(firstAuthor);
    if (!sanitizedAuthor) return null;
    return `${year}-${sanitizedAuthor}-p${firstPage}`;
  }
  /** Build loose pattern (hyphen-preserving) for legacy filenames. */
  _buildLoosePattern(mini) {
    if (!mini.year || !mini.authors?.length || !mini.pages) return null;
    const year = String(mini.year);
    const firstAuthor = extractFirstAuthorLastName(mini.authors[0]);
    const firstPage = extractFirstPage(mini.pages);
    if (!year || !firstAuthor || !firstPage) return null;
    return `${year}-${firstAuthor}-p${firstPage}`;
  }
  /** Rebuild the byId ownership map from data.files after matching. */
  rebuildById() {
    const byId = /* @__PURE__ */ new Map();
    for (const f of this.data?.files ?? []) {
      if (!f.entryId) continue;
      const byKey = toIndexKey(f.entryId);
      let files = byId.get(byKey);
      if (!files) {
        files = [];
        byId.set(byKey, files);
      }
      files.push({
        name: f.name,
        path: `${this.paths.papers}/${f.name}`
      });
    }
    this.byId = byId;
  }
  /** Auto-save the association. Failures are silent — retried on next change. */
  async save() {
    if (!this.data) return;
    try {
      await this.app.vault.adapter.write(this.paths.pdfIndexFile(), JSON.stringify(this.data, null, 2));
    } catch (e) {
      console.debug("[PdfIndex] save failed (retried on next change):", e);
    }
  }
  /**
   * Rebuild the association after entry changes (save/update/delete).
   * When not force, skips if ids+entries unchanged. When force, reads
   * minimal data from changed entries to rebuild legacy patterns.
   *
   * This method uses a fingerprint to skip redundant rebuilds and only
   * rebuilds the legacy patterns for entries that are currently loaded.
   * For full coverage, use fullInitialize() instead.
   */
  async rebuild(ids, entries, force = false) {
    const key = `${this.data?.version ?? 0}
` + ids.join("\n") + "\n" + entries.map((e) => e.id).join("\n");
    if (!force && this.trieBuilt && key === this.lastRebuildKey) return;
    this.lastRebuildKey = key;
    this.ids = ids;
    this.idSet = null;
    this.entries = entries;
    if (!this.data) {
      const names = await this.listPdfFiles();
      this.data = {
        version: 0,
        updatedAt: Date.now(),
        files: names.map((name) => ({ name, entryId: "" }))
      };
    }
    this.buildTrie();
    this.recomputeFiles();
    void this.save();
  }
  /** Build the trie over all entry ids + legacy patterns (strict and loose). */
  buildTrie() {
    const trie = { children: /* @__PURE__ */ new Map() };
    const ambiguous = /* @__PURE__ */ new Set();
    const insert = (key, id) => {
      let node = trie;
      for (const ch of key) {
        let next = node.children.get(ch);
        if (!next) {
          next = { children: /* @__PURE__ */ new Map() };
          node.children.set(ch, next);
        }
        node = next;
      }
      if (node.owner && node.owner.id !== id) ambiguous.add(key);
      node.owner = { id, key };
    };
    for (const id of this.ids) insert(toIndexKey(id), id);
    for (const entry of this.entries) {
      const pattern = buildYearAuthorPagePattern(entry);
      if (pattern) insert(toIndexKey(pattern), entry.id);
      const loose = buildLoosePattern(entry);
      if (loose && loose !== pattern) insert(toIndexKey(loose), entry.id);
    }
    this.trie = trie;
    this.ambiguous = ambiguous;
    this.trieBuilt = true;
  }
  /** Ensure the trie exists (guards refresh before the first rebuild). */
  ensureTrie() {
    if (!this.trieBuilt) this.buildTrie();
  }
  /** O(1) lookup of the PDF files attached to an entry. */
  getFiles(id) {
    return this.byId.get(toIndexKey(id)) || [];
  }
  /** Register a callback invoked after each finished refresh. */
  setOnRefresh(cb) {
    this.onRefresh = cb;
  }
  /** Debounce vault file events, then refresh during idle time. */
  scheduleRefresh() {
    if (this.refreshScheduled) return;
    this.refreshScheduled = true;
    setTimeout(() => {
      const idle = window.requestIdleCallback?.bind(window) || ((cb) => setTimeout(cb, 200));
      idle(() => {
        this.refreshScheduled = false;
        void this.refresh();
      });
    }, 1e3);
  }
  /**
   * Register PDF files that were just written to disk outside the vault
   * adapter (the add-PDF path copies with raw `fs`, so no vault event
   * reaches `scheduleRefresh` in time). Matching the new names against the
   * existing trie and rebuilding byId makes them visible to the very next
   * `getFiles()` call — a panel re-render no longer has to wait for the
   * debounced idle refresh. Names already indexed are ignored.
   *
   * Falls back to a full `refresh()` when no index has been loaded yet.
   */
  async addFiles(names) {
    if (!this.data) {
      await this.refresh();
      return;
    }
    const known = new Set(this.data.files.map((f) => f.name));
    const added = names.filter((n) => n && !known.has(n));
    if (added.length === 0) return;
    this.ensureTrie();
    this.data = {
      version: this.data.version + 1,
      updatedAt: Date.now(),
      files: [...this.data.files, ...added.map((name) => ({ name, entryId: "" }))]
    };
    this.recomputeFiles();
    await this.save();
    this.onRefresh?.();
  }
  /**
   * Re-list pdfs/, recompute the association for every file and auto-save.
   * The trie must be built (rebuild) before the first refresh — the storage
   * init order guarantees it (load → loadLatestEntries → rebuild).
   */
  async refresh() {
    try {
      this.ensureTrie();
      const papersPath = this.paths.papers;
      let names;
      if (!await this.app.vault.adapter.exists(papersPath)) {
        names = [];
      } else {
        const result = await this.app.vault.adapter.list(papersPath);
        names = result.files.filter((f) => /\.pdf$/i.test(f)).map((f) => f.split("/").pop() || "").filter(Boolean).sort((a, b) => a.localeCompare(b));
      }
      const existing = new Map((this.data?.files ?? []).map((f) => [f.name, f]));
      this.data = {
        version: (this.data?.version ?? 0) + 1,
        updatedAt: Date.now(),
        files: names.map((name) => existing.get(name) ?? { name, entryId: "" })
      };
      this.recomputeFiles();
      await this.save();
      this.onRefresh?.();
    } catch (e) {
      console.error("[PdfIndex] refresh failed:", e);
    }
  }
  /**
   * Recompute the entry association for every file from the trie, then
   * refresh byId.
   *
   * Keep-on-miss policy: a file whose trie lookup fails KEEPS its persisted
   * entryId as long as that entry still exists (idSet has it). This is what
   * makes startup cheap and safe — with only the latest 200 entries loaded,
   * the trie lacks most legacy patterns, so a full overwrite would wipe the
   * associations of unloaded entries on every launch. Full recomputation
   * still happens when the whole library is loaded (ensureFullLoaded).
   */
  recomputeFiles() {
    if (!this.data) return;
    this.ensureTrie();
    this.ensureIdSet();
    const idSet = this.idSet;
    const files = this.data.files.map((f) => {
      if (f.entryId && idSet.size > 0 && !idSet.has(toIndexKey(f.entryId))) {
        return { ...f, entryId: "" };
      }
      const key = toIndexKey(f.name.replace(/\.pdf$/i, ""));
      const match = longestMatch(this.trie, key);
      if (!match) return f;
      const remainder = key.slice(match.matchedLen);
      const isMatch = remainder.length === 0 || remainder.startsWith("-") || remainder.startsWith("_");
      return isMatch ? { name: f.name, entryId: match.id } : f;
    });
    this.data = { ...this.data, files };
    this.buildById();
  }
  /** Rebuild the byId ownership map from the persisted associations. */
  buildById() {
    const ambiguous = this.trieBuilt ? this.ambiguous : null;
    const byId = /* @__PURE__ */ new Map();
    for (const f of this.data?.files ?? []) {
      if (!f.entryId) continue;
      const byKey = toIndexKey(f.entryId);
      let files = byId.get(byKey);
      if (!files) {
        files = [];
        byId.set(byKey, files);
      }
      files.push({
        name: f.name,
        path: `${this.paths.papers}/${f.name}`,
        ambiguous: ambiguous?.has(byKey) || void 0
      });
    }
    this.byId = byId;
  }
};

// src/storage/RipgrepSearcher.ts
var import_child_process = require("child_process");
var import_os = require("os");
function toRgPattern(keyword) {
  const normalized = normalizeRegexQuantifierSpaces(normalizeQueryBackslashes(keyword));
  if (isRegexKeyword(normalized)) {
    try {
      new RegExp(normalized);
      return normalized;
    } catch {
    }
  }
  return escapeLiteralKeyword(normalized);
}
var RipgrepSearcher = class {
  constructor(configuredPath) {
    this.rgPath = null;
    this.detectRgPath(configuredPath);
  }
  detectRgPath(configuredPath) {
    if (configuredPath && configuredPath.trim()) {
      this.rgPath = configuredPath.trim();
      return;
    }
    this.rgPath = (0, import_os.platform)() === "win32" ? "rg.exe" : "rg";
  }
  setRgPath(path2) {
    this.rgPath = path2.trim() || null;
  }
  async isAvailable() {
    if (!this.rgPath) {
      console.debug("[RipgrepSearcher] isAvailable: rgPath is null, returning false");
      return false;
    }
    const rg = this.rgPath;
    return new Promise((resolve) => {
      const process2 = (0, import_child_process.spawn)(rg, ["--version"], {
        stdio: ["ignore", "ignore", "ignore"]
      });
      process2.on("close", (code) => {
        const available = code === 0;
        console.debug(`[RipgrepSearcher] isAvailable: rg="${rg}", exitCode=${code}, available=${available}`);
        resolve(available);
      });
      process2.on("error", (err) => {
        console.debug(`[RipgrepSearcher] isAvailable: rg="${rg}" error: ${err.message}`);
        resolve(false);
      });
    });
  }
  async searchFiles(keywords, directory, options) {
    if (!this.rgPath || keywords.length === 0) {
      console.debug(`[RipgrepSearcher] searchFiles: skipped (rgPath=${this.rgPath}, keywords=${JSON.stringify(keywords)})`);
      return [];
    }
    const rg = this.rgPath;
    const args = [];
    for (const kw of keywords) {
      args.push("-e", toRgPattern(kw));
    }
    if (options?.caseInsensitive !== false) {
      args.push("-i");
    }
    args.push("--glob=" + (options?.glob ?? "*.md"), "--files-with-matches", "--no-messages");
    console.debug(`[RipgrepSearcher] searchFiles: spawning rg ${args.join(" ")} in cwd="${directory}"`);
    return new Promise((resolve) => {
      const process2 = (0, import_child_process.spawn)(rg, args, {
        cwd: directory,
        stdio: ["ignore", "pipe", "pipe"]
        // close stdin, capture stdout/stderr
      });
      let stdout = "";
      let stderr = "";
      process2.stdout.on("data", (data) => {
        stdout += data.toString();
      });
      process2.stderr.on("data", (data) => {
        stderr += data.toString();
      });
      const timeout = setTimeout(() => {
        console.warn(`[RipgrepSearcher] searchFiles: rg timed out (30s), killing process. stderr: "${stderr.trim()}"`);
        process2.kill();
        resolve([]);
      }, 3e4);
      process2.on("close", (code) => {
        clearTimeout(timeout);
        const files = stdout.trim().split("\n").filter((f) => f.trim());
        console.debug(`[RipgrepSearcher] searchFiles: rg exited code=${code}, matched ${files.length} files. stderr: "${stderr.trim()}"`);
        resolve(files);
      });
      process2.on("error", (err) => {
        clearTimeout(timeout);
        console.debug(`[RipgrepSearcher] searchFiles: rg error: ${err.message}. stderr: "${stderr.trim()}"`);
        resolve([]);
      });
    });
  }
  async searchWithContext(query, directory, maxResults = 50) {
    if (!this.rgPath || !query.trim()) return [];
    const rg = this.rgPath;
    const args = [
      "-e",
      toRgPattern(query.trim()),
      "-i",
      "--glob=*.md",
      "--line-number",
      "--max-count=" + maxResults.toString(),
      "--no-messages"
    ];
    console.debug(`[RipgrepSearcher] searchWithContext: spawning rg ${args.join(" ")} in cwd="${directory}"`);
    return new Promise((resolve) => {
      const process2 = (0, import_child_process.spawn)(rg, args, {
        cwd: directory,
        stdio: ["ignore", "pipe", "pipe"]
      });
      let stdout = "";
      let stderr = "";
      process2.stdout.on("data", (data) => {
        stdout += data.toString();
      });
      process2.stderr.on("data", (data) => {
        stderr += data.toString();
      });
      const timeout = setTimeout(() => {
        console.warn(`[RipgrepSearcher] searchWithContext: rg timed out (30s), killing process. stderr: "${stderr.trim()}"`);
        process2.kill();
        resolve([]);
      }, 3e4);
      process2.on("close", () => {
        clearTimeout(timeout);
        const results = [];
        const lines = stdout.trim().split("\n");
        for (const line of lines) {
          const match = line.match(/^(.*?):(\d+):(.*)$/);
          if (match) {
            results.push({
              file: match[1],
              line: parseInt(match[2], 10),
              content: match[3]
            });
          }
        }
        console.debug(`[RipgrepSearcher] searchWithContext: rg matched ${results.length} results. stderr: "${stderr.trim()}"`);
        resolve(results);
      });
      process2.on("error", () => {
        clearTimeout(timeout);
        resolve([]);
      });
    });
  }
};

// src/storage/LiteratureStorage.ts
var _LiteratureStorage = class _LiteratureStorage {
  constructor(app, settings) {
    /**
     * Centralized vault-relative path definitions.
     * Used internally by this class and exposed publicly so view/modal
     * components can reference paths directly.
     */
    this.paths = new LiteraturePaths();
    /**
     * Reverse group-match index: groupId → set of matching entry ids.
     * Top-level groups are indexed with their own keywords; sub-groups are
     * indexed by child.id but built with effective keywords (parent + child).
     * Built asynchronously (forcing rg when any keyword contains regex), and
     * queried synchronously by getMatchedGroupsSync/getDisplayGroups so the
     * table sort comparator can stay synchronous. Null until first build.
     */
    this.groupMatchIndex = null;
    this.groupIndexDirty = true;
    this.groupIndexPromise = null;
    /** Bumped whenever group definitions change, so an in-flight build drops its result. */
    this.groupIndexGeneration = 0;
    /**
     * Cached note/data/ocr id sets derived from vault.getFiles().
     * Invalidated on any vault file change under literatures/.
     */
    this.attachmentMetaCache = null;
    /**
     * Baseline mtimes of entries at the start of this Obsidian run, for the
     * "New / Modified" pseudo-group. An entry counts as new/modified when its
     * id was not in the baseline (new file) or its mtime differs from the
     * baseline. The map lives on `window` so a plugin reload during the same
     * Obsidian run keeps the original baseline; an app restart starts fresh.
     * (Comparing to a captured snapshot avoids depending on the unit/clock of
     * `TFile.stat.mtime` and on whether vault events fire at startup.)
     */
    this.sessionBaseline = null;
    /** Entry ids written by the plugin in this session (in-memory). */
    this.sessionModifiedIds = /* @__PURE__ */ new Set();
    // ── PDF-index rebuild batching ─────────────────────────────
    // A full rebuild (trie over all ids + recompute over all PDFs + disk
    // save) per mutation is wasteful for batch operations (BibTeX/PubMed
    // import, batch delete). Mutations inside withPdfRebuildBatch only set a
    // pending flag; the index rebuilds exactly once when the outermost batch
    // completes. Mutations outside any batch keep the immediate rebuild.
    this.pdfRebuildDepth = 0;
    this.pdfRebuildNeeded = false;
    this.pdfRebuildForce = false;
    /** Subscribers notified after a PdfIndex refresh (association may have changed). */
    this.pdfIndexListeners = [];
    /** mtime snapshot of the latest load — skips redundant reloads on re-render. */
    this.latestMtime = /* @__PURE__ */ new Map();
    this.app = app;
    this.settings = settings;
    this.literature = [];
    this.allEntryMeta = [];
    this.metaMap = /* @__PURE__ */ new Map();
    this.isFullLoaded = false;
    this.groups = [];
    this.tags = [];
    this.markdown = new LiteratureMarkdown(app);
    this.rgSearcher = new RipgrepSearcher(settings.rgPath);
    this.groupEntriesCache = /* @__PURE__ */ new Map();
    this.groupEntryCache = /* @__PURE__ */ new Map();
    this.searchCache = /* @__PURE__ */ new Map();
    this.pdfIndex = new PdfIndex(app, this.paths);
  }
  getSessionBaseline() {
    if (this.sessionBaseline) return this.sessionBaseline;
    const canCapture = this.allEntryMeta.length > 0 && this.allEntryMeta.every((m) => typeof m.mtime === "number" && m.mtime > 0);
    let g = null;
    try {
      g = typeof window !== "undefined" ? window : null;
    } catch {
      g = null;
    }
    if (g) {
      const stored = g[_LiteratureStorage.SESSION_BASELINE_KEY];
      if (stored && typeof stored === "object") {
        this.sessionBaseline = stored;
        return this.sessionBaseline;
      }
      if (!canCapture) return null;
      const base2 = {};
      for (const m of this.allEntryMeta) base2[m.id] = m.mtime;
      g[_LiteratureStorage.SESSION_BASELINE_KEY] = base2;
      this.sessionBaseline = base2;
      return base2;
    }
    if (!canCapture) return null;
    const base = {};
    for (const m of this.allEntryMeta) base[m.id] = m.mtime;
    this.sessionBaseline = base;
    return base;
  }
  async init() {
    await this.loadGroups();
    await this.loadTags();
    await this.ensureOllamaPrompts();
    await this.ensureDirectories();
    await this.ensureEntryMeta();
    this.getSessionBaseline();
    const readEntryMini = async (id, year) => {
      return this.markdown.readEntryMini(this.paths.entryFile(year, id));
    };
    const indexExists = await this.app.vault.adapter.exists(this.paths.pdfIndexFile());
    if (indexExists) {
      await this.pdfIndex.load();
      if (this.pdfIndex.hasAssociations()) {
        await this.pdfIndex.scanIds(this.allEntryMeta);
      } else {
        console.log("[Literature] pdfIndex.json has no associations \u2014 regenerating");
        await this.pdfIndex.fullInitialize(readEntryMini);
      }
    } else {
      await this.pdfIndex.fullInitialize(readEntryMini);
    }
    await this.loadLiteratureFromEntries();
    void this.pdfIndex.scheduleRefresh();
  }
  /**
   * Rebuild the PDF ownership index from the full id list + loaded entries.
   * `force` bypasses the dedup fingerprint — used when entry *content*
   * changed (save/update/delete) so legacy patterns refresh even if the
   * id set is unchanged.
   */
  async rebuildPdfIndex(force = false) {
    await this.pdfIndex.rebuild(this.allEntryMeta.map((m) => m.id), this.literature, force);
  }
  /**
   * Manually rebuild `config/pdfIndex.json` from disk (toolbar 🔄 button).
   *
   * Uses the authoritative full scan (entries/ + pdfs/ via
   * `fullInitialize`) — the same path taken when the index is missing.
   * Unlike the debounced idle refresh, whose trie only knows the loaded
   * entries, this recovers legacy year-author-page matches for the whole
   * library. Also notifies PdfIndex listeners, so attachment columns and
   * the detail panel re-render from the new association.
   *
   * @returns indexed file count and how many are matched to an entry
   */
  async updatePdfIndex() {
    const readEntryMini = async (id, year) => {
      return this.markdown.readEntryMini(this.paths.entryFile(year, id));
    };
    await this.pdfIndex.fullInitialize(readEntryMini);
    return this.pdfIndex.getStats();
  }
  /**
   * Wrap a burst of entry mutations (batch import / batch delete) so the
   * PDF index rebuilds exactly once when the batch completes, instead of
   * once per mutation. Nested batches are supported; the outermost batch
   * performs the single rebuild.
   */
  async withPdfRebuildBatch(fn) {
    this.pdfRebuildDepth++;
    try {
      return await fn();
    } finally {
      this.pdfRebuildDepth--;
      if (this.pdfRebuildDepth === 0 && this.pdfRebuildNeeded) {
        this.pdfRebuildNeeded = false;
        const force = this.pdfRebuildForce;
        this.pdfRebuildForce = false;
        await this.rebuildPdfIndex(force);
      }
    }
  }
  /** Request a PDF-index rebuild; coalesced while inside a mutation batch. */
  async requestPdfIndexRebuild(force) {
    if (this.pdfRebuildDepth > 0) {
      this.pdfRebuildNeeded = true;
      this.pdfRebuildForce = this.pdfRebuildForce || force;
      return;
    }
    await this.rebuildPdfIndex(force);
  }
  /** Rebuild the O(1) lookup map from the allEntryMeta array. */
  rebuildMetaMap() {
    this.metaMap.clear();
    for (const m of this.allEntryMeta) {
      this.metaMap.set(m.id, { year: m.year, mtime: m.mtime });
    }
  }
  /** O(1) lookup of entry metadata by id. */
  getEntryMetaById(id) {
    return this.metaMap.get(id);
  }
  async _withConcurrency(tasks, concurrency) {
    const results = new Array(tasks.length);
    let cursor = 0;
    const next = async () => {
      const i = cursor++;
      if (i >= tasks.length) return;
      try {
        results[i] = await tasks[i]();
      } catch (e) {
        console.error(`[Literature] Concurrent task ${i} failed:`, e);
      }
      return next();
    };
    const workers = Array.from(
      { length: Math.min(concurrency, tasks.length) },
      () => next()
    );
    await Promise.all(workers);
    return results;
  }
  /**
   * Vault file events (registered in main.ts): invalidate attachment caches
   * and schedule an idle refresh when a PDF under literatures/pdfs/ changes.
   */
  onVaultFileChanged(path2) {
    this.attachmentMetaCache = null;
    if (path2.startsWith(this.paths.papers + "/")) {
      this.pdfIndex.scheduleRefresh();
    }
  }
  /** Remember an entry id as changed during this session ("New / Modified" group). */
  markSessionModified(id) {
    if (id) this.sessionModifiedIds.add(id);
  }
  /**
   * Entries imported or modified since this Obsidian run started: ids not in
   * the session baseline (new files), entries whose mtime differs from the
   * baseline (edited on disk or by the plugin), and ids the plugin wrote in
   * this session (add/update/star). Sorted by mtime, newest first.
   */
  async getSessionModifiedEntries() {
    await this.ensureEntryMeta();
    const base = this.getSessionBaseline();
    const metas = this.allEntryMeta.filter((m) => this.sessionModifiedIds.has(m.id) || base !== null && (base[m.id] === void 0 || base[m.id] !== m.mtime)).sort((a, b) => b.mtime - a.mtime);
    if (metas.length === 0) return [];
    const tasks = metas.map((meta) => async () => {
      const cached = this.literature.find((l) => l.id === meta.id) || this.groupEntryCache.get(meta.id);
      if (cached) return cached;
      try {
        const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, meta.id));
        if (entry) this.cacheGroupEntry(meta.id, entry);
        return entry;
      } catch (e) {
        console.error(`[Literature] Failed to load modified entry ${meta.id}:`, e);
        return null;
      }
    });
    const raw = await this._withConcurrency(tasks, _LiteratureStorage.LOAD_CONCURRENCY);
    return raw.filter((e) => e !== null && this.isValidLiteratureEntry(e));
  }
  /** Access the PDF index (used by main.ts for event registration decisions). */
  getPdfIndex() {
    return this.pdfIndex;
  }
  /** Whether the group-match index is missing or stale (needs a rebuild). */
  isGroupIndexStale() {
    return this.groupIndexDirty || !this.groupMatchIndex;
  }
  /** Cache a group-matched entry (bounded: cleared wholesale when too large). */
  cacheGroupEntry(id, entry) {
    if (this.groupEntryCache.size > 8e3) this.groupEntryCache.clear();
    this.groupEntryCache.set(id, entry);
  }
  /** Remove one entry (by id) from a cached entry array. */
  removeFromArray(arr, id) {
    const idx = arr.findIndex((e) => e.id === id);
    if (idx !== -1) arr.splice(idx, 1);
  }
  /**
   * Incrementally refresh group/search caches for ONE entry whose content
   * or membership changed (added or updated). Evaluates the entry against
   * every cached group and every cached search query IN MEMORY — no rg, no
   * full rebuild. The entry must already be present in this.literature.
   *
   * groupMatchIndex is updated only when it is fresh; a missing or dirty
   * index (e.g. after group-definition changes) is rebuilt wholesale by the
   * usual background path and must not be half-updated here.
   */
  updateCachesForEntry(entry) {
    if (this.groupMatchIndex && !this.groupIndexDirty) {
      for (const group of this.groups) {
        const effective = this.getEffectiveGroup(group.id);
        if (!effective) continue;
        const idSet = this.groupMatchIndex.get(group.id);
        if (!idSet) continue;
        if (matchGroups(entry, [effective]).length > 0) {
          idSet.add(entry.id);
        } else {
          idSet.delete(entry.id);
        }
      }
    }
    for (const [gid, arr] of this.groupEntriesCache) {
      const effective = this.getEffectiveGroup(gid);
      if (!effective) continue;
      this.removeFromArray(arr, entry.id);
      if (matchGroups(entry, [effective]).length > 0) {
        arr.push(entry);
      }
    }
    for (const [key, arr] of this.searchCache) {
      const sep = key.indexOf(":");
      const scope = sep === -1 ? "all" : key.slice(0, sep);
      const query = sep === -1 ? key : key.slice(sep + 1);
      if (detectLiteratureId(query)) continue;
      this.removeFromArray(arr, entry.id);
      const node = parseQuery(query);
      if (node && evaluateScopedQuery(node, entry, scope)) {
        arr.push(entry);
      }
    }
  }
  /** Remove one entry id from every group/search cache (deletion path). */
  removeEntryFromCaches(id) {
    if (this.groupMatchIndex) {
      for (const idSet of this.groupMatchIndex.values()) {
        idSet.delete(id);
      }
    }
    for (const arr of this.groupEntriesCache.values()) {
      this.removeFromArray(arr, id);
    }
    for (const arr of this.searchCache.values()) {
      this.removeFromArray(arr, id);
    }
  }
  onPdfIndexUpdated(cb) {
    if (this.pdfIndexListeners.length === 0) {
      this.pdfIndex.setOnRefresh(() => {
        for (const l of this.pdfIndexListeners) l();
      });
    }
    this.pdfIndexListeners.push(cb);
  }
  async ensureOllamaPrompts() {
    try {
      await ensureOllamaPromptsFile(this.app);
    } catch (e) {
      console.error("Failed to ensure ollama prompts:", e);
    }
  }
  getRootPath() {
    return this.app.vault.getRoot().path;
  }
  getPapersPath() {
    return this.paths.papers;
  }
  getNotesPath() {
    return this.paths.notes;
  }
  getEntriesPath() {
    return this.paths.entries;
  }
  getEntryPath(year, id) {
    return this.paths.entryFile(year, id);
  }
  getDataPath() {
    return this.paths.data;
  }
  getConfigPath() {
    return this.paths.config;
  }
  async ensureDirectories() {
    const dirs = [
      this.getPapersPath(),
      this.getEntriesPath(),
      this.getNotesPath(),
      this.getDataPath(),
      this.getConfigPath()
    ];
    for (const dir of dirs) {
      if (!await this.app.vault.adapter.exists(dir)) {
        await this.app.vault.createFolder(dir);
      }
    }
  }
  // ── Entry metadata & lazy loading ────────────────────────────────
  /**
   * Refresh lightweight metadata (ID + year + mtime) for ALL entry files using
   * vault.getFiles() — no disk I/O since Obsidian caches file stats.
   *
   * Expects entry files at entries/{year}/{id}.md (entries/_unknown/{id}.md when year is null).
   */
  refreshAllEntryMeta() {
    const entriesPath = this.getEntriesPath().replace(/^\/+/, "") + "/";
    const entryFiles = this.app.vault.getFiles().filter(
      (f) => f.path.startsWith(entriesPath) && f.path.endsWith(".md")
    );
    const localMetaMap = /* @__PURE__ */ new Map();
    for (const f of entryFiles) {
      const parts = f.path.slice(entriesPath.length).split("/");
      if (parts.length !== 2) continue;
      const id = parts[1].replace(".md", "");
      if (!id) continue;
      const yearStr = parts[0];
      const year = yearStr === "_unknown" ? null : yearStr;
      const mtime = f.stat?.mtime || 0;
      const existing = localMetaMap.get(id);
      if (existing === void 0 || mtime > existing.mtime) {
        localMetaMap.set(id, { year, mtime });
      }
    }
    this.allEntryMeta = Array.from(localMetaMap.entries()).map(([id, { year, mtime }]) => ({ id, year, mtime }));
    this.metaMap = localMetaMap;
  }
  /**
   * Fallback: list entry files via vault.adapter (slower but always available).
   * Used when vault.getFiles() returns nothing unexpected at init time.
   *
   * `adapter.list()` is non-recursive, so we must list each year subdirectory
   * separately. Returns absolute paths in `entries/{year}/{id}.md` form.
   */
  async _listEntryFilesAdapter() {
    try {
      const entriesPath = this.getEntriesPath();
      if (!await this.app.vault.adapter.exists(entriesPath)) return [];
      const result = [];
      const yearDirs = await this.app.vault.adapter.list(entriesPath);
      for (const dirPath of yearDirs.folders) {
        const yearFiles = await this.app.vault.adapter.list(dirPath);
        for (const f of yearFiles.files) {
          if (f.endsWith(".md")) result.push(f);
        }
      }
      return result;
    } catch {
      return [];
    }
  }
  /** Ensure allEntryMeta is populated — uses vault.getFiles() first, falls back to adapter. */
  async ensureEntryMeta() {
    if (this.allEntryMeta.length > 0) return;
    this.refreshAllEntryMeta();
    if (this.allEntryMeta.length === 0) {
      const files = await this._listEntryFilesAdapter();
      if (files.length > 0) {
        const localMetaMap = /* @__PURE__ */ new Map();
        for (const f of files) {
          const parts = f.split("/");
          const id = parts.pop()?.replace(".md", "") || "";
          if (!id) continue;
          const yearStr = parts.pop() || "";
          const year = yearStr === "_unknown" ? null : yearStr;
          if (!localMetaMap.has(id)) {
            localMetaMap.set(id, { year, mtime: 0 });
          }
        }
        this.allEntryMeta = Array.from(localMetaMap.entries()).map(([id, { year, mtime }]) => ({ id, year, mtime }));
        this.metaMap = localMetaMap;
      }
    }
  }
  /** Reload a single entry from disk and update it in-place in the literature array */
  async reloadEntry(id) {
    const meta = this.getEntryMetaById(id);
    if (!meta) return null;
    const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
    if (!entry) return null;
    const idx = this.literature.findIndex((l) => l.id === id);
    if (idx !== -1) {
      this.literature[idx] = entry;
    } else {
      this.literature.push(entry);
    }
    this.groupEntryCache.set(id, entry);
    return entry;
  }
  /** Total number of entry files on disk */
  getTotalCount() {
    return this.allEntryMeta.length;
  }
  /** Load a specific set of entry IDs into memory (replaces literature[], deduplicates). */
  async _loadByIds(metas) {
    const uniqueMetas = [];
    const seen = /* @__PURE__ */ new Set();
    for (const m of metas) {
      if (!m.id || seen.has(m.id)) continue;
      seen.add(m.id);
      uniqueMetas.push(m);
    }
    if (uniqueMetas.length === 0) {
      this.literature = [];
      return;
    }
    const tasks = uniqueMetas.map((meta) => async () => {
      try {
        const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, meta.id));
        if (!entry) return null;
        if (!this.isValidLiteratureEntry(entry)) {
          console.warn(`[Literature] Skipping entry ${meta.id}: missing required fields`);
          return null;
        }
        this.groupEntryCache.set(meta.id, entry);
        return entry;
      } catch (e) {
        console.error(`[Literature] Failed to load entry ${meta.id}:`, e);
        return null;
      }
    });
    const raw = await this._withConcurrency(tasks, _LiteratureStorage.LOAD_CONCURRENCY);
    this.literature = raw.filter((e) => e !== null);
  }
  isValidLiteratureEntry(entry) {
    return entry.title.trim() !== "" && entry.authors.length > 0 && entry.year !== null && entry.year !== void 0 && typeof entry.journal === "string" && typeof entry.abstract === "string";
  }
  /** Load the latest `count` entries by file modification time. */
  async loadLatestEntries(count) {
    await this.ensureEntryMeta();
    const sorted = [...this.allEntryMeta].sort((a, b) => b.mtime - a.mtime);
    const metas = sorted.slice(0, count);
    if (this.literature.length === metas.length && metas.every((m) => this.latestMtime.get(m.id) === m.mtime)) {
      this.isFullLoaded = false;
      return;
    }
    console.log(`[Literature] Loading latest ${metas.length} entries (of ${this.allEntryMeta.length} total)`);
    await this._loadByIds(metas.map((m) => ({ id: m.id, year: m.year })));
    this.latestMtime = new Map(metas.map((m) => [m.id, m.mtime]));
    this.isFullLoaded = false;
  }
  /**
   * Ensure ALL entries are loaded into literature[].
   * Called lazily when group matching or other operations need the full set.
   */
  async ensureFullLoaded() {
    if (this.isFullLoaded) return;
    await this.ensureEntryMeta();
    const metas = this.allEntryMeta.map((e) => ({ id: e.id, year: e.year }));
    console.log(`[Literature] Loading ALL ${metas.length} entries (was partial)`);
    await this._loadByIds(metas);
    this.isFullLoaded = true;
    await this.rebuildPdfIndex();
  }
  /** Rebuild the in-memory literature list — now loads only the latest 200 (full set is lazy). */
  async loadLiteratureFromEntries() {
    try {
      const entriesPath = this.getEntriesPath();
      if (!await this.app.vault.adapter.exists(entriesPath)) return;
      await this.ensureEntryMeta();
      const totalCount = this.allEntryMeta.length;
      console.log(`[Literature] Found ${totalCount} entry files`);
      if (totalCount === 0) {
        this.literature = [];
        this.isFullLoaded = false;
        return;
      }
      await this.loadLatestEntries(200);
    } catch (e) {
      console.error("[Literature] Failed to scan entries directory:", e);
      this.literature = [];
      this.isFullLoaded = false;
    }
  }
  getGroupsFilePath() {
    return this.paths.groupsFile();
  }
  getTagsFilePath() {
    return this.paths.tagsFile();
  }
  getViewsFilePath() {
    return this.paths.viewsFile();
  }
  getSettingsFilePath() {
    return this.paths.settingsFile();
  }
  async loadGroups() {
    try {
      this.groups = await ensureGroupsFile(this.app);
      await this.repairGroups();
    } catch (e) {
      console.error("Failed to load groups:", e);
      this.groups = [];
    }
  }
  async saveGroups() {
    this.groupEntriesCache.clear();
    this.groupMatchIndex = null;
    this.groupIndexDirty = true;
    this.groupIndexGeneration++;
    this.searchCache.clear();
    try {
      const filePath = this.getGroupsFilePath();
      await this.app.vault.adapter.write(filePath, JSON.stringify({ groups: this.groups }, null, 2));
    } catch (e) {
      console.error("Failed to save groups:", e);
    }
  }
  async loadTags() {
    try {
      this.tags = await ensureTagsFile(this.app);
    } catch (e) {
      console.error("Failed to load tags:", e);
      this.tags = [];
    }
  }
  async saveTags() {
    try {
      const filePath = this.getTagsFilePath();
      await this.app.vault.adapter.write(filePath, JSON.stringify({ tags: this.tags }, null, 2));
    } catch (e) {
      console.error("Failed to save tags:", e);
    }
  }
  async addLiterature(entry) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = generateId(
      entry.authors || [],
      entry.year || null,
      entry.doi || null,
      entry.pmid || null,
      entry.pages || ""
    );
    const literature = {
      id,
      title: entry.title || "",
      authors: entry.authors || [],
      year: entry.year || null,
      journal: entry.journal || "",
      journalFull: entry.journalFull || "",
      volume: entry.volume || "",
      issue: entry.issue || "",
      pages: entry.pages || "",
      doi: entry.doi || null,
      pmid: entry.pmid || null,
      institution: entry.institution || "",
      issn: entry.issn || "",
      abstract: entry.abstract || "",
      keywords: entry.keywords || [],
      pubtype: entry.pubtype || [],
      url: entry.url || "",
      fund: entry.fund || ""
    };
    this.literature.push(literature);
    const yearDir = this.paths.entryYearDir(literature.year);
    if (!await this.app.vault.adapter.exists(yearDir)) {
      await this.app.vault.createFolder(yearDir);
    }
    const yearStr = literature.year?.toString() ?? null;
    const mtime = Date.now();
    this.allEntryMeta.push({ id, year: yearStr, mtime });
    this.metaMap.set(id, { year: yearStr, mtime });
    this.markSessionModified(id);
    this.groupEntryCache.set(id, literature);
    this.updateCachesForEntry(literature);
    await this.markdown.saveLiterature(this.paths.entryFile(literature.year, id), literature);
    await this.requestPdfIndexRebuild(true);
    return literature;
  }
  async updateLiterature(id, updates) {
    const index = this.literature.findIndex((l) => l.id === id);
    if (index === -1) return null;
    const oldEntry = this.literature[index];
    const oldYear = oldEntry.year;
    this.markSessionModified(id);
    this.literature[index] = {
      ...oldEntry,
      ...updates
    };
    const newEntry = this.literature[index];
    const newYear = newEntry.year;
    if (oldYear !== newYear) {
      const newYearDir = this.paths.entryYearDir(newYear);
      if (!await this.app.vault.adapter.exists(newYearDir)) {
        await this.app.vault.createFolder(newYearDir);
      }
      await this.markdown.deleteLiterature(this.paths.entryFile(oldYear, id));
      const newYearStr = newEntry.year?.toString() ?? null;
      const meta = this.getEntryMetaById(id);
      if (meta) meta.year = newYearStr;
      const arrIdx = this.allEntryMeta.findIndex((m) => m.id === id);
      if (arrIdx !== -1) this.allEntryMeta[arrIdx].year = newYearStr;
    }
    this.groupEntryCache.set(id, newEntry);
    this.updateCachesForEntry(newEntry);
    await this.markdown.saveLiterature(this.paths.entryFile(newYear, id), newEntry);
    await this.requestPdfIndexRebuild(true);
    return newEntry;
  }
  /**
   * Persist the star rank (0–5) of one entry, mutating it in place.
   *
   * Deliberately leaner than updateLiterature: the star widget writes on
   * every click, while rank affects neither the entry path, the group
   * matching nor the PDF index — those extra passes would be pure
   * overhead. Mutating in place (rather than replacing the object) is what
   * lets the view and the table — which hold references to this very
   * object — show the new stars without a re-render.
   */
  async setRank(id, rank) {
    const entry = this.literature.find((l) => l.id === id) ?? await this.reloadEntry(id);
    if (!entry) return null;
    entry.rank = Math.max(0, Math.min(MAX_LITERATURE_RANK, Math.round(rank)));
    this.markSessionModified(id);
    this.groupEntryCache.set(id, entry);
    await this.markdown.saveLiterature(this.paths.entryFile(entry.year, id), entry);
    return entry;
  }
  async deleteLiterature(id) {
    let entry = this.literature.find((l) => l.id === id);
    if (!entry) {
      const meta = this.getEntryMetaById(id);
      if (!meta) return false;
      const loaded = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
      if (!loaded) return false;
      entry = loaded;
    }
    const pdfFiles = await this.getPdfFiles(id, entry);
    if (pdfFiles.length > 0) {
      return false;
    }
    const dataFiles = await this.getDataFolderFiles(id);
    if (dataFiles.length > 0) {
      return false;
    }
    const idx = this.literature.findIndex((l) => l.id === id);
    if (idx !== -1) {
      this.literature.splice(idx, 1);
    }
    this.allEntryMeta = this.allEntryMeta.filter((m) => m.id !== id);
    this.sessionModifiedIds.delete(id);
    this.rebuildMetaMap();
    this.groupEntryCache.delete(id);
    this.removeEntryFromCaches(id);
    await this.markdown.deleteLiterature(this.paths.entryFile(entry.year, id));
    await this.requestPdfIndexRebuild(true);
    return true;
  }
  /**
   * Handle a vault 'modify' event for entry files.
   * Extracts the year from the file path (entries/{year}/{id}.md),
   * updates allEntryMeta, reloads the entry, and refreshes caches
   * incrementally with the new content (no wholesale invalidation, no rg).
   */
  async handleEntryModified(file) {
    if (!file.path.startsWith(this.getEntriesPath())) return;
    const id = file.name?.replace(".md", "");
    if (!id || !file.stat) return;
    const parts = file.path.split("/");
    const yearStr = parts.length >= 3 ? parts[parts.length - 2] : null;
    const year = yearStr && yearStr !== "_unknown" ? yearStr : null;
    const existing = this.getEntryMetaById(id);
    if (existing) {
      existing.mtime = file.stat.mtime;
      if (year) existing.year = year;
      const arrItem = this.allEntryMeta.find((m) => m.id === id);
      if (arrItem) {
        arrItem.mtime = file.stat.mtime;
        if (year) arrItem.year = year;
      }
    } else {
      this.allEntryMeta.push({ id, year, mtime: file.stat.mtime });
      this.metaMap.set(id, { year, mtime: file.stat.mtime });
    }
    const wasInMemory = this.isFullLoaded || this.literature.some((l) => l.id === id);
    const reloaded = await this.reloadEntry(id);
    if (reloaded) {
      this.updateCachesForEntry(reloaded);
    } else {
      this.removeEntryFromCaches(id);
    }
    if (!wasInMemory) {
      await this.loadLatestEntries(200);
    }
  }
  getLiteratureById(id) {
    return this.literature.find((l) => l.id === id);
  }
  /** Find a literature entry by PMID in the in-memory cache */
  findByPmid(pmid) {
    if (!pmid) return void 0;
    return this.literature.find((l) => l.pmid === pmid);
  }
  /** Find a literature entry by DOI in the in-memory cache */
  findByDoi(doi) {
    if (!doi) return void 0;
    return this.literature.find((l) => l.doi === doi);
  }
  getAllLiterature() {
    return this.literature;
  }
  getGroups() {
    return this.groups;
  }
  /** Return direct children of a given parent group */
  getChildren(parentId) {
    return this.groups.filter((g) => g.parentId === parentId);
  }
  /**
   * For a sub-group, combine parent keywords + own keywords (intersection logic).
   * For a top-level group, return the group as-is.
   * Returns null if the group ID is not found.
   */
  getEffectiveGroup(groupId) {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) return null;
    if (!group.parentId) return group;
    const parent = this.groups.find((g) => g.id === group.parentId);
    if (!parent) return group;
    return {
      ...group,
      keywords: [...parent.keywords, ...group.keywords]
    };
  }
  /**
   * Get matched groups for display: sub-groups use effective (parent+child) keywords
   * and are shown as "Parent: Child". Parent is not shown separately when a child matches.
   */
  getDisplayGroups(entry) {
    const result = [];
    const topGroups = this.groups.filter((g) => !g.parentId);
    const childMap = /* @__PURE__ */ new Map();
    for (const g of this.groups) {
      if (g.parentId) {
        const arr = childMap.get(g.parentId) || [];
        arr.push(g);
        childMap.set(g.parentId, arr);
      }
    }
    for (const parent of topGroups) {
      const children = childMap.get(parent.id) || [];
      let childMatched = null;
      for (const child of children) {
        const effective = {
          ...child,
          keywords: [...parent.keywords, ...child.keywords]
        };
        if (this.groupMatchesSync(child.id, entry, effective)) {
          childMatched = child;
          break;
        }
      }
      if (childMatched) {
        result.push({
          group: childMatched,
          displayName: `${parent.name}: ${childMatched.name}`,
          color: childMatched.color || parent.color
        });
      } else if (this.groupMatchesSync(parent.id, entry, parent)) {
        result.push({
          group: parent,
          displayName: parent.name,
          color: parent.color
        });
      }
    }
    return result;
  }
  /**
   * Synchronous group-membership check. Queries the prebuilt groupMatchIndex
   * when available; otherwise falls back to in-memory JS RegExp matching
   * against `fallbackGroup`. Keeps the table sort comparator and the
   * detail/canvas renderers synchronous.
   */
  groupMatchesSync(groupId, entry, fallbackGroup) {
    if (this.groupMatchIndex) {
      return this.groupMatchIndex.get(groupId)?.has(entry.id) === true;
    }
    return matchGroups(entry, [fallbackGroup]).length > 0;
  }
  /**
   * Synchronous lookup of all groups an entry belongs to, via the index.
   * Falls back to matchGroups when the index is not yet built.
   */
  getMatchedGroupsSync(entry) {
    if (this.groupMatchIndex) {
      return this.groups.filter((g) => this.groupMatchIndex.get(g.id)?.has(entry.id) === true);
    }
    return matchGroups(entry, this.groups);
  }
  /**
   * Ensure the group-match index is built and ready for synchronous queries.
   * Idempotent and concurrency-safe: parallel callers share one build.
   */
  async ensureGroupIndexReady() {
    if (!this.groupIndexDirty && this.groupMatchIndex) return;
    if (this.groupIndexPromise) return this.groupIndexPromise;
    this.groupIndexPromise = this.buildGroupMatchIndex().finally(() => {
      this.groupIndexPromise = null;
    });
    return this.groupIndexPromise;
  }
  /**
   * Build the reverse group-match index. For each group (sub-groups use
   * effective parent+child keywords), when any keyword contains regex and rg
   * is available, force the rg path (OR pre-filter over entries dir → load
   * entry → matchGroups re-eval). Otherwise match in memory. rg-unavailable
   * falls back to in-memory JS RegExp (regex still works, just not via rg).
   */
  async buildGroupMatchIndex() {
    const index = /* @__PURE__ */ new Map();
    const generation = this.groupIndexGeneration;
    if (this.groups.length === 0) {
      this.groupMatchIndex = index;
      this.groupIndexDirty = false;
      return;
    }
    const adapter = this.app.vault.adapter;
    const vaultFsPath = adapter.getBasePath?.() || adapter.basePath || "";
    const isRgAvailable = vaultFsPath ? await this.rgSearcher.isAvailable() : false;
    const entriesDir = vaultFsPath ? require("path").join(vaultFsPath, this.paths.entries) : "";
    for (const group of this.groups) {
      let keywords = group.keywords;
      if (group.parentId) {
        const parent = this.groups.find((g) => g.id === group.parentId);
        if (parent) keywords = [...parent.keywords, ...group.keywords];
      }
      const idSet = /* @__PURE__ */ new Set();
      const effectiveGroup = { ...group, keywords };
      if (isRgAvailable && entriesDir) {
        const leafKeywords = [];
        for (const kwExpr of keywords) {
          const node = parseQuery(kwExpr);
          if (node) leafKeywords.push(...extractAllKeywords(node));
        }
        if (leafKeywords.length > 0) {
          const matchedFiles = await this.rgSearcher.searchFiles(leafKeywords, entriesDir);
          const seen = /* @__PURE__ */ new Set();
          const fileMetas = [];
          for (const file of matchedFiles) {
            const parts = file.split("/");
            const fileName = parts.pop() || "";
            if (!fileName.endsWith(".md")) continue;
            const id = fileName.replace(/\.md$/, "");
            if (seen.has(id)) continue;
            seen.add(id);
            const yearStr = parts.pop() || "";
            let year = null;
            if (yearStr && yearStr !== "_unknown") {
              const yearNum = parseInt(yearStr, 10);
              if (!isNaN(yearNum)) year = yearNum;
            }
            fileMetas.push({ id, year });
          }
          const loadTasks = fileMetas.map(({ id, year }) => async () => {
            const cached = this.literature.find((l) => l.id === id) || this.groupEntryCache.get(id);
            if (cached) return cached;
            const loaded2 = await this.markdown.loadLiterature(this.paths.entryFile(year, id));
            if (loaded2) this.cacheGroupEntry(id, loaded2);
            return loaded2;
          });
          const loaded = await this._withConcurrency(loadTasks, _LiteratureStorage.GROUP_CONCURRENCY);
          for (const entry of loaded) {
            if (entry && matchGroups(entry, [effectiveGroup]).length > 0) {
              idSet.add(entry.id);
            }
          }
        }
      } else {
        if (!this.isFullLoaded) {
          await this.ensureFullLoaded();
        }
        for (const entry of this.literature) {
          if (matchGroups(entry, [effectiveGroup]).length > 0) {
            idSet.add(entry.id);
          }
        }
      }
      index.set(group.id, idSet);
    }
    if (generation !== this.groupIndexGeneration) {
      console.debug("[Literature] buildGroupMatchIndex: superseded by a group edit, result dropped");
      this.groupIndexDirty = true;
      return;
    }
    this.groupMatchIndex = index;
    this.groupIndexDirty = false;
    console.debug(`[Literature] buildGroupMatchIndex: ${index.size} groups indexed, rgAvailable=${isRgAvailable}`);
  }
  /**
   * Generate a unique group ID from a name, avoiding collisions with existing IDs.
   * Unicode letters/digits are preserved, so CJK names keep a readable ID
   * ("碳汇" → "碳汇"); the fallback below keeps the ID non-empty for names that
   * reduce to nothing (e.g. "★★★"), which would otherwise collide.
   * @param excludeId - If set, this ID is excluded from collision checks (self-comparison during migration).
   */
  generateUniqueGroupId(name, excludeId) {
    const baseId = name.toLowerCase().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}-]/gu, "") || "group";
    const existingIds = new Set(this.groups.map((g) => g.id));
    if (excludeId) existingIds.delete(excludeId);
    if (!existingIds.has(baseId)) return baseId;
    let counter = 2;
    while (existingIds.has(`${baseId}-${counter}`)) {
      counter++;
    }
    return `${baseId}-${counter}`;
  }
  /**
   * Repair group data on load — legacy IDs and an invalid parent chain. Both
   * only ever trigger on hand-edited or historically-broken files; the UI
   * never produces either shape. Written back only when something changed.
   */
  async repairGroups() {
    const idsRepaired = this.migrateLegacyGroupIds();
    const hierarchyRepaired = this.normalizeGroupHierarchy();
    if (idsRepaired || hierarchyRepaired) {
      await this.saveGroups();
    }
  }
  /**
   * One-time repair for legacy group IDs. The old generator stripped every
   * non-ASCII character, so CJK names produced an empty ID and then "-2",
   * "-3", ... An empty ID also shadowed the "no parent" option in the parent
   * dropdown (it was keyed by ''), which is why that option showed a group
   * name instead. Only those exact shapes are rewritten — DEFAULT_GROUPS
   * (ml/dm/review) and hand-edited IDs are left alone.
   *
   * IDs are reassigned in place so that uniqueness sees the already-updated
   * array; `parentId` is remapped afterwards, once `idMap` is complete.
   * @returns whether anything changed
   */
  migrateLegacyGroupIds() {
    const isLegacyId = (id) => id === "" || /^-\d+$/.test(id);
    if (!this.groups.some((g) => isLegacyId(g.id))) return false;
    const idMap = /* @__PURE__ */ new Map();
    for (const group of this.groups) {
      if (!isLegacyId(group.id)) continue;
      const oldId = group.id;
      const newId = this.generateUniqueGroupId(group.name, oldId);
      if (newId === oldId) continue;
      group.id = newId;
      idMap.set(oldId, newId);
    }
    for (const group of this.groups) {
      if (group.parentId !== void 0 && idMap.has(group.parentId)) {
        group.parentId = idMap.get(group.parentId);
      }
    }
    if (idMap.size === 0) return false;
    console.debug("[Literature] migrated legacy group ids:", [...idMap.entries()].map(([o, n]) => `${o || "(empty)"}\u2192${n}`).join(", "));
    return true;
  }
  /**
   * Enforce the two-level structure at the data layer: a parent must exist,
   * must be a top-level group itself and must not be the group's own id.
   * Everything else — a dangling reference to a deleted group, a third
   * level, a self/cyclic link — is flattened to top-level. This keeps the
   * one-level-up assumptions in getEffectiveGroup / buildGroupMatchIndex /
   * getDisplayGroups sound, and keeps the group reachable in the sidebar
   * (a group with a parentId is only rendered under that parent).
   * @returns whether anything changed
   */
  normalizeGroupHierarchy() {
    const byId = new Map(this.groups.map((g) => [g.id, g]));
    let changed = false;
    for (const group of this.groups) {
      const parentId = group.parentId;
      if (parentId === void 0) continue;
      if (parentId === "") {
        delete group.parentId;
        changed = true;
        continue;
      }
      const parent = byId.get(parentId);
      if (!parent || parent === group || parent.parentId !== void 0) {
        delete group.parentId;
        changed = true;
      }
    }
    if (changed) {
      console.debug("[Literature] normalized invalid group parents to top-level");
    }
    return changed;
  }
  addGroup(group) {
    this.groups.push(group);
  }
  removeGroup(groupId) {
    const idsToRemove = /* @__PURE__ */ new Set([groupId]);
    this.groups.forEach((g) => {
      if (g.parentId === groupId) idsToRemove.add(g.id);
    });
    this.groups = this.groups.filter((g) => !idsToRemove.has(g.id));
  }
  setRgPath(path2) {
    this.settings.rgPath = path2;
    this.rgSearcher.setRgPath(path2);
  }
  async searchLiterature(query, scope = "all") {
    if (!query?.trim()) return this.literature;
    const cacheKey = `${scope}:${query.trim()}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached) return cached;
    const totalCount = this.allEntryMeta.length;
    console.debug(`[Literature] searchLiterature: query="${query}", scope=${scope}, totalCount=${totalCount}, isFullLoaded=${this.isFullLoaded}`);
    const idInfo = scope === "all" ? detectLiteratureId(query.trim()) : null;
    if (idInfo) {
      console.debug(`[Literature] search: detected ${idInfo.type} pattern, using fast ID lookup`);
      if (idInfo.type === "id") {
        await this.ensureEntryMeta();
        const metaOnly = this.getEntryMetaById(idInfo.value);
        if (metaOnly) {
          const entryId = idInfo.value;
          if (!this.isFullLoaded) {
            const entry = await this.markdown.loadLiterature(
              this.paths.entryFile(metaOnly.year, entryId)
            );
            if (entry) {
              const results2 = [entry];
              this.searchCache.set(cacheKey, results2);
              return results2;
            }
          } else {
            const entry = this.literature.find((e) => e.id === entryId);
            if (entry) {
              const results2 = [entry];
              this.searchCache.set(cacheKey, results2);
              return results2;
            }
          }
        }
        this.searchCache.set(cacheKey, []);
        return [];
      } else {
        if (!this.isFullLoaded) {
          await this.ensureFullLoaded();
        }
        const matched = findEntryById(this.literature, idInfo);
        const results2 = matched ? [matched] : [];
        this.searchCache.set(cacheKey, results2);
        return results2;
      }
    }
    let results;
    const hasRegex = queryHasRegex(query.trim());
    if (totalCount < 5e3 && !hasRegex) {
      console.debug("[Literature] search: small vault, using in-memory search");
      if (!this.isFullLoaded) {
        await this.ensureFullLoaded();
      }
      results = this.searchLiteratureInMemory(query.trim(), scope);
    } else {
      const isRgAvailable = await this.rgSearcher.isAvailable();
      console.debug(`[Literature] search: large/regex vault, rgAvailable=${isRgAvailable}, isFullLoaded=${this.isFullLoaded}, hasRegex=${hasRegex}`);
      if (isRgAvailable && (!this.isFullLoaded || hasRegex)) {
        results = await this.searchLiteratureWithRg(query.trim(), scope);
      } else if (isRgAvailable && this.isFullLoaded) {
        console.debug("[Literature] search: data already in memory from previous operation, using in-memory");
        results = this.searchLiteratureInMemory(query.trim(), scope);
      } else {
        console.debug("[Literature] search: rg unavailable, falling back to in-memory");
        if (!this.isFullLoaded) {
          await this.ensureFullLoaded();
        }
        results = this.searchLiteratureInMemory(query.trim(), scope);
      }
    }
    this.searchCache.set(cacheKey, results);
    return results;
  }
  async searchLiteratureWithRg(query, scope = "all") {
    const entriesPath = this.getEntriesPath();
    const adapter = this.app.vault.adapter;
    const vaultFsPath = adapter.getBasePath?.() || adapter.basePath || "";
    if (!vaultFsPath) {
      console.warn("[Literature] searchWithRg: cannot resolve vault filesystem path, falling back to in-memory");
      if (!this.isFullLoaded) {
        await this.ensureFullLoaded();
      }
      return this.searchLiteratureInMemory(query, scope);
    }
    const fullEntriesPath = require("path").join(vaultFsPath, entriesPath);
    console.debug(`[Literature] searchWithRg: query="${query}", scope=${scope}, entriesDir="${fullEntriesPath}"`);
    const node = parseQuery(query);
    const allKeywords = node ? extractAllKeywords(node) : [query.trim()];
    console.debug(`[Literature] searchWithRg: parsed AST (${(allKeywords || []).length} keywords): ${allKeywords?.join(", ")}`);
    const matchedFiles = await this.rgSearcher.searchFiles(allKeywords || [query.trim()], fullEntriesPath);
    console.debug(`[Literature] searchWithRg: rg returned ${matchedFiles.length} files`);
    if (matchedFiles.length === 0) return [];
    const results = [];
    const seen = /* @__PURE__ */ new Set();
    for (const file of matchedFiles) {
      const parts = file.split("/");
      const fileName = parts.pop() || "";
      const yearStr = parts.pop() || "";
      if (!fileName.endsWith(".md")) continue;
      const id = fileName.replace(".md", "");
      let year = null;
      if (yearStr && yearStr !== "_unknown") {
        const yearNum = parseInt(yearStr, 10);
        if (!isNaN(yearNum)) {
          year = yearNum;
        }
      }
      if (seen.has(id)) continue;
      seen.add(id);
      const cached = this.literature.find((l) => l.id === id);
      if (cached) {
        if (node && !evaluateScopedQuery(node, cached, scope)) continue;
        results.push(cached);
        continue;
      }
      const entryPath = this.paths.entryFile(year, id);
      const entry = await this.markdown.loadLiterature(entryPath);
      if (entry) {
        if (node && !evaluateScopedQuery(node, entry, scope)) continue;
        results.push(entry);
      }
    }
    console.debug(`[Literature] searchWithRg: returning ${results.length} results`);
    return results;
  }
  /**
   * Search ONLY the reading-note files (kind='notes',
   * notes/{id}@notes-{n}.md plus the legacy notes/{id}@notes.md) or ONLY the
   * OCR full-text files (kind='ocr', notes/{id}@ocr.md) under notes/.
   * Returns the literature entries whose corresponding file matches the
   * query; an entry with several notes matches when ANY one note matches.
   * Same boolean-query semantics as searchLiterature: rg OR pre-filter
   * (kind-specific glob), then full AST re-evaluation per file. Falls back
   * to an adapter directory scan when rg is unavailable.
   */
  async searchNoteFiles(query, kind) {
    if (!query?.trim()) return [];
    const node = parseQuery(query);
    if (!node) return [];
    const adapter = this.app.vault.adapter;
    const vaultFsPath = adapter.getBasePath?.() || adapter.basePath || "";
    const rgAvailable = vaultFsPath ? await this.rgSearcher.isAvailable() : false;
    let ids;
    if (rgAvailable) {
      const fullNotesPath = require("path").join(vaultFsPath, this.paths.notes);
      const glob = kind === "notes" ? "*@notes*.md" : "*@ocr.md";
      const files = await this.rgSearcher.searchFiles(extractAllKeywords(node), fullNotesPath, { caseInsensitive: true, glob });
      ids = files.map((f) => this._idFromNoteFileName(f.split("/").pop() || "")).filter(Boolean);
    } else {
      ids = await this._listNoteFileIds(kind);
    }
    return this._loadAndEvaluateNoteIds(ids, node, kind);
  }
  /** Map a notes file name back to its entry id: 'xxx@notes-1.md'/'xxx@notes.md'/'xxx@ocr.md' → 'xxx'; other names → null. */
  _idFromNoteFileName(name) {
    return LiteraturePaths.noteIdFromFileName(name);
  }
  /** List note-file ids under notes/ via the adapter (fallback when rg is unavailable). */
  async _listNoteFileIds(kind) {
    try {
      if (!await this.app.vault.adapter.exists(this.paths.notes)) return [];
      const res = await this.app.vault.adapter.list(this.paths.notes);
      return res.files.map((f) => f.split("/").pop() || "").filter((name) => {
        if (kind === "notes") return LiteraturePaths.isNoteFileName(name);
        if (kind === "ocr") return name.endsWith("@ocr.md");
        return LiteraturePaths.isNoteFileName(name) || name.endsWith("@ocr.md");
      }).map((name) => this._idFromNoteFileName(name)).filter(Boolean);
    } catch {
      return [];
    }
  }
  /**
   * Dedupe ids → load entries (memory cache first, skip when no meta) →
   * re-evaluate the AST against the single file's text (notes or OCR,
   * per kind) to drop OR pre-filter misses.
   * Loading is concurrent; note-text evaluation stays sequential (fast in-memory).
   */
  async _loadAndEvaluateNoteIds(ids, node, kind) {
    const seen = /* @__PURE__ */ new Set();
    const uniqueIds = [];
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      uniqueIds.push(id);
    }
    const tasks = uniqueIds.map((id) => async () => {
      const cached = this.literature.find((l) => l.id === id);
      if (cached) return cached;
      const meta = this.getEntryMetaById(id);
      if (!meta) return null;
      const entry = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
      if (entry) this.groupEntryCache.set(id, entry);
      return entry;
    });
    const loaded = await this._withConcurrency(tasks, _LiteratureStorage.SEARCH_CONCURRENCY);
    const noteIndex = kind === "notes" ? this.noteFileIndex() : null;
    const results = [];
    for (const entry of loaded) {
      if (!entry) continue;
      const paths = noteIndex ? (noteIndex.get(entry.id) ?? []).map((e) => e.path) : [this.paths.ocrTextFile(entry.id)];
      let hit = false;
      for (const path2 of paths) {
        if (evaluateQuery(node, await this._readPathText(path2))) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      results.push(entry);
    }
    return results;
  }
  /** Read a file under notes/ by vault-relative path ('' when missing or unreadable). */
  async _readPathText(path2) {
    const adapter = this.app.vault.adapter;
    try {
      if (await adapter.exists(path2)) return await adapter.read(path2) || "";
    } catch (e) {
      console.warn(`[Literature] Failed to read ${path2}:`, e);
    }
    return "";
  }
  searchLiteratureInMemory(query, scope = "all") {
    const node = parseQuery(query);
    if (!node) return this.literature;
    return this.literature.filter((l) => evaluateScopedQuery(node, l, scope));
  }
  /**
   * Use ripgrep to find entries whose file content matches ALL keywords of a group (AND logic).
   * Searches sequentially, intersecting results keyword by keyword.
   * Falls back to in-memory search when rg is unavailable or vault is small.
   */
  async searchGroupEntries(group) {
    const cached = this.groupEntriesCache.get(group.id);
    if (cached) return cached;
    const totalCount = this.allEntryMeta.length;
    const isSmallVault = totalCount < 5e3;
    const isRgAvailable = await this.rgSearcher.isAvailable();
    const hasRegex = keywordsHaveRegex(group.keywords);
    if (isSmallVault && !hasRegex || !isRgAvailable) {
      if (!this.isFullLoaded) {
        await this.ensureFullLoaded();
      }
      const results2 = this.literature.filter((l) => matchGroups(l, [group]).length > 0);
      this.groupEntriesCache.set(group.id, results2);
      return results2;
    }
    const indexed = this.groupIndexDirty ? void 0 : this.groupMatchIndex?.get(group.id);
    if (indexed && this.groupMatchIndex) {
      const ids = Array.from(indexed);
      const tasks2 = ids.map((id) => async () => {
        let entry = this.literature.find((l) => l.id === id) || this.groupEntryCache.get(id);
        if (entry) return entry;
        const meta = this.getEntryMetaById(id);
        if (!meta) return null;
        const loaded2 = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
        if (loaded2) this.cacheGroupEntry(id, loaded2);
        return loaded2;
      });
      const raw = await this._withConcurrency(tasks2, _LiteratureStorage.GROUP_CONCURRENCY);
      const results2 = raw.filter((e) => e !== null);
      this.groupEntriesCache.set(group.id, results2);
      return results2;
    }
    const adapter = this.app.vault.adapter;
    const vaultFsPath = adapter.getBasePath?.() || adapter.basePath || "";
    if (!vaultFsPath) {
      if (!this.isFullLoaded) {
        await this.ensureFullLoaded();
      }
      return this.literature.filter((l) => matchGroups(l, [group]).length > 0);
    }
    const entriesDir = require("path").join(vaultFsPath, this.paths.entries);
    const keywords = group.keywords;
    if (keywords.length === 0) return [];
    console.debug(`[Literature] searchGroupEntries: group="${group.name}", ${keywords.length} keyword expressions, AND logic`);
    const allLeafKeywords = [];
    const expressionNodes = [];
    for (const kwExpr of keywords) {
      const node = parseQuery(kwExpr);
      if (!node) continue;
      expressionNodes.push({ node });
      allLeafKeywords.push(...extractAllKeywords(node));
    }
    if (allLeafKeywords.length === 0) return [];
    const matchedFiles = await this.rgSearcher.searchFiles(allLeafKeywords, entriesDir);
    console.debug(`[Literature] searchGroupEntries: rg returned ${matchedFiles.length} candidate files`);
    const fileMetas = [];
    const seenIds = /* @__PURE__ */ new Set();
    for (const file of matchedFiles) {
      const parts = file.split("/");
      const fileName = parts.pop() || "";
      const yearStr = parts.pop() || "";
      if (!fileName.endsWith(".md")) continue;
      const id = fileName.replace(".md", "");
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      let year = null;
      if (yearStr && yearStr !== "_unknown") {
        const yearNum = parseInt(yearStr, 10);
        if (!isNaN(yearNum)) year = yearNum;
      }
      fileMetas.push({ id, year });
    }
    const tasks = fileMetas.map(({ id, year }) => async () => {
      const cached2 = this.literature.find((l) => l.id === id);
      if (cached2) return cached2;
      const entry = await this.markdown.loadLiterature(this.paths.entryFile(year, id));
      if (entry) this.groupEntryCache.set(id, entry);
      return entry;
    });
    const loaded = await this._withConcurrency(tasks, _LiteratureStorage.GROUP_CONCURRENCY);
    const results = [];
    for (const entry of loaded) {
      if (!entry) continue;
      const text = getEntryText(entry);
      const allMatch = expressionNodes.every(({ node }) => evaluateQuery(node, text));
      if (allMatch) {
        results.push(entry);
      }
    }
    console.debug(`[Literature] searchGroupEntries: returning ${results.length} entries`);
    this.groupEntriesCache.set(group.id, results);
    return results;
  }
  /**
   * PDF files attached to an entry — O(1) lookup into the persisted PdfIndex
   * (no disk I/O). The `entry` parameter is kept for API compatibility; the
   * index already covers id patterns for the full library and legacy
   * year-author-page patterns for loaded entries.
   */
  async getPdfFiles(id, _entry) {
    try {
      return this.pdfIndex.getFiles(id);
    } catch (e) {
      console.error("Failed to get PDF files:", e);
      return [];
    }
  }
  /**
   * Register PDF files that were just written to pdfs/ by a caller that
   * bypasses the vault adapter (the add-PDF flow copies with raw `fs`).
   * Makes them visible to the next `getPdfFiles()` immediately, instead of
   * after the debounced idle vault-event refresh — so a panel re-render
   * triggered right after the copy shows the new files.
   */
  async registerAddedPdfFiles(names) {
    if (names.length === 0) return;
    await this.pdfIndex.addFiles(names);
  }
  /**
   * Attachment status map (note/pdf/data/ocr) for the table's attachment
   * column. PDF status comes from the index (O(1) per entry); note/ocr/data
   * sets come from a cached single vault.getFiles() pass, invalidated on
   * vault file changes. No O(n×m) matching, no per-render rebuild.
   */
  async getAttachmentMap(entries) {
    await this.ensureAttachmentMeta();
    const meta = this.attachmentMetaCache;
    const map = /* @__PURE__ */ new Map();
    for (const lit of entries) {
      const id = lit.id;
      map.set(id, {
        note: meta.note.has(id),
        pdf: this.pdfIndex.getFiles(id).length > 0,
        data: meta.data.has(id),
        ocr: meta.ocr.has(id)
      });
    }
    return map;
  }
  /** Build (once per vault change) the note/data/ocr id sets. */
  async ensureAttachmentMeta() {
    if (this.attachmentMetaCache) return;
    const allFiles = this.app.vault.getFiles();
    const note = /* @__PURE__ */ new Set();
    const data = /* @__PURE__ */ new Set();
    const ocr = /* @__PURE__ */ new Set();
    const dataPrefix = this.paths.data + "/";
    const notesPrefix = this.paths.notes + "/";
    for (const f of allFiles) {
      const path2 = f.path;
      if (path2.startsWith(notesPrefix)) {
        const name = path2.split("/").pop() || "";
        if (LiteraturePaths.isNoteFileName(name)) {
          const id = LiteraturePaths.noteIdFromFileName(name);
          if (id) note.add(id);
        } else if (name.endsWith("@ocr.md")) {
          const id = LiteraturePaths.noteIdFromFileName(name);
          if (id) ocr.add(id);
        }
      } else if (path2.startsWith(dataPrefix)) {
        const rel = path2.slice(dataPrefix.length);
        const id = rel.split("/")[0];
        if (id) data.add(id);
      }
    }
    this.attachmentMetaCache = { note, data, ocr };
  }
  /**
   * Every reading note of one entry, vault-relative, ordered legacy-first
   * then by ascending number. Reads the vault's in-memory file list — no
   * disk I/O — and parses names (rather than glob-matching) so an id that is
   * a prefix of another id can never collide.
   */
  getNoteFiles(id) {
    const entries = this.noteFileIndex().get(id);
    return entries ? entries.map((e) => e.path) : [];
  }
  /** Numbers of an entry's numbered reading notes, ascending (legacy note excluded). */
  getNoteNumbers(id) {
    const entries = this.noteFileIndex().get(id) ?? [];
    return entries.filter((e) => e.number > 0).map((e) => e.number);
  }
  /** Next free reading-note number for an entry (1 when it has none). */
  nextNoteNumber(id) {
    const numbers = this.getNoteNumbers(id);
    return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
  }
  /** One pass over vault.getFiles() → reading notes grouped by entry id, ascending. */
  noteFileIndex() {
    const index = /* @__PURE__ */ new Map();
    const prefix = this.paths.notes + "/";
    for (const f of this.app.vault.getFiles()) {
      const path2 = f.path;
      if (!path2.startsWith(prefix)) continue;
      const name = path2.split("/").pop() || "";
      if (!LiteraturePaths.isNoteFileName(name)) continue;
      const id = LiteraturePaths.noteIdFromFileName(name);
      if (!id) continue;
      const entry = { path: path2, number: LiteraturePaths.noteNumber(name) ?? 0 };
      const list = index.get(id);
      if (list) list.push(entry);
      else index.set(id, [entry]);
    }
    for (const list of index.values()) list.sort((a, b) => a.number - b.number);
    return index;
  }
  /**
   * Migrate the legacy single note (`{id}@notes.md`) to the numbered scheme
   * (`{id}@notes-1.md`). Idempotent and non-destructive: when #1 is already
   * taken the legacy file is left untouched — it still shows up in the note
   * menu under its own name, and nothing is ever overwritten.
   *
   * Called lazily (first note menu / note creation / AI append for an entry),
   * never as a startup scan over the whole library.
   */
  async migrateLegacyNote(id) {
    try {
      const legacy = this.paths.legacyNoteFile(id);
      const file = this.findNoteFile(legacy);
      if (!file) return;
      const target = this.paths.noteFile(id, 1);
      if (this.findNoteFile(target)) return;
      await this.app.vault.rename(file, target);
    } catch (e) {
      console.error("Failed to migrate legacy note:", e);
    }
  }
  /**
   * Ensure an entry's notes follow the numbered scheme (migrating the legacy
   * note if needed) and return their paths, ascending. Used by the note menu
   * so an entry is migrated the moment the user first reaches for its notes.
   */
  async resolveNoteFiles(id) {
    await this.migrateLegacyNote(id);
    return this.getNoteFiles(id);
  }
  /**
   * The note AI output is appended to: the highest-numbered existing note,
   * or a freshly created #1 when the entry has none.
   */
  async getOrCreateActiveNote(id, template) {
    await this.migrateLegacyNote(id);
    const path2 = this.getNoteFiles(id).pop();
    if (path2) return this.findNoteFile(path2);
    return this.createNote(id, template);
  }
  /** Resolve a vault-relative note path to its file (index first, then a scan). */
  findNoteFile(path2) {
    const file = this.app.vault.getFileByPath?.(path2) ?? this.app.vault.getAbstractFileByPath(path2);
    return file ?? null;
  }
  getDefaultTemplate() {
    return this.settings.templates.find((t2) => t2.isDefault);
  }
  getTemplateById(id) {
    return this.settings.templates.find((t2) => t2.id === id);
  }
  /**
   * Create a reading note for an entry.
   *
   * @param template   Note template; the default template when omitted.
   * @param noteNumber Target number; the next free one when omitted.
   * @returns the created file, the existing file when that number is already
   *          taken, or null when the entry is unknown / creation failed.
   */
  async createNote(id, template, noteNumber) {
    try {
      await this.migrateLegacyNote(id);
      const notePath = this.paths.noteFile(id, noteNumber ?? this.nextNoteNumber(id));
      const existing = this.findNoteFile(notePath);
      if (existing) return existing;
      if (await this.app.vault.adapter.exists(notePath)) return this.findNoteFile(notePath);
      let lit = this.getLiteratureById(id);
      if (!lit) {
        const meta = this.getEntryMetaById(id);
        if (meta) {
          const loaded = await this.markdown.loadLiterature(this.paths.entryFile(meta.year, id));
          if (loaded) lit = loaded;
        }
      }
      if (!lit) return null;
      const selectedTemplate = template || this.getDefaultTemplate();
      const content = this.markdown.generateNoteContent(lit, selectedTemplate?.content);
      try {
        return await this.app.vault.create(notePath, content);
      } catch (e) {
        const raced = this.findNoteFile(notePath);
        if (raced) return raced;
        throw e;
      }
    } catch (e) {
      console.error("Failed to create note:", e);
      return null;
    }
  }
  getDataFolderPath(id) {
    return this.paths.dataFolder(id);
  }
  async createDataFolder(literature) {
    try {
      const folderPath = this.getDataFolderPath(literature.id);
      if (!await this.app.vault.adapter.exists(folderPath)) {
        await this.app.vault.createFolder(folderPath);
      }
    } catch (e) {
      console.error("Failed to create data folder:", e);
    }
  }
  async getDataFolderFiles(id) {
    try {
      const folderPath = this.getDataFolderPath(id);
      if (!await this.app.vault.adapter.exists(folderPath)) return [];
      const result = await this.app.vault.adapter.list(folderPath);
      return [
        ...result.files.map((f) => ({
          name: f.split("/").pop() || "",
          isDirectory: false
        })),
        ...result.folders.map((f) => ({
          name: f.split("/").pop() || "",
          isDirectory: true
        }))
      ];
    } catch (e) {
      console.error("Failed to get data folder files:", e);
      return [];
    }
  }
  // ── OCR text helpers ──────────────────────────────────────────
  /**
   * Save OCR-extracted text for a literature entry.
   *
   * With `{ mode: 'append' }` the existing file content is kept and the new
   * text is appended below a `separator` marker; this is how a second
   * extraction of a different page range is added to the same OCR file.
   * Appending without a readable, non-blank existing file degrades to a plain
   * overwrite (so a vanished file can never produce an orphan separator, and a
   * failure while reading never truncates the file to the separator alone).
   *
   * @param id Literature entry ID
   * @param pdfFileName Original PDF filename (unused — kept for API compatibility)
   * @param text The extracted text content
   * @param opts Merge mode and optional separator (see {@link SaveOcrTextOptions})
   */
  async saveOcrTextFile(id, pdfFileName, text, opts) {
    const filePath = this.paths.ocrTextFile(id);
    let content = text;
    if (opts?.mode === "append") {
      const existing = await this.readOcrTextFile(id, pdfFileName);
      const head = existing?.replace(/\s+$/, "") ?? "";
      if (head) {
        const separator = opts.separator?.trim();
        content = separator ? `${head}

${separator}

${text}` : `${head}

${text}`;
      }
    }
    await this.app.vault.adapter.write(filePath, content);
  }
  /**
   * Read a previously extracted OCR text file for a literature entry.
   * @param id Literature entry ID
   * @param pdfFileName Original PDF filename (unused — kept for API compatibility)
   * @returns The text content, or null if not found
   */
  async readOcrTextFile(id, pdfFileName) {
    const filePath = this.paths.ocrTextFile(id);
    try {
      if (await this.app.vault.adapter.exists(filePath)) {
        return await this.app.vault.adapter.read(filePath);
      }
      return null;
    } catch (e) {
      console.error("Failed to read OCR text file:", e);
      return null;
    }
  }
  /**
   * Delete the OCR text file for a literature entry.
   */
  async deleteOcrTextFile(id, pdfFileName) {
    const filePath = this.paths.ocrTextFile(id);
    try {
      if (await this.app.vault.adapter.exists(filePath)) {
        await this.app.vault.adapter.remove(filePath);
      }
    } catch (e) {
      console.error("Failed to delete OCR text file:", e);
    }
  }
  // ── Keyword helpers ──────────────────────────────────────────
  /**
   * Return the top-N most frequent keywords from the given entries (or all loaded entries).
   * Counts are aggregated from entry keywords.
   */
  async getTopKeywords(limit = 10, entries) {
    const freq = {};
    const targetEntries = entries ?? this.literature;
    for (const lit of targetEntries) {
      for (const kw of lit.keywords || []) {
        freq[kw] = (freq[kw] || 0) + 1;
      }
    }
    return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([keyword, count]) => ({ keyword, count }));
  }
};
_LiteratureStorage.SESSION_BASELINE_KEY = "__obsidianLiteratureSessionBaseline";
/**
 * Run async tasks with a fixed concurrency limit.
 * Returns results in the same order as input tasks.
 * Failed tasks return undefined (log the error, don't throw).
 */
_LiteratureStorage.LOAD_CONCURRENCY = 8;
_LiteratureStorage.SEARCH_CONCURRENCY = 12;
_LiteratureStorage.GROUP_CONCURRENCY = 16;
var LiteratureStorage = _LiteratureStorage;

// src/view/LiteratureView.ts
var import_obsidian19 = require("obsidian");

// src/utils/literatureActions.ts
var import_obsidian4 = require("obsidian");

// src/modal/ConfirmModal.ts
var import_obsidian = require("obsidian");

// src/lang/en.ts
var en = {
  pluginName: "Literature",
  openLiterature: "Open Literature",
  importLiterature: "Import Literature",
  importFileHint: "Supports BibTeX (.bib/.bibtex), CNKI (.txt), RIS (.ris) and PubMed/MEDLINE (.nbib/.txt) \u2014 the format is detected from the file content",
  importFormatBibtex: "BibTeX",
  importFormatCnki: "CNKI",
  importFormatRis: "RIS",
  importFormatMedline: "PubMed (MEDLINE)",
  importing: "Importing",
  imported: "Imported",
  skipped: "Skipped",
  duplicated: "Duplicated",
  noLiterature: "No importable literature found",
  importDeleteSource: "Delete this file after import (move to trash)",
  importSourceDeleted: "Source file moved to trash",
  importSourceDeleteFailed: "Import finished, but deleting the source file failed",
  importSourceKept: "Nothing was imported \u2014 the source file was kept",
  addLiterature: "Add Literature",
  searchLiterature: "Search Literature",
  openLiteratureNote: "Open Literature Note",
  createLiteratureCard: "Create Literature Card",
  searchPlaceholder: "Search literature. Example: auxin and (receptor or &quot;transcription factor&quot;)",
  searchScopeAll: "All fields",
  searchScopeAbstract: "Abstract",
  searchScopeTitle: "Title",
  searchScopeJournal: "Journal",
  searchScopeAuthors: "Authors",
  searchScopeNotes: "Notes",
  searchScopeFullText: "Full text",
  searchScopeHint: "Search scope: all fields / abstract / title / journal / authors / notes / OCR full text",
  year: "Year",
  author: "Author",
  title: "Title",
  journal: "Journal",
  institution: "Institution",
  issn: "ISSN",
  groups: "Groups",
  groupTitle: "Groups",
  detailAuthors: "Authors",
  detailPublication: "Publication",
  detailIdentifier: "Identifier",
  detailAbstract: "Abstract",
  detailKeywords: "Keywords",
  detailInstitution: "Institution",
  detailFiles: "Files",
  literatureNotes: "Literature Notes",
  openDataFolder: "Open Data Folder",
  createDataFolder: "Create Data Folder",
  dataFolder: "Data Folder",
  edit: "Edit",
  delete: "Delete",
  loading: "Loading...",
  loadMore: "Load More",
  width: "Width",
  height: "Height",
  selectLiterature: "Select a literature to view details",
  noAbstract: "No abstract",
  noKeywords: "No keywords",
  failedToLoad: "Failed to load literature details",
  additionalData: "Additional Data",
  language: "Language",
  languageSystem: "Follow System",
  languageEnglish: "English",
  languageChinese: "\u7B80\u4F53\u4E2D\u6587",
  languageChineseTraditional: "\u7E41\u9AD4\u4E2D\u6587",
  dictionaryLookup: "Dictionary Lookup",
  hideButtonPanel: "Hide Button Panel",
  showButtonPanel: "Show Button Panel",
  fontSizeDesc: "Font size (10-24px)",
  listFontSize: "List Font Size",
  detailFontSize: "Detail Font Size",
  rootDir: "Root Directory",
  papersDir: "Papers Directory",
  notesDir: "Notes Directory",
  dataDir: "Data Directory",
  configDir: "Config Directory",
  settings: "Settings",
  updatePdfIndex: "Update PDF Index",
  updatePdfIndexHint: "Rescan literatures/pdfs/ and entries/, then rebuild config/pdfIndex.json",
  pdfIndexUpdated: "PDF index updated: {files} files, {associated} linked",
  pdfIndexUpdateFailed: "Failed to update PDF index:",
  openSettingsDesc: "Other settings (font size, search, templates, Ollama, citation formats) are in the \u2699\uFE0F button on the literature view toolbar.",
  promptsTitle: "AI Analysis Prompts",
  editPrompt: "Edit Prompt",
  resetPrompt: "Reset to Default",
  resetPromptConfirm: "Reset this prompt to its default content?",
  manageGroups: "Manage Groups",
  pluginNotFound: "Failed to get plugin instance",
  templates: "Templates",
  noteTemplates: "Note Templates",
  manageTemplates: "Manage Templates",
  manageTemplatesDesc: "Manage templates for literature reading notes",
  manage: "Manage",
  addTemplate: "Add Template",
  templateName: "Template Name",
  editTemplate: "Edit Template",
  defaultTemplate: "Default Template",
  defaultTemplateDesc: "Select the default template for reading notes",
  addTemplateDesc: "Create a new reading note template",
  setAsDefault: "Set as Default",
  deleteTemplateConfirm: "Are you sure you want to delete this template?",
  noTemplates: "No templates yet",
  templateSaved: "Template saved",
  templateDeleted: "Template deleted",
  templateNameExists: "Template name already exists",
  defaultTemplateSet: "Default template set",
  template: "Template",
  selectTemplate: "Select Template",
  createNote: "Create Note",
  createNoteWithTemplate: "Create Note with Template",
  noteCreated: "Note created",
  createNoteFailed: "Failed to create note",
  cancel: "Cancel",
  allLiterature: "All Literature",
  newModifiedLiterature: "New / Modified",
  allKeywords: "All Keywords",
  createLitFailed: "Failed to create literature file",
  createLitError: "Failed to create literature",
  openNoteFailed: "Cannot open note file",
  openNoteError: "Failed to open note",
  openDataFailed: "Cannot open data folder",
  openDataError: "Failed to open data folder",
  dataFolderNotExist: "Data folder does not exist",
  createFolderConfirm: "Create it?",
  litFileNotFound: "Literature file not found",
  openLitFailed: "Failed to open literature file",
  deleteConfirm: "Are you sure you want to delete this literature? The file will be deleted.",
  deleteHasAttachment: "Cannot delete: This literature has PDF attachments or datasets",
  litDeleted: "Literature deleted",
  openPdfFailed: "Cannot open PDF file",
  noteNotFound: "Note file not found, create it?",
  noteLabel: "Note {n}",
  newNote: "New Note",
  noNotes: "No notes",
  papersDirDesc: "PDF files directory",
  entriesDir: "Entries Directory",
  entriesDirDesc: "Literature metadata records directory",
  notesDirDesc: "Notes directory",
  dataDirDesc: "Additional data directory",
  configDirDesc: "Configuration files directory",
  addGroup: "Add Group",
  parentGroup: "Parent group",
  noParentGroup: "None (top-level)",
  groupHasChildren: "This group has sub-groups and cannot be set as a sub-group",
  deleteGroupConfirm: 'Are you sure you want to delete "{name}" and all its sub-groups?',
  groupDeleted: 'Group "{name}" deleted',
  groupName: "Group Name",
  keywordsPrompt: "Keywords (comma-separated; terms with \\ ^ $ { } [ | or .* .+ .? are matched as regex; supports and/or/parens)",
  confirm: "Confirm",
  groupNameEmpty: "Please enter group name",
  newLitTip: "Please fill in the required fields below",
  authorsTip: "separated by comma or semicolon",
  newLitInvalid: "Please fill in all required fields correctly",
  enterTitle: "Enter literature title",
  enterAuthors: "Enter authors",
  enterYear: "Enter publication year",
  enterJournal: "Enter journal name",
  enterAbstract: "Enter abstract",
  authors: "Authors",
  abstract: "Abstract",
  volume: "Volume",
  issue: "Issue",
  pages: "Pages",
  doi: "DOI",
  url: "URL",
  fund: "Funding",
  enterVolume: "Enter volume",
  enterIssue: "Enter issue",
  enterPages: "Enter pages (e.g. 123-130)",
  enterDoi: "Enter DOI",
  enterUrl: "Optional, e.g. https://...",
  enterFund: "Optional, separate multiple programmes with semicolons",
  newLitUnknownAuthor: 'Author cannot be "Unknown"',
  newLitNoStableId: "Cannot generate a stable literature ID \u2014 please provide DOI or pages",
  citation: "Citation",
  copy: "Copy",
  copied: "Copied!",
  expand: "Expand",
  collapse: "Collapse",
  addPdf: "Add PDF",
  dropPdf: "Drop PDF files here or click to select",
  pdfFormat: "Supports .pdf format",
  addPdfFailed: "Failed to add PDF",
  pdfAdded: "Added {n} PDF file(s)",
  copyFile: "Copy File",
  moveFile: "Move File",
  pdfAddModePrompt: "Choose add mode:",
  moveFailedKeepSource: "Move failed, original file retained",
  pubmedSearch: "PubMed Search",
  pubmedSearchPlaceholder: "Search PubMed...",
  pubmedSearchBtn: "Search",
  pubmedSearching: "Searching...",
  pubmedNoResults: "No results found",
  pubmedSearchError: "Search failed",
  pubmedSearchPrompt: "Enter keywords above to search PubMed",
  pubmedSelectAll: "Select All",
  pubmedDeselectAll: "Deselect All",
  pubmedImportSelected: "Import Selected ({n})",
  pubmedImporting: "Importing...",
  pubmedImported: "Imported {n} literatures",
  pubmedImportError: "Failed to import",
  pubmedSkipped: "{n} skipped (already in library)",
  pubmedFiltered: "{n} invalid records ignored (missing title/journal/authors or no stable ID)",
  pubmedAllDuplicate: "All {n} selected literature are already in the library",
  pubmedTooManyResults: "Too many results ({n}). Please refine your search with more specific keywords.",
  pubmedFetchProgress: "Fetching records {start}-{end} of {total}...",
  pubmedFetchError: "Failed to fetch records from PubMed",
  pubmedApiKeySetting: "PubMed API Key",
  pubmedApiKeyDesc: "Increase NCBI E-utilities rate limit to 10 requests/second. Get your free API key at:",
  searchSettings: "Search Settings",
  rgPath: "Ripgrep Path",
  rgPathDesc: "Path to ripgrep (rg) executable. Leave empty for auto-detection. Typically /usr/bin/rg on Linux",
  // ── PDF Context Menu ──────────────────────────────────────────
  rename: "Rename",
  pdfRenamePrompt: "Enter new file name:",
  pdfRenamed: "PDF renamed",
  pdfRenameFailed: "Failed to rename PDF",
  pdfDeleteConfirm: "Are you sure you want to delete this PDF file?",
  pdfDeleted: "PDF file deleted",
  pdfDeleteFailed: "Failed to delete PDF file",
  // ── Batch operations ──────────────────────────────────────────
  batchDeleteConfirm: "Are you sure you want to delete the selected {n} literatures?",
  batchDeleteSuccess: "Deleted {n} literature(s)",
  generateGraph: "Generate Literature Graph",
  graphGenerated: "Literature graph generated ({n} entries)",
  graphCrossrefFailed: "Reference query failed, fell back to keyword links",
  graphWriteFailed: "Failed to generate literature graph",
  graphNoEntries: "No entries could be loaded to generate the graph",
  exportAttachments: "Export Attachments",
  exportChooseFolder: "Choose export folder",
  exportNoPdf: "The selected literature has no PDF attachments to export",
  exportPdfsSuccess: "Exported {n} PDF(s) to {path}",
  exportPdfsPartial: "{failed} file(s) failed to export",
  exportFailed: "Export failed",
  exportDesktopOnly: "Exporting attachments is only supported on desktop",
  exportToVault: "Export Selected to Vault\u2026",
  exportVaultPickTitle: "Choose target vault or directory",
  exportVaultPickPlaceholder: "Search vault name or path",
  exportVaultBrowse: "Browse other directory\u2026",
  exportVaultCurrent: "(current vault)",
  exportVaultSuccess: "Exported {n} entr(ies) ({d} data file(s), {p} PDF(s)) to {path}",
  exportVaultSkipped: "Skipped {count} file(s) already present at the target",
  exportVaultAllSkipped: "All {count} file(s) already exist at the target; nothing overwritten",
  exportVaultNoFiles: "The selected literature has no files to export",
  exportVaultFailedFiles: "{count} file(s) failed to be copied",
  exportVaultSame: "The target is the current vault; export cancelled",
  exportVaultDesktopOnly: "Exporting to another vault is only supported on desktop",
  // ── UI Labels ─────────────────────────────────────────────────
  folderLabel: "[Folder]",
  noMatchLiterature: "No matching literature",
  noMatchNotes: "No notes match the query",
  noMatchOcr: "No OCR full text matches the query",
  paginationTotal: "Total {n} literatures",
  paginationLatest: "Total {total} literatures, showing latest {shown}",
  paginationQuery: "Total {total} literatures, {matched} matched",
  paginationGroup: "Group: {count} literatures",
  paginationGroupQuery: "Group: {count} literatures, {matched} matched",
  paginationNoteQuery: "Total {total} literatures, {matched} matched in notes",
  paginationOcrQuery: "Total {total} literatures, {matched} matched in OCR full text",
  paginationGroupNoteQuery: "Group: {count} literatures, {matched} matched in notes",
  paginationGroupOcrQuery: "Group: {count} literatures, {matched} matched in OCR full text",
  // ── Context Menu ──────────────────────────────────────────────
  batchOperations: "Operations ({n})",
  selectItem: "Select",
  deselectItem: "Deselect",
  selectAllItem: "Select All",
  deselectAllItem: "Deselect All",
  deleteThisTitle: "Delete This Literature",
  batchDeleteTitle: "Delete Selected",
  // ── AI Analysis ─────────────────────────────────────────────────
  aiAnalyze: "AI Analysis",
  aiAnalyzing: "Analyzing with AI...",
  aiAnalysisNoteSaved: "AI analysis saved to note",
  aiAnalysisError: "AI analysis failed",
  aiAnalysisNoModel: "No Ollama model configured. Please set it in settings.",
  aiAnalysisNoEndpoint: "Ollama endpoint not configured",
  ollamaSettings: "AI Analysis (Ollama)",
  ollamaEndpoint: "Ollama Endpoint",
  ollamaEndpointDesc: "Ollama server URL (default: http://localhost:11434)",
  ollamaModel: "AI Model",
  ollamaModelDesc: "Select an Ollama model for literature analysis",
  ollamaRefreshModels: "Refresh Models",
  ollamaRefreshing: "Refreshing...",
  ollamaNoModels: "No models found. Make sure Ollama is running.",
  ollamaModelsFound: "Found {n} model(s)",
  ollamaPromptTemplate: "Analysis Prompt Template",
  ollamaPromptTemplateDesc: "Template for the AI analysis prompt. Use {{title}}, {{authors}}, {{journal}}, {{year}}, {{abstract}} as placeholders.",
  ollamaPromptPlaceholder: "Enter your analysis prompt template...",
  // ── OCR Text Extraction ─────────────────────────────────────────
  extractAllText: "Extract All Text",
  extractPages: "Extract Pages...",
  extractingText: "Extracting text from PDF...",
  extractingPageRange: "Extracting pages {first}-{last}...",
  textExtracted: "Text extracted",
  extractTextError: "Text extraction failed",
  noOcrTextAvailable: "No OCR text available. Extract first.",
  ocrModel: "OCR Model",
  ocrModelDesc: "Select an Ollama model for PDF text extraction (e.g. deepseek-ocr, glm-ocr)",
  ocrModePrompt: "OCR text already exists. How should the new extraction be handled?",
  ocrModeAppend: "Append",
  ocrModeOverwrite: "Overwrite",
  ocrModeHintRange: "Pages {first}-{last} will be extracted.",
  ocrModeHintAll: "All pages will be extracted.",
  pageRangePrompt: "Page Range",
  pageRangePlaceholder: "e.g. 1-10 or leave empty for all pages",
  pageRangeHint: 'Enter a page range like "3-8", a single page like "5", or leave empty for all pages.',
  pageRangeInvalid: 'Invalid page range. Use format like "3-8" or leave empty for all.',
  openOcrText: "Open OCR Text",
  openOcrTextFailed: "Failed to open OCR text",
  // ── Section-based AI Analysis ───────────────────────────────────
  aiAnalyzeIntroduction: "AI Analyze Introduction",
  aiAnalyzeResults: "AI Analyze Results",
  aiAnalyzeDiscussion: "AI Analyze Discussion",
  aiAnalysisPromptNotFound: "AI analysis prompt not found",
  // ── Concurrent Task ─────────────────────────────────────────────
  ollamaTaskRunning: "Another AI task is running. Please wait.",
  // ── Attachments column ─────────────────────────────────────────
  attachments: "Files",
  filterAttachments: "Show only entries with attachments",
  hasNote: "Has reading note",
  hasPdf: "Has PDF attachment",
  hasData: "Has data folder",
  hasOcrText: "Has OCR text extraction",
  // ── Stars (rank) column ─────────────────────────────────────────
  rank: "Stars",
  rankSet: "Set to {n} star(s)",
  rankClear: "Clear rank",
  // text to speech
  textToSpeech: "Text to Speech",
  // ── Group context menu ─────────────────────────────────────────
  addSubGroup: "Add Sub-group",
  editGroup: "Edit Group",
  deleteGroup: "Delete Group",
  // ── Citation formatting ─────────────────────────────────────
  citationSettings: "Citation Format",
  citationInlineFormat: "In-text Citation Format",
  citeOneAuthor: "One-author template",
  citeOneAuthorDesc: "Use {author}, {author1}, {year} placeholders",
  citeTwoAuthors: "Two-author template",
  citeTwoAuthorsDesc: "Use {author}, {author1}, {author2}, {year}",
  citeManyAuthors: "Three+ authors template",
  citeManyAuthorsDesc: "For 3+ authors, use {author1}, {year}",
  authorFormat: "Author name format",
  authorFormatApa: "Smith, J.",
  authorFormatLastOnly: "Smith",
  authorFormatFull: "John Smith",
  etAlToken: "Truncation token",
  bracketStyle: "Bracket style",
  biblioSettings: "Bibliography Format",
  biblioPreset: "Style preset",
  biblioPresetCustom: "Custom",
  biblioPresetAPA: "APA 7th",
  biblioPresetMLA: "MLA 9th",
  biblioPresetGB7714: "GB/T 7714",
  biblioPresetVancouver: "Vancouver",
  biblioTemplate: "Custom entry template",
  biblioTemplateDesc: "Use {author} {year} {title} {journal} {volume} {issue} {pages} {doi} {pmid} {citekey}",
  biblioSort: "Sort order",
  biblioSortOrder: "Citation order",
  biblioSortAuthor: "Author A-Z",
  biblioSortYearAsc: "Year ascending",
  biblioSortYearDesc: "Year descending",
  biblioNumbering: "Numbering",
  biblioNumberingNone: "None",
  biblioNumberingVancouver: "[1] [2] ...",
  biblioNumberingNumeric: "1. 2. ...",
  biblioNumberingCitekey: "[citekey]",
  biblioAuthorSep: "Author separator",
  biblioLastAuthorConn: "Last author connector",
  biblioMaxAuthors: "Max authors",
  insertCitation: "Insert citation",
  refreshBibliography: "Refresh bibliography",
  exportFormatted: "Export as submission file",
  biblioRefreshed: "Bibliography refreshed",
  biblioNoKeys: "No citation keys found",
  biblioEntryMissing: "no matching entry found",
  biblioMissingKeys: "No entry found for these citation keys: {keys}",
  exportComplete: "Exported to: ",
  fileExists: 'File "{name}" already exists. Overwrite?'
};

// src/lang/zh.ts
var zh = {
  pluginName: "\u6587\u732E\u7BA1\u7406",
  openLiterature: "\u6253\u5F00\u6587\u732E\u7BA1\u7406",
  importLiterature: "\u5BFC\u5165\u6587\u732E",
  importFileHint: "\u652F\u6301 BibTeX\uFF08.bib/.bibtex\uFF09\u3001CNKI\uFF08.txt\uFF09\u3001RIS\uFF08.ris\uFF09\u4E0E PubMed/MEDLINE\uFF08.nbib/.txt\uFF09\uFF0C\u6309\u6587\u4EF6\u5185\u5BB9\u81EA\u52A8\u8BC6\u522B\u683C\u5F0F",
  importFormatBibtex: "BibTeX \u683C\u5F0F",
  importFormatCnki: "CNKI \u683C\u5F0F",
  importFormatRis: "RIS \u683C\u5F0F",
  importFormatMedline: "PubMed/MEDLINE \u683C\u5F0F",
  importing: "\u6B63\u5728\u5BFC\u5165",
  imported: "\u5DF2\u5BFC\u5165",
  skipped: "\u8DF3\u8FC7",
  duplicated: "\u91CD\u590D",
  noLiterature: "\u672A\u627E\u5230\u53EF\u5BFC\u5165\u7684\u6587\u732E",
  importDeleteSource: "\u5BFC\u5165\u540E\u5220\u9664\u8BE5\u6587\u4EF6\uFF08\u79FB\u5165\u56DE\u6536\u7AD9\uFF09",
  importSourceDeleted: "\u6E90\u6587\u4EF6\u5DF2\u79FB\u5165\u56DE\u6536\u7AD9",
  importSourceDeleteFailed: "\u5BFC\u5165\u5B8C\u6210\uFF0C\u4F46\u5220\u9664\u6E90\u6587\u4EF6\u5931\u8D25",
  importSourceKept: "\u672A\u5BFC\u5165\u4EFB\u4F55\u6587\u732E\uFF0C\u6E90\u6587\u4EF6\u5DF2\u4FDD\u7559",
  addLiterature: "\u6DFB\u52A0\u6587\u732E",
  searchLiterature: "\u641C\u7D22\u6587\u732E",
  openLiteratureNote: "\u6253\u5F00\u6587\u732E\u7B14\u8BB0",
  createLiteratureCard: "\u521B\u5EFA\u6587\u732E\u5361\u7247",
  searchPlaceholder: "\u641C\u7D22\u6587\u732E\uFF0C\u793A\u4F8B\uFF1Aauxin and (receptor or &quot;transcription factor&quot;)",
  searchScopeAll: "\u5168\u90E8\u5B57\u6BB5",
  searchScopeAbstract: "\u6458\u8981",
  searchScopeTitle: "\u6807\u9898",
  searchScopeJournal: "\u671F\u520A",
  searchScopeAuthors: "\u4F5C\u8005",
  searchScopeNotes: "\u7B14\u8BB0",
  searchScopeFullText: "\u5168\u6587",
  searchScopeHint: "\u9650\u5B9A\u641C\u7D22\u8303\u56F4\uFF1A\u5168\u90E8\u5B57\u6BB5 / \u6458\u8981 / \u6807\u9898 / \u671F\u520A / \u4F5C\u8005 / \u7B14\u8BB0 / OCR \u5168\u6587",
  year: "\u5E74\u4EFD",
  author: "\u4F5C\u8005",
  title: "\u6807\u9898",
  journal: "\u671F\u520A",
  institution: "\u673A\u6784",
  issn: "ISSN",
  groups: "\u5206\u7EC4",
  groupTitle: "\u5206\u7EC4",
  detailAuthors: "\u4F5C\u8005",
  detailPublication: "\u51FA\u7248\u4FE1\u606F",
  detailIdentifier: "\u6807\u8BC6\u7B26",
  detailAbstract: "\u6458\u8981",
  detailKeywords: "\u5173\u952E\u8BCD",
  detailInstitution: "\u6240\u5C5E\u673A\u6784",
  detailFiles: "\u6587\u4EF6",
  literatureNotes: "\u6587\u732E\u7B14\u8BB0",
  openDataFolder: "\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939",
  createDataFolder: "\u65B0\u5EFA\u6570\u636E\u6587\u4EF6\u5939",
  dataFolder: "\u6570\u636E\u6587\u4EF6\u5939",
  edit: "\u7F16\u8F91",
  delete: "\u5220\u9664",
  loading: "\u52A0\u8F7D\u4E2D...",
  loadMore: "\u52A0\u8F7D\u66F4\u591A",
  width: "\u5BBD\u5EA6",
  height: "\u9AD8\u5EA6",
  selectLiterature: "\u8BF7\u9009\u62E9\u4E00\u7BC7\u6587\u732E\u67E5\u770B\u8BE6\u60C5",
  noAbstract: "\u65E0\u6458\u8981",
  noKeywords: "\u65E0\u5173\u952E\u8BCD",
  failedToLoad: "\u52A0\u8F7D\u6587\u732E\u8BE6\u60C5\u5931\u8D25",
  additionalData: "\u9644\u52A0\u6570\u636E",
  language: "\u663E\u793A\u8BED\u8A00",
  languageSystem: "\u8DDF\u968F\u7CFB\u7EDF",
  languageEnglish: "English",
  languageChinese: "\u7B80\u4F53\u4E2D\u6587",
  languageChineseTraditional: "\u7E41\u4F53\u4E2D\u6587",
  dictionaryLookup: "\u5B57\u5178\u67E5\u8BCD",
  hideButtonPanel: "\u9690\u85CF\u6309\u94AE\u9762\u677F",
  showButtonPanel: "\u663E\u793A\u6309\u94AE\u9762\u677F",
  fontSizeDesc: "\u5B57\u4F53\u5927\u5C0F\uFF0810-24px\uFF09",
  listFontSize: "\u5217\u8868\u5B57\u4F53\u5927\u5C0F",
  detailFontSize: "\u8BE6\u60C5\u5B57\u4F53\u5927\u5C0F",
  rootDir: "\u6839\u76EE\u5F55",
  papersDir: "\u8BBA\u6587\u76EE\u5F55",
  notesDir: "\u7B14\u8BB0\u76EE\u5F55",
  dataDir: "\u6570\u636E\u76EE\u5F55",
  configDir: "\u914D\u7F6E\u76EE\u5F55",
  settings: "\u8BBE\u7F6E",
  updatePdfIndex: "\u66F4\u65B0 PDF \u7D22\u5F15",
  updatePdfIndexHint: "\u91CD\u65B0\u626B\u63CF literatures/pdfs/ \u4E0E entries/\uFF0C\u91CD\u5EFA config/pdfIndex.json",
  pdfIndexUpdated: "PDF \u7D22\u5F15\u5DF2\u66F4\u65B0\uFF1A{files} \u4E2A\u6587\u4EF6\uFF0C{associated} \u4E2A\u5DF2\u5173\u8054",
  pdfIndexUpdateFailed: "\u66F4\u65B0 PDF \u7D22\u5F15\u5931\u8D25\uFF1A",
  openSettingsDesc: "\u5176\u4F59\u8BBE\u7F6E\uFF08\u5B57\u53F7\u3001\u641C\u7D22\u3001\u6A21\u677F\u3001Ollama\u3001\u5F15\u7528\u683C\u5F0F\u7B49\uFF09\u89C1\u6587\u732E\u89C6\u56FE\u5DE5\u5177\u680F\u7684 \u2699\uFE0F \u6309\u94AE\u3002",
  promptsTitle: "AI \u5206\u6790\u63D0\u793A\u8BCD",
  editPrompt: "\u7F16\u8F91\u63D0\u793A\u8BCD",
  resetPrompt: "\u91CD\u7F6E\u4E3A\u9ED8\u8BA4",
  resetPromptConfirm: "\u786E\u5B9A\u8981\u91CD\u7F6E\u8BE5\u63D0\u793A\u8BCD\u4E3A\u9ED8\u8BA4\u5185\u5BB9\u5417\uFF1F",
  manageGroups: "\u7BA1\u7406\u5206\u7EC4",
  pluginNotFound: "\u63D2\u4EF6\u5B9E\u4F8B\u83B7\u53D6\u5931\u8D25",
  templates: "\u6A21\u677F",
  noteTemplates: "\u7B14\u8BB0\u6A21\u677F",
  manageTemplates: "\u7BA1\u7406\u6A21\u677F",
  manageTemplatesDesc: "\u7BA1\u7406\u6587\u732E\u9605\u8BFB\u7B14\u8BB0\u6A21\u677F",
  manage: "\u7BA1\u7406",
  addTemplate: "\u6DFB\u52A0\u6A21\u677F",
  templateName: "\u6A21\u677F\u540D\u79F0",
  editTemplate: "\u7F16\u8F91\u6A21\u677F",
  defaultTemplate: "\u9ED8\u8BA4\u6A21\u677F",
  defaultTemplateDesc: "\u9009\u62E9\u9605\u8BFB\u7B14\u8BB0\u7684\u9ED8\u8BA4\u6A21\u677F",
  addTemplateDesc: "\u521B\u5EFA\u65B0\u7684\u9605\u8BFB\u7B14\u8BB0\u6A21\u677F",
  setAsDefault: "\u8BBE\u4E3A\u9ED8\u8BA4",
  deleteTemplateConfirm: "\u786E\u5B9A\u8981\u5220\u9664\u8FD9\u4E2A\u6A21\u677F\u5417\uFF1F",
  noTemplates: "\u6682\u65E0\u6A21\u677F",
  templateSaved: "\u6A21\u677F\u5DF2\u4FDD\u5B58",
  templateDeleted: "\u6A21\u677F\u5DF2\u5220\u9664",
  templateNameExists: "\u6A21\u677F\u540D\u79F0\u5DF2\u5B58\u5728",
  defaultTemplateSet: "\u9ED8\u8BA4\u6A21\u677F\u5DF2\u8BBE\u7F6E",
  template: "\u6A21\u677F",
  selectTemplate: "\u9009\u62E9\u6A21\u677F",
  createNote: "\u521B\u5EFA\u7B14\u8BB0",
  createNoteWithTemplate: "\u4F7F\u7528\u6A21\u677F\u521B\u5EFA\u7B14\u8BB0",
  noteCreated: "\u7B14\u8BB0\u5DF2\u521B\u5EFA",
  createNoteFailed: "\u521B\u5EFA\u7B14\u8BB0\u5931\u8D25",
  cancel: "\u53D6\u6D88",
  allLiterature: "\u5168\u90E8\u6587\u732E",
  newModifiedLiterature: "\u65B0/\u4FEE\u6587\u732E",
  allKeywords: "\u5168\u90E8\u5173\u952E\u8BCD",
  createLitFailed: "\u521B\u5EFA\u6587\u732E\u6587\u4EF6\u5931\u8D25",
  createLitError: "\u521B\u5EFA\u6587\u732E\u5931\u8D25",
  openNoteFailed: "\u65E0\u6CD5\u6253\u5F00\u7B14\u8BB0\u6587\u4EF6",
  openNoteError: "\u6253\u5F00\u7B14\u8BB0\u5931\u8D25",
  openDataFailed: "\u65E0\u6CD5\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939",
  openDataError: "\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939\u5931\u8D25",
  dataFolderNotExist: "\u6570\u636E\u6587\u4EF6\u5939\u4E0D\u5B58\u5728",
  createFolderConfirm: "\u662F\u5426\u521B\u5EFA\uFF1F",
  litFileNotFound: "\u6587\u732E\u6587\u4EF6\u4E0D\u5B58\u5728",
  openLitFailed: "\u6253\u5F00\u6587\u732E\u6587\u4EF6\u5931\u8D25",
  deleteConfirm: "\u786E\u5B9A\u8981\u5220\u9664\u8FD9\u7BC7\u6587\u732E\u5417\uFF1F\u6587\u4EF6\u5C06\u88AB\u5220\u9664\u3002",
  deleteHasAttachment: "\u65E0\u6CD5\u5220\u9664\uFF1A\u8BE5\u6587\u732E\u5B58\u5728PDF\u9644\u4EF6\u6216\u6570\u636E\u96C6",
  litDeleted: "\u6587\u732E\u5DF2\u5220\u9664",
  openPdfFailed: "\u65E0\u6CD5\u6253\u5F00PDF\u6587\u4EF6",
  noteNotFound: "\u7B14\u8BB0\u6587\u4EF6\u4E0D\u5B58\u5728\uFF0C\u662F\u5426\u521B\u5EFA\uFF1F",
  noteLabel: "\u7B14\u8BB0 {n}",
  newNote: "\u65B0\u5EFA\u7B14\u8BB0",
  noNotes: "\u6682\u65E0\u7B14\u8BB0",
  papersDirDesc: "PDF\u6587\u4EF6\u5B58\u653E\u76EE\u5F55",
  entriesDir: "\u6587\u732E\u8BB0\u5F55\u76EE\u5F55",
  entriesDirDesc: "\u6587\u732E\u5143\u6570\u636E\u8BB0\u5F55\u5B58\u653E\u76EE\u5F55",
  notesDirDesc: "\u7B14\u8BB0\u5B58\u653E\u76EE\u5F55",
  dataDirDesc: "\u9644\u52A0\u6570\u636E\u5B58\u653E\u76EE\u5F55",
  configDirDesc: "\u914D\u7F6E\u6587\u4EF6\u5B58\u653E\u76EE\u5F55",
  addGroup: "\u65B0\u5EFA\u5206\u7EC4",
  parentGroup: "\u7236\u5206\u7EC4",
  noParentGroup: "\u65E0\uFF08\u9876\u7EA7\u5206\u7EC4\uFF09",
  groupHasChildren: "\u8BE5\u5206\u7EC4\u4E0B\u6709\u5B50\u5206\u7EC4\uFF0C\u4E0D\u80FD\u8BBE\u4E3A\u5B50\u5206\u7EC4",
  deleteGroupConfirm: "\u786E\u5B9A\u8981\u5220\u9664\u5206\u7EC4\u300C{name}\u300D\u53CA\u5176\u6240\u6709\u5B50\u5206\u7EC4\u5417\uFF1F",
  groupDeleted: '\u5206\u7EC4"{name}"\u5DF2\u5220\u9664',
  groupName: "\u5206\u7EC4\u540D\u79F0",
  keywordsPrompt: "\u5173\u952E\u8BCD\uFF08\u9017\u53F7\u5206\u9694\uFF1B\u542B \\ ^ $ { } [ | \u6216 .* .+ .? \u7684\u5173\u952E\u8BCD\u6309\u6B63\u5219\u5339\u914D\uFF0C\u53EF\u7528 and/or/\u62EC\u53F7\uFF09",
  confirm: "\u786E\u5B9A",
  groupNameEmpty: "\u8BF7\u8F93\u5165\u5206\u7EC4\u540D\u79F0",
  newLitTip: "\u8BF7\u586B\u5199\u4EE5\u4E0B\u5FC5\u586B\u5B57\u6BB5",
  authorsTip: "\u7528\u9017\u53F7\u6216\u5206\u53F7\u5206\u9694",
  newLitInvalid: "\u8BF7\u6B63\u786E\u586B\u5199\u6240\u6709\u5FC5\u586B\u5B57\u6BB5",
  enterTitle: "\u8F93\u5165\u6587\u732E\u6807\u9898",
  enterAuthors: "\u8F93\u5165\u4F5C\u8005",
  enterYear: "\u8F93\u5165\u51FA\u7248\u5E74\u4EFD",
  enterJournal: "\u8F93\u5165\u671F\u520A\u540D\u79F0",
  enterAbstract: "\u8F93\u5165\u6458\u8981",
  authors: "\u4F5C\u8005",
  abstract: "\u6458\u8981",
  volume: "\u5377",
  issue: "\u671F",
  pages: "\u9875\u7801",
  doi: "DOI",
  url: "URL",
  fund: "\u57FA\u91D1",
  enterVolume: "\u8F93\u5165\u5377",
  enterIssue: "\u8F93\u5165\u671F",
  enterPages: "\u8F93\u5165\u9875\u7801\uFF08\u5982 123-130\uFF09",
  enterDoi: "\u8F93\u5165DOI",
  enterUrl: "\u9009\u586B\uFF0C\u5982 https://...",
  enterFund: "\u9009\u586B\uFF0C\u591A\u4E2A\u57FA\u91D1\u7528\u5206\u53F7\u5206\u9694",
  newLitUnknownAuthor: "\u4F5C\u8005\u4E0D\u80FD\u4E3A Unknown",
  newLitNoStableId: "\u65E0\u6CD5\u751F\u6210\u7A33\u5B9A\u7684\u6587\u732EID\uFF0C\u8BF7\u586B\u5199DOI\u6216\u9875\u7801",
  citation: "\u5F15\u7528\u683C\u5F0F",
  copy: "\u590D\u5236",
  copied: "\u5DF2\u590D\u5236\uFF01",
  expand: "\u5C55\u5F00",
  collapse: "\u6536\u8D77",
  addPdf: "\u6DFB\u52A0PDF",
  dropPdf: "\u62D6\u653EPDF\u6587\u4EF6\u5230\u6B64\u5904\u6216\u70B9\u51FB\u9009\u62E9",
  pdfFormat: "\u652F\u6301 .pdf \u683C\u5F0F",
  addPdfFailed: "\u6DFB\u52A0PDF\u5931\u8D25",
  pdfAdded: "\u5DF2\u6DFB\u52A0 {n} \u4E2A PDF \u6587\u4EF6",
  copyFile: "\u62F7\u8D1D\u6587\u4EF6",
  moveFile: "\u79FB\u52A8\u6587\u4EF6",
  pdfAddModePrompt: "\u9009\u62E9\u6DFB\u52A0\u65B9\u5F0F\uFF1A",
  moveFailedKeepSource: "\u79FB\u52A8\u5931\u8D25\uFF0C\u539F\u6587\u4EF6\u5DF2\u4FDD\u7559",
  pubmedSearch: "PubMed\u67E5\u8BE2",
  pubmedSearchPlaceholder: "\u8F93\u5165\u5173\u952E\u8BCD\u641C\u7D22PubMed...",
  pubmedSearchBtn: "\u641C\u7D22",
  pubmedSearching: "\u67E5\u8BE2\u4E2D...",
  pubmedNoResults: "\u672A\u627E\u5230\u76F8\u5173\u6587\u732E",
  pubmedSearchError: "\u67E5\u8BE2\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC",
  pubmedSearchPrompt: "\u5728\u4E0A\u65B9\u8F93\u5165\u5173\u952E\u8BCD\u641C\u7D22PubMed",
  pubmedSelectAll: "\u5168\u9009",
  pubmedDeselectAll: "\u53D6\u6D88\u5168\u9009",
  pubmedImportSelected: "\u5BFC\u5165\u9009\u4E2D ({n})",
  pubmedImporting: "\u5BFC\u5165\u4E2D...",
  pubmedImported: "\u5DF2\u5BFC\u5165 {n} \u7BC7\u6587\u732E",
  pubmedImportError: "\u5BFC\u5165\u5931\u8D25",
  pubmedSkipped: "{n} \u6761\u5DF2\u8DF3\u8FC7\uFF08\u5E93\u4E2D\u5DF2\u5B58\u5728\uFF09",
  pubmedFiltered: "\u5DF2\u5FFD\u7565 {n} \u6761\u65E0\u6548\u8BB0\u5F55\uFF08\u7F3A\u5C11\u6807\u9898/\u671F\u520A/\u4F5C\u8005\u6216\u65E0\u6CD5\u751F\u6210\u6587\u732EID\uFF09",
  pubmedAllDuplicate: "\u6240\u9009 {n} \u7BC7\u6587\u732E\u5747\u5DF2\u5BFC\u5165\u8FC7",
  pubmedTooManyResults: "\u67E5\u8BE2\u7ED3\u679C\u8FC7\u591A\uFF08{n}\u7BC7\uFF09\uFF0C\u8BF7\u4F7F\u7528\u66F4\u7CBE\u786E\u7684\u5173\u952E\u8BCD\u91CD\u65B0\u641C\u7D22",
  pubmedFetchProgress: "\u6B63\u5728\u83B7\u53D6\u6587\u732E\u8BB0\u5F55 {start}-{end}\uFF0C\u5171 {total} \u7BC7...",
  pubmedFetchError: "\u4ECEPubMed\u83B7\u53D6\u6587\u732E\u8BB0\u5F55\u5931\u8D25",
  pubmedApiKeySetting: "PubMed API\u5BC6\u94A5",
  pubmedApiKeyDesc: "\u63D0\u9AD8NCBI E-utilities\u8BF7\u6C42\u9891\u7387\u81F310\u6B21/\u79D2\u3002\u514D\u8D39\u83B7\u53D6API\u5BC6\u94A5\uFF1A",
  searchSettings: "\u641C\u7D22\u8BBE\u7F6E",
  rgPath: "Ripgrep \u8DEF\u5F84",
  rgPathDesc: "ripgrep (rg) \u7A0B\u5E8F\u8DEF\u5F84\uFF0C\u7559\u7A7A\u81EA\u52A8\u68C0\u6D4B\u3002Linux\u4E0B\u901A\u5E38\u4E3A /usr/bin/rg",
  // ── PDF 右键菜单 ────────────────────────────────────────────
  rename: "\u91CD\u547D\u540D",
  pdfRenamePrompt: "\u8BF7\u8F93\u5165\u65B0\u6587\u4EF6\u540D\uFF1A",
  pdfRenamed: "PDF \u6587\u4EF6\u5DF2\u91CD\u547D\u540D",
  pdfRenameFailed: "\u91CD\u547D\u540D PDF \u6587\u4EF6\u5931\u8D25",
  pdfDeleteConfirm: "\u786E\u5B9A\u8981\u5220\u9664\u6B64 PDF \u6587\u4EF6\u5417\uFF1F",
  pdfDeleted: "PDF \u6587\u4EF6\u5DF2\u5220\u9664",
  pdfDeleteFailed: "\u5220\u9664 PDF \u6587\u4EF6\u5931\u8D25",
  // ── Batch operations ──────────────────────────────────────────
  batchDeleteConfirm: "\u786E\u5B9A\u8981\u5220\u9664\u9009\u4E2D\u7684 {n} \u7BC7\u6587\u732E\u5417\uFF1F",
  batchDeleteSuccess: "\u5DF2\u5220\u9664 {n} \u7BC7\u6587\u732E",
  generateGraph: "\u751F\u6210\u6587\u732E\u56FE\u8C31",
  graphGenerated: "\u6587\u732E\u56FE\u8C31\u5DF2\u751F\u6210\uFF0C\u5171 {n} \u7BC7",
  exportAttachments: "\u5BFC\u51FA\u9644\u4EF6",
  exportChooseFolder: "\u9009\u62E9\u5BFC\u51FA\u76EE\u5F55",
  exportNoPdf: "\u6240\u9009\u6587\u732E\u6CA1\u6709\u53EF\u5BFC\u51FA\u7684 PDF \u9644\u4EF6",
  exportPdfsSuccess: "\u5DF2\u5BFC\u51FA {n} \u4E2A PDF \u5230 {path}",
  exportPdfsPartial: "\u6709 {failed} \u4E2A\u6587\u4EF6\u5BFC\u51FA\u5931\u8D25",
  exportFailed: "\u5BFC\u51FA\u5931\u8D25",
  exportDesktopOnly: "\u4EC5\u684C\u9762\u7AEF\u652F\u6301\u5BFC\u51FA\u9644\u4EF6",
  exportToVault: "\u5BFC\u51FA\u9009\u5B9A\u6587\u732E\u5230\u2026",
  exportVaultPickTitle: "\u9009\u62E9\u76EE\u6807\u4ED3\u5E93\u6216\u76EE\u5F55",
  exportVaultPickPlaceholder: "\u641C\u7D22\u4ED3\u5E93\u540D\u79F0\u6216\u8DEF\u5F84",
  exportVaultBrowse: "\u6D4F\u89C8\u5176\u4ED6\u76EE\u5F55\u2026",
  exportVaultCurrent: "\uFF08\u5F53\u524D\u4ED3\u5E93\uFF09",
  exportVaultSuccess: "\u5DF2\u5BFC\u51FA {n} \u7BC7\u6587\u732E\uFF08\u6570\u636E\u6587\u4EF6 {d} \u4E2A\u3001PDF {p} \u4E2A\uFF09\u5230 {path}",
  exportVaultSkipped: "\u8DF3\u8FC7 {count} \u4E2A\u76EE\u6807\u5DF2\u5B58\u5728\u7684\u6587\u4EF6",
  exportVaultAllSkipped: "\u76EE\u6807\u5DF2\u5B58\u5728\u5168\u90E8 {count} \u4E2A\u6587\u4EF6\uFF0C\u672A\u8986\u76D6",
  exportVaultNoFiles: "\u6240\u9009\u6587\u732E\u6CA1\u6709\u53EF\u5BFC\u51FA\u7684\u6587\u4EF6",
  exportVaultFailedFiles: "{count} \u4E2A\u6587\u4EF6\u590D\u5236\u5931\u8D25",
  exportVaultSame: "\u6240\u9009\u76EE\u6807\u5C31\u662F\u5F53\u524D\u4ED3\u5E93\uFF0C\u5DF2\u53D6\u6D88",
  exportVaultDesktopOnly: "\u4EC5\u684C\u9762\u7AEF\u652F\u6301\u5BFC\u51FA\u5230\u5176\u4ED6\u4ED3\u5E93",
  graphCrossrefFailed: "\u5F15\u7528\u67E5\u8BE2\u5931\u8D25\uFF0C\u5DF2\u964D\u7EA7\u4E3A\u5173\u952E\u8BCD\u8FDE\u7EBF",
  graphWriteFailed: "\u6587\u732E\u56FE\u8C31\u751F\u6210\u5931\u8D25",
  graphNoEntries: "\u672A\u80FD\u52A0\u8F7D\u4EFB\u4F55\u6587\u732E\uFF0C\u65E0\u6CD5\u751F\u6210\u56FE\u8C31",
  // ── UI Labels ─────────────────────────────────────────────────
  folderLabel: "[\u6587\u4EF6\u5939]",
  noMatchLiterature: "\u6CA1\u6709\u627E\u5230\u5339\u914D\u7684\u6587\u732E",
  noMatchNotes: "\u6CA1\u6709\u627E\u5230\u5339\u914D\u7684\u7B14\u8BB0",
  noMatchOcr: "\u6CA1\u6709\u627E\u5230\u5339\u914D\u7684 OCR \u5168\u6587",
  paginationTotal: "\u5171 {n} \u7BC7\u6587\u732E",
  paginationLatest: "\u5171 {total} \u7BC7\u6587\u732E\uFF0C\u663E\u793A\u6700\u65B0 {shown} \u7BC7",
  paginationQuery: "\u5171 {total} \u7BC7\u6587\u732E\uFF0C\u67E5\u8BE2\u5339\u914D {matched} \u7BC7",
  paginationGroup: "\u672C\u7EC4\u6587\u732E\u5171 {count} \u7BC7",
  paginationGroupQuery: "\u672C\u7EC4\u6587\u732E\u5171 {count} \u7BC7\uFF0C\u67E5\u8BE2\u5339\u914D {matched} \u7BC7",
  paginationNoteQuery: "\u5171 {total} \u7BC7\u6587\u732E\uFF0C\u7B14\u8BB0\u5185\u5BB9\u5339\u914D {matched} \u7BC7",
  paginationOcrQuery: "\u5171 {total} \u7BC7\u6587\u732E\uFF0COCR \u5168\u6587\u5339\u914D {matched} \u7BC7",
  paginationGroupNoteQuery: "\u672C\u7EC4\u6587\u732E\u5171 {count} \u7BC7\uFF0C\u7B14\u8BB0\u5185\u5BB9\u5339\u914D {matched} \u7BC7",
  paginationGroupOcrQuery: "\u672C\u7EC4\u6587\u732E\u5171 {count} \u7BC7\uFF0COCR \u5168\u6587\u5339\u914D {matched} \u7BC7",
  // ── Context Menu ──────────────────────────────────────────────
  batchOperations: "\u9009\u5B9A\u6587\u732E\u64CD\u4F5C ({n})",
  selectItem: "\u9009\u62E9",
  deselectItem: "\u4E0D\u9009\u6B64\u6761",
  selectAllItem: "\u5168\u9009",
  deselectAllItem: "\u53D6\u6D88\u5DF2\u9009",
  deleteThisTitle: "\u5220\u9664\u6B64\u6587\u732E",
  batchDeleteTitle: "\u5220\u9664\u9009\u5B9A\u6587\u732E",
  // ── AI 分析 ──────────────────────────────────────────────────
  aiAnalyze: "AI \u5206\u6790",
  aiAnalyzing: "\u6B63\u5728\u4F7F\u7528 AI \u5206\u6790...",
  aiAnalysisNoteSaved: "AI \u5206\u6790\u7ED3\u679C\u5DF2\u4FDD\u5B58\u5230\u7B14\u8BB0",
  aiAnalysisError: "AI \u5206\u6790\u5931\u8D25",
  aiAnalysisNoModel: "\u672A\u914D\u7F6E Ollama \u6A21\u578B\uFF0C\u8BF7\u5728\u8BBE\u7F6E\u4E2D\u914D\u7F6E",
  aiAnalysisNoEndpoint: "\u672A\u914D\u7F6E Ollama \u5730\u5740",
  ollamaSettings: "AI \u5206\u6790\uFF08Ollama\uFF09",
  ollamaEndpoint: "Ollama \u5730\u5740",
  ollamaEndpointDesc: "Ollama \u670D\u52A1\u5730\u5740\uFF08\u9ED8\u8BA4\uFF1Ahttp://localhost:11434\uFF09",
  ollamaModel: "AI \u6A21\u578B",
  ollamaModelDesc: "\u9009\u62E9\u7528\u4E8E\u6587\u732E\u5206\u6790\u7684 Ollama \u6A21\u578B",
  ollamaRefreshModels: "\u5237\u65B0\u6A21\u578B\u5217\u8868",
  ollamaRefreshing: "\u5237\u65B0\u4E2D...",
  ollamaNoModels: "\u672A\u627E\u5230\u6A21\u578B\uFF0C\u8BF7\u786E\u4FDD Ollama \u6B63\u5728\u8FD0\u884C",
  ollamaModelsFound: "\u627E\u5230 {n} \u4E2A\u6A21\u578B",
  ollamaPromptTemplate: "\u5206\u6790\u63D0\u793A\u8BCD\u6A21\u677F",
  ollamaPromptTemplateDesc: "AI \u5206\u6790\u63D0\u793A\u8BCD\u6A21\u677F\u3002\u4F7F\u7528 {{title}}\u3001{{authors}}\u3001{{journal}}\u3001{{year}}\u3001{{abstract}} \u4F5C\u4E3A\u5360\u4F4D\u7B26\u3002",
  ollamaPromptPlaceholder: "\u8F93\u5165\u4F60\u7684\u5206\u6790\u63D0\u793A\u8BCD\u6A21\u677F...",
  // ── OCR 文本提取 ────────────────────────────────────────────────
  extractAllText: "\u63D0\u53D6\u5168\u90E8\u6587\u672C",
  extractPages: "\u63D0\u53D6\u6307\u5B9A\u9875...",
  extractingText: "\u6B63\u5728\u4ECEPDF\u4E2D\u63D0\u53D6\u6587\u672C...",
  extractingPageRange: "\u6B63\u5728\u63D0\u53D6\u7B2C {first}-{last} \u9875...",
  textExtracted: "\u6587\u672C\u63D0\u53D6\u5B8C\u6210",
  extractTextError: "\u6587\u672C\u63D0\u53D6\u5931\u8D25",
  noOcrTextAvailable: "\u6682\u65E0\u63D0\u53D6\u7684OCR\u6587\u672C\u3002\u8BF7\u5148\u63D0\u53D6\u6587\u5B57\u3002",
  ocrModel: "OCR \u6A21\u578B",
  ocrModelDesc: "\u9009\u62E9\u7528\u4E8E PDF \u6587\u672C\u63D0\u53D6\u7684 Ollama \u6A21\u578B\uFF08\u4F8B\u5982 deepseek-ocr\u3001glm-ocr\uFF09",
  ocrModePrompt: "OCR \u6587\u672C\u5DF2\u5B58\u5728\uFF0C\u8BF7\u9009\u62E9\u5904\u7406\u65B9\u5F0F",
  ocrModeAppend: "\u8FFD\u52A0",
  ocrModeOverwrite: "\u8986\u76D6",
  ocrModeHintRange: "\u5C06\u63D0\u53D6\u7B2C {first}-{last} \u9875",
  ocrModeHintAll: "\u5C06\u63D0\u53D6\u5168\u90E8\u9875\u9762",
  pageRangePrompt: "\u9875\u7801\u8303\u56F4",
  pageRangePlaceholder: "\u4F8B\u5982 1-10\uFF0C\u7559\u7A7A\u4E3A\u5168\u90E8",
  pageRangeHint: '\u8F93\u5165\u9875\u7801\u8303\u56F4\u5982 "3-8"\u3001\u5355\u9875 "5"\uFF0C\u6216\u7559\u7A7A\u63D0\u53D6\u5168\u90E8\u9875\u9762\u3002',
  pageRangeInvalid: '\u9875\u7801\u8303\u56F4\u65E0\u6548\uFF0C\u8BF7\u4F7F\u7528 "3-8" \u683C\u5F0F\u6216\u7559\u7A7A\u3002',
  openOcrText: "\u6253\u5F00OCR\u6587\u672C",
  openOcrTextFailed: "\u65E0\u6CD5\u6253\u5F00OCR\u6587\u672C",
  // ── 分段 AI 分析 ────────────────────────────────────────────────
  aiAnalyzeIntroduction: "AI \u5206\u6790\u5F15\u8A00",
  aiAnalyzeResults: "AI \u5206\u6790\u7ED3\u679C",
  aiAnalyzeDiscussion: "AI \u5206\u6790\u8BA8\u8BBA",
  aiAnalysisPromptNotFound: "\u672A\u627E\u5230 AI \u5206\u6790\u63D0\u793A\u8BCD",
  // ── 并发任务 ─────────────────────────────────────────────────────
  ollamaTaskRunning: "\u53E6\u4E00\u4E2A AI \u4EFB\u52A1\u6B63\u5728\u8FD0\u884C\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210\u540E\u91CD\u8BD5\u3002",
  // ── 附件列 ──────────────────────────────────────────────────
  attachments: "\u9644\u4EF6",
  filterAttachments: "\u4EC5\u663E\u793A\u6709\u9644\u4EF6",
  hasNote: "\u6709\u9605\u8BFB\u7B14\u8BB0",
  hasPdf: "\u6709PDF\u9644\u4EF6",
  hasData: "\u6709\u6570\u636E\u6587\u4EF6\u5939",
  hasOcrText: "\u6709\u63D0\u53D6\u7684OCR\u6587\u672C",
  // ── 星标列 ──────────────────────────────────────────────────
  rank: "\u661F\u6807",
  rankSet: "\u70B9\u51FB\u8BBE\u4E3A {n} \u661F",
  rankClear: "\u6E05\u9664\u661F\u6807",
  // text to speech
  textToSpeech: "\u6587\u672C\u8F6C\u8BED\u97F3",
  // ── 分组右键菜单 ────────────────────────────────────────────
  addSubGroup: "\u6DFB\u52A0\u5B50\u5206\u7EC4",
  editGroup: "\u7F16\u8F91\u5206\u7EC4",
  deleteGroup: "\u5220\u9664\u5206\u7EC4",
  // ── Citation formatting ─────────────────────────────────────
  citationSettings: "\u5F15\u7528\u683C\u5F0F",
  citationInlineFormat: "\u884C\u5185\u5F15\u7528\u683C\u5F0F",
  citeOneAuthor: "\u5355\u4F5C\u8005\u6A21\u677F",
  citeOneAuthorDesc: "\u4F7F\u7528 {author}\u3001{author1}\u3001{year} \u5360\u4F4D\u7B26",
  citeTwoAuthors: "\u53CC\u4F5C\u8005\u6A21\u677F",
  citeTwoAuthorsDesc: "\u4F7F\u7528 {author}\u3001{author1}\u3001{author2}\u3001{year} \u5360\u4F4D\u7B26",
  citeManyAuthors: "\u591A\u4F5C\u8005\u6A21\u677F",
  citeManyAuthorsDesc: "\u4E09\u4F5C\u8005\u53CA\u4EE5\u4E0A\uFF0C\u4F7F\u7528 {author1}\u3001{year} \u5360\u4F4D\u7B26",
  authorFormat: "\u4F5C\u8005\u59D3\u540D\u683C\u5F0F",
  authorFormatApa: "Smith, J.",
  authorFormatLastOnly: "Smith",
  authorFormatFull: "John Smith",
  etAlToken: "\u7701\u7565\u6807\u8BC6",
  bracketStyle: "\u62EC\u53F7\u6837\u5F0F",
  biblioSettings: "\u53C2\u8003\u6587\u732E\u5217\u8868\u683C\u5F0F",
  biblioPreset: "\u9884\u8BBE\u6837\u5F0F",
  biblioPresetCustom: "\u81EA\u5B9A\u4E49",
  biblioPresetAPA: "APA 7th",
  biblioPresetMLA: "MLA 9th",
  biblioPresetGB7714: "GB/T 7714",
  biblioPresetVancouver: "Vancouver",
  biblioTemplate: "\u81EA\u5B9A\u4E49\u6761\u76EE\u6A21\u677F",
  biblioTemplateDesc: "\u4F7F\u7528 {author} {year} {title} {journal} {volume} {issue} {pages} {doi} {pmid} {citekey} \u5360\u4F4D\u7B26",
  biblioSort: "\u6392\u5E8F\u65B9\u5F0F",
  biblioSortOrder: "\u5F15\u7528\u987A\u5E8F",
  biblioSortAuthor: "\u4F5C\u8005\u540D A-Z",
  biblioSortYearAsc: "\u5E74\u4EFD \u5347\u5E8F",
  biblioSortYearDesc: "\u5E74\u4EFD \u964D\u5E8F",
  biblioNumbering: "\u7F16\u53F7\u65B9\u5F0F",
  biblioNumberingNone: "\u65E0\u7F16\u53F7",
  biblioNumberingVancouver: "[1] [2] ...",
  biblioNumberingNumeric: "1. 2. ...",
  biblioNumberingCitekey: "[citekey]",
  biblioAuthorSep: "\u4F5C\u8005\u5206\u9694\u7B26",
  biblioLastAuthorConn: "\u672B\u4F4D\u4F5C\u8005\u8FDE\u63A5\u8BCD",
  biblioMaxAuthors: "\u6700\u5927\u4F5C\u8005\u6570",
  insertCitation: "\u63D2\u5165\u5F15\u7528",
  refreshBibliography: "\u5237\u65B0\u53C2\u8003\u6587\u732E\u5217\u8868",
  exportFormatted: "\u5BFC\u51FA\u4E3A\u6295\u7A3F\u6587\u4EF6",
  biblioRefreshed: "\u53C2\u8003\u6587\u732E\u5217\u8868\u5DF2\u5237\u65B0",
  biblioNoKeys: "\u5F53\u524D\u7B14\u8BB0\u4E2D\u672A\u627E\u5230\u5F15\u7528\u952E",
  biblioEntryMissing: "\u672A\u627E\u5230\u5BF9\u5E94\u6587\u732E",
  biblioMissingKeys: "\u4EE5\u4E0B\u5F15\u7528\u952E\u672A\u627E\u5230\u5BF9\u5E94\u6587\u732E\uFF1A{keys}",
  exportComplete: "\u5DF2\u5BFC\u51FA\u5230\uFF1A",
  fileExists: '\u6587\u4EF6 "{name}" \u5DF2\u5B58\u5728\uFF0C\u662F\u5426\u8986\u76D6\uFF1F'
};

// src/lang/zh-TW.ts
var zhTW = {
  pluginName: "\u6587\u737B\u7BA1\u7406",
  openLiterature: "\u958B\u555F\u6587\u737B\u7BA1\u7406",
  importLiterature: "\u532F\u5165\u6587\u737B",
  importFileHint: "\u652F\u63F4 BibTeX\uFF08.bib/.bibtex\uFF09\u3001CNKI\uFF08.txt\uFF09\u3001RIS\uFF08.ris\uFF09\u8207 PubMed/MEDLINE\uFF08.nbib/.txt\uFF09\uFF0C\u4F9D\u6A94\u6848\u5167\u5BB9\u81EA\u52D5\u8FA8\u8B58\u683C\u5F0F",
  importFormatBibtex: "BibTeX \u683C\u5F0F",
  importFormatCnki: "CNKI \u683C\u5F0F",
  importFormatRis: "RIS \u683C\u5F0F",
  importFormatMedline: "PubMed/MEDLINE \u683C\u5F0F",
  importing: "\u6B63\u5728\u532F\u5165",
  imported: "\u5DF2\u532F\u5165",
  skipped: "\u7565\u904E",
  duplicated: "\u91CD\u8907",
  noLiterature: "\u672A\u627E\u5230\u53EF\u532F\u5165\u7684\u6587\u737B",
  importDeleteSource: "\u532F\u5165\u5F8C\u522A\u9664\u8A72\u6A94\u6848\uFF08\u79FB\u81F3\u8CC7\u6E90\u56DE\u6536\u7B52\uFF09",
  importSourceDeleted: "\u4F86\u6E90\u6A94\u6848\u5DF2\u79FB\u81F3\u8CC7\u6E90\u56DE\u6536\u7B52",
  importSourceDeleteFailed: "\u532F\u5165\u5B8C\u6210\uFF0C\u4F46\u522A\u9664\u4F86\u6E90\u6A94\u6848\u5931\u6557",
  importSourceKept: "\u672A\u532F\u5165\u4EFB\u4F55\u6587\u737B\uFF0C\u4F86\u6E90\u6A94\u6848\u5DF2\u4FDD\u7559",
  addLiterature: "\u65B0\u589E\u6587\u737B",
  searchLiterature: "\u641C\u5C0B\u6587\u737B",
  openLiteratureNote: "\u958B\u555F\u6587\u737B\u7B46\u8A18",
  createLiteratureCard: "\u5EFA\u7ACB\u6587\u737B\u5361\u7247",
  searchPlaceholder: "\u641C\u5C0B\u6587\u737B\uFF0C\u793A\u4F8B\uFF1Aauxin and (receptor or &quot;transcription factor&quot;)",
  searchScopeAll: "\u5168\u90E8\u6B04\u4F4D",
  searchScopeAbstract: "\u6458\u8981",
  searchScopeTitle: "\u6A19\u984C",
  searchScopeJournal: "\u671F\u520A",
  searchScopeAuthors: "\u4F5C\u8005",
  searchScopeNotes: "\u7B46\u8A18",
  searchScopeFullText: "\u5168\u6587",
  searchScopeHint: "\u9650\u5B9A\u641C\u5C0B\u7BC4\u570D\uFF1A\u5168\u90E8\u6B04\u4F4D / \u6458\u8981 / \u6A19\u984C / \u671F\u520A / \u4F5C\u8005 / \u7B46\u8A18 / OCR \u5168\u6587",
  year: "\u5E74\u4EFD",
  author: "\u4F5C\u8005",
  title: "\u6A19\u984C",
  journal: "\u671F\u520A",
  institution: "\u6A5F\u69CB",
  issn: "ISSN",
  groups: "\u5206\u7D44",
  groupTitle: "\u5206\u7D44",
  detailAuthors: "\u4F5C\u8005",
  detailPublication: "\u51FA\u7248\u8CC7\u8A0A",
  detailIdentifier: "\u6A19\u8B58\u7B26",
  detailAbstract: "\u6458\u8981",
  detailKeywords: "\u95DC\u9375\u8A5E",
  detailInstitution: "\u6240\u5C6C\u6A5F\u69CB",
  detailFiles: "\u6A94\u6848",
  literatureNotes: "\u6587\u737B\u7B46\u8A18",
  openDataFolder: "\u958B\u555F\u8CC7\u6599\u8CC7\u6599\u593E",
  createDataFolder: "\u65B0\u5EFA\u8CC7\u6599\u8CC7\u6599\u593E",
  dataFolder: "\u8CC7\u6599\u593E",
  edit: "\u7DE8\u8F2F",
  delete: "\u522A\u9664",
  loading: "\u8F09\u5165\u4E2D...",
  loadMore: "\u8F09\u5165\u66F4\u591A",
  width: "\u5BEC\u5EA6",
  height: "\u9AD8\u5EA6",
  selectLiterature: "\u8ACB\u9078\u64C7\u4E00\u7BC7\u6587\u737B\u67E5\u770B\u8A73\u60C5",
  noAbstract: "\u7121\u6458\u8981",
  noKeywords: "\u7121\u95DC\u9375\u8A5E",
  failedToLoad: "\u8F09\u5165\u6587\u737B\u8A73\u60C5\u5931\u6557",
  additionalData: "\u9644\u52A0\u8CC7\u6599",
  language: "\u986F\u793A\u8A9E\u8A00",
  languageSystem: "\u8DDF\u96A8\u7CFB\u7D71",
  languageEnglish: "English",
  languageChinese: "\u7C21\u9AD4\u4E2D\u6587",
  languageChineseTraditional: "\u7E41\u9AD4\u4E2D\u6587",
  dictionaryLookup: "\u5B57\u5178\u67E5\u8A5E",
  hideButtonPanel: "\u96B1\u85CF\u6309\u9215\u9762\u677F",
  showButtonPanel: "\u986F\u793A\u6309\u9215\u9762\u677F",
  fontSizeDesc: "\u5B57\u9AD4\u5927\u5C0F\uFF0810-24px\uFF09",
  listFontSize: "\u5217\u8868\u5B57\u9AD4\u5927\u5C0F",
  detailFontSize: "\u8A73\u60C5\u5B57\u9AD4\u5927\u5C0F",
  rootDir: "\u6839\u76EE\u9304",
  papersDir: "\u8AD6\u6587\u76EE\u9304",
  notesDir: "\u7B46\u8A18\u76EE\u9304",
  dataDir: "\u8CC7\u6599\u76EE\u9304",
  configDir: "\u914D\u7F6E\u76EE\u9304",
  settings: "\u8A2D\u5B9A",
  updatePdfIndex: "\u66F4\u65B0 PDF \u7D22\u5F15",
  updatePdfIndexHint: "\u91CD\u65B0\u6383\u63CF literatures/pdfs/ \u8207 entries/\uFF0C\u91CD\u5EFA config/pdfIndex.json",
  pdfIndexUpdated: "PDF \u7D22\u5F15\u5DF2\u66F4\u65B0\uFF1A{files} \u500B\u6A94\u6848\uFF0C{associated} \u500B\u5DF2\u95DC\u806F",
  pdfIndexUpdateFailed: "\u66F4\u65B0 PDF \u7D22\u5F15\u5931\u6557\uFF1A",
  openSettingsDesc: "\u5176\u9918\u8A2D\u5B9A\uFF08\u5B57\u865F\u3001\u641C\u5C0B\u3001\u6A21\u677F\u3001Ollama\u3001\u5F15\u7528\u683C\u5F0F\u7B49\uFF09\u898B\u6587\u737B\u6AA2\u8996\u5DE5\u5177\u5217\u7684 \u2699\uFE0F \u6309\u9215\u3002",
  promptsTitle: "AI \u5206\u6790\u63D0\u793A\u8A5E",
  editPrompt: "\u7DE8\u8F2F\u63D0\u793A\u8A5E",
  resetPrompt: "\u91CD\u8A2D\u70BA\u9810\u8A2D",
  resetPromptConfirm: "\u78BA\u5B9A\u8981\u5C07\u8A72\u63D0\u793A\u8A5E\u91CD\u8A2D\u70BA\u9810\u8A2D\u5167\u5BB9\u55CE\uFF1F",
  manageGroups: "\u7BA1\u7406\u5206\u7D44",
  pluginNotFound: "\u53D6\u5F97\u5916\u639B\u5BE6\u4F8B\u5931\u6557",
  templates: "\u6A21\u677F",
  noteTemplates: "\u7B46\u8A18\u6A21\u677F",
  manageTemplates: "\u7BA1\u7406\u6A21\u677F",
  manageTemplatesDesc: "\u7BA1\u7406\u6587\u737B\u95B1\u8B80\u7B46\u8A18\u6A21\u677F",
  manage: "\u7BA1\u7406",
  addTemplate: "\u65B0\u589E\u6A21\u677F",
  templateName: "\u6A21\u677F\u540D\u7A31",
  editTemplate: "\u7DE8\u8F2F\u6A21\u677F",
  defaultTemplate: "\u9810\u8A2D\u6A21\u677F",
  defaultTemplateDesc: "\u9078\u64C7\u95B1\u8B80\u7B46\u8A18\u7684\u9810\u8A2D\u6A21\u677F",
  addTemplateDesc: "\u5EFA\u7ACB\u65B0\u7684\u95B1\u8B80\u7B46\u8A18\u6A21\u677F",
  setAsDefault: "\u8A2D\u70BA\u9810\u8A2D",
  deleteTemplateConfirm: "\u78BA\u5B9A\u8981\u522A\u9664\u9019\u500B\u6A21\u677F\u55CE\uFF1F",
  noTemplates: "\u66AB\u7121\u6A21\u677F",
  templateSaved: "\u6A21\u677F\u5DF2\u5132\u5B58",
  templateDeleted: "\u6A21\u677F\u5DF2\u522A\u9664",
  templateNameExists: "\u6A21\u677F\u540D\u7A31\u5DF2\u5B58\u5728",
  defaultTemplateSet: "\u9810\u8A2D\u6A21\u677F\u5DF2\u8A2D\u5B9A",
  template: "\u6A21\u677F",
  selectTemplate: "\u9078\u64C7\u6A21\u677F",
  createNote: "\u5EFA\u7ACB\u7B46\u8A18",
  createNoteWithTemplate: "\u4F7F\u7528\u6A21\u677F\u5EFA\u7ACB\u7B46\u8A18",
  noteCreated: "\u7B46\u8A18\u5DF2\u5EFA\u7ACB",
  createNoteFailed: "\u5EFA\u7ACB\u7B46\u8A18\u5931\u6557",
  cancel: "\u53D6\u6D88",
  allLiterature: "\u5168\u90E8\u6587\u737B",
  newModifiedLiterature: "\u65B0/\u4FEE\u6587\u737B",
  allKeywords: "\u5168\u90E8\u95DC\u9375\u8A5E",
  createLitFailed: "\u5EFA\u7ACB\u6587\u737B\u6A94\u6848\u5931\u6557",
  createLitError: "\u5EFA\u7ACB\u6587\u737B\u5931\u6557",
  openNoteFailed: "\u7121\u6CD5\u958B\u555F\u7B46\u8A18\u6A94\u6848",
  openNoteError: "\u958B\u555F\u7B46\u8A18\u5931\u6557",
  openDataFailed: "\u7121\u6CD5\u958B\u555F\u8CC7\u6599\u8CC7\u6599\u593E",
  openDataError: "\u958B\u555F\u8CC7\u6599\u8CC7\u6599\u593E\u5931\u6557",
  dataFolderNotExist: "\u8CC7\u6599\u8CC7\u6599\u593E\u4E0D\u5B58\u5728",
  createFolderConfirm: "\u662F\u5426\u5EFA\u7ACB\uFF1F",
  litFileNotFound: "\u6587\u737B\u6A94\u6848\u4E0D\u5B58\u5728",
  openLitFailed: "\u958B\u555F\u6587\u737B\u6A94\u6848\u5931\u6557",
  deleteConfirm: "\u78BA\u5B9A\u8981\u522A\u9664\u9019\u7BC7\u6587\u737B\u55CE\uFF1F\u6A94\u6848\u5C07\u88AB\u522A\u9664\u3002",
  deleteHasAttachment: "\u7121\u6CD5\u522A\u9664\uFF1A\u8A72\u6587\u737B\u5B58\u5728PDF\u9644\u4EF6\u6216\u8CC7\u6599\u96C6",
  litDeleted: "\u6587\u737B\u5DF2\u522A\u9664",
  openPdfFailed: "\u7121\u6CD5\u958B\u555FPDF\u6A94\u6848",
  noteNotFound: "\u7B46\u8A18\u6A94\u6848\u4E0D\u5B58\u5728\uFF0C\u662F\u5426\u5EFA\u7ACB\uFF1F",
  noteLabel: "\u7B46\u8A18 {n}",
  newNote: "\u65B0\u589E\u7B46\u8A18",
  noNotes: "\u66AB\u7121\u7B46\u8A18",
  papersDirDesc: "PDF\u6A94\u6848\u5B58\u653E\u76EE\u9304",
  entriesDir: "\u6587\u737B\u8A18\u9304\u76EE\u9304",
  entriesDirDesc: "\u6587\u737B\u5143\u6578\u64DA\u8A18\u9304\u5B58\u653E\u76EE\u9304",
  notesDirDesc: "\u7B46\u8A18\u5B58\u653E\u76EE\u9304",
  dataDirDesc: "\u9644\u52A0\u6578\u64DA\u5B58\u653E\u76EE\u9304",
  configDirDesc: "\u914D\u7F6E\u6A94\u6848\u5B58\u653E\u76EE\u9304",
  addGroup: "\u65B0\u5EFA\u5206\u7D44",
  parentGroup: "\u7236\u5206\u7D44",
  noParentGroup: "\u7121\uFF08\u9802\u5C64\u5206\u7D44\uFF09",
  groupHasChildren: "\u8A72\u5206\u7D44\u4E0B\u6709\u5B50\u5206\u7D44\uFF0C\u4E0D\u80FD\u8A2D\u70BA\u5B50\u5206\u7D44",
  deleteGroupConfirm: "\u78BA\u5B9A\u8981\u522A\u9664\u5206\u7D44\u300C{name}\u300D\u53CA\u5176\u6240\u6709\u5B50\u5206\u7D44\u55CE\uFF1F",
  groupDeleted: '\u5206\u7D44"{name}"\u5DF2\u522A\u9664',
  groupName: "\u5206\u7D44\u540D\u7A31",
  keywordsPrompt: "\u95DC\u9375\u8A5E\uFF08\u9017\u865F\u5206\u9694\uFF1B\u542B \\ ^ $ { } [ | \u6216 .* .+ .? \u7684\u95DC\u9375\u8A5E\u6309\u6B63\u898F\u5339\u914D\uFF0C\u53EF\u7528 and/or/\u62EC\u865F\uFF09",
  confirm: "\u78BA\u5B9A",
  groupNameEmpty: "\u8ACB\u8F38\u5165\u5206\u7D44\u540D\u7A31",
  newLitTip: "\u8ACB\u586B\u5BEB\u4EE5\u4E0B\u5FC5\u586B\u6B04\u4F4D",
  authorsTip: "\u7528\u9017\u865F\u6216\u5206\u865F\u5206\u9694",
  newLitInvalid: "\u8ACB\u6B63\u78BA\u586B\u5BEB\u6240\u6709\u5FC5\u586B\u6B04\u4F4D",
  enterTitle: "\u8F38\u5165\u6587\u737B\u6A19\u984C",
  enterAuthors: "\u8F38\u5165\u4F5C\u8005",
  enterYear: "\u8F38\u5165\u51FA\u7248\u5E74\u4EFD",
  enterJournal: "\u8F38\u5165\u671F\u520A\u540D\u7A31",
  enterAbstract: "\u8F38\u5165\u6458\u8981",
  authors: "\u4F5C\u8005",
  abstract: "\u6458\u8981",
  volume: "\u5377",
  issue: "\u671F",
  pages: "\u9801\u78BC",
  doi: "DOI",
  url: "URL",
  fund: "\u57FA\u91D1",
  enterVolume: "\u8F38\u5165\u5377",
  enterIssue: "\u8F38\u5165\u671F",
  enterPages: "\u8F38\u5165\u9801\u78BC\uFF08\u5982 123-130\uFF09",
  enterDoi: "\u8F38\u5165DOI",
  enterUrl: "\u9078\u586B\uFF0C\u5982 https://...",
  enterFund: "\u9078\u586B\uFF0C\u591A\u500B\u57FA\u91D1\u4EE5\u5206\u865F\u5206\u9694",
  newLitUnknownAuthor: "\u4F5C\u8005\u4E0D\u80FD\u70BA Unknown",
  newLitNoStableId: "\u7121\u6CD5\u751F\u6210\u7A69\u5B9A\u7684\u6587\u737BID\uFF0C\u8ACB\u586B\u5BEBDOI\u6216\u9801\u78BC",
  citation: "\u5F15\u7528\u683C\u5F0F",
  copy: "\u8907\u88FD",
  copied: "\u5DF2\u8907\u88FD\uFF01",
  expand: "\u5C55\u958B",
  collapse: "\u6536\u8D77",
  addPdf: "\u65B0\u589EPDF",
  dropPdf: "\u62D6\u66F3PDF\u6A94\u6848\u5230\u9019\u88E1\u6216\u9EDE\u9078\u9078\u64C7",
  pdfFormat: "\u652F\u63F4 .pdf \u683C\u5F0F",
  addPdfFailed: "\u65B0\u589EPDF\u5931\u6557",
  pdfAdded: "\u5DF2\u65B0\u589E {n} \u500B PDF \u6A94\u6848",
  copyFile: "\u8907\u88FD\u6A94\u6848",
  moveFile: "\u79FB\u52D5\u6A94\u6848",
  pdfAddModePrompt: "\u9078\u64C7\u65B0\u589E\u65B9\u5F0F\uFF1A",
  moveFailedKeepSource: "\u79FB\u52D5\u5931\u6557\uFF0C\u539F\u6A94\u6848\u5DF2\u4FDD\u7559",
  pubmedSearch: "PubMed\u67E5\u8A62",
  pubmedSearchPlaceholder: "\u8F38\u5165\u95DC\u9375\u8A5E\u641C\u5C0BPubMed...",
  pubmedSearchBtn: "\u641C\u5C0B",
  pubmedSearching: "\u67E5\u8A62\u4E2D...",
  pubmedNoResults: "\u672A\u627E\u5230\u76F8\u95DC\u6587\u737B",
  pubmedSearchError: "\u67E5\u8A62\u5931\u6557\uFF0C\u8ACB\u6AA2\u67E5\u7DB2\u8DEF",
  pubmedSearchPrompt: "\u5728\u4E0A\u65B9\u8F38\u5165\u95DC\u9375\u8A5E\u641C\u5C0BPubMed",
  pubmedSelectAll: "\u5168\u9078",
  pubmedDeselectAll: "\u53D6\u6D88\u5168\u9078",
  pubmedImportSelected: "\u532F\u5165\u9078\u4E2D ({n})",
  pubmedImporting: "\u532F\u5165\u4E2D...",
  pubmedImported: "\u5DF2\u532F\u5165 {n} \u7BC7\u6587\u737B",
  pubmedImportError: "\u532F\u5165\u5931\u6557",
  pubmedSkipped: "{n} \u689D\u5DF2\u8DF3\u904E\uFF08\u5EAB\u4E2D\u5DF2\u5B58\u5728\uFF09",
  pubmedFiltered: "\u5DF2\u5FFD\u7565 {n} \u689D\u7121\u6548\u8A18\u9304\uFF08\u7F3A\u5C11\u6A19\u984C/\u671F\u520A/\u4F5C\u8005\u6216\u7121\u6CD5\u751F\u6210\u6587\u737BID\uFF09",
  pubmedAllDuplicate: "\u6240\u9078 {n} \u7BC7\u6587\u737B\u5747\u5DF2\u532F\u5165\u904E",
  pubmedTooManyResults: "\u67E5\u8A62\u7D50\u679C\u904E\u591A\uFF08{n}\u7BC7\uFF09\uFF0C\u8ACB\u4F7F\u7528\u66F4\u7CBE\u78BA\u7684\u95DC\u9375\u8A5E\u91CD\u65B0\u641C\u7D22",
  pubmedFetchProgress: "\u6B63\u5728\u7372\u53D6\u6587\u737B\u8A18\u9304 {start}-{end}\uFF0C\u5171 {total} \u7BC7...",
  pubmedFetchError: "\u5F9EPubMed\u7372\u53D6\u6587\u737B\u8A18\u9304\u5931\u6557",
  pubmedApiKeySetting: "PubMed API\u5BC6\u9470",
  pubmedApiKeyDesc: "\u63D0\u9AD8NCBI E-utilities\u8ACB\u6C42\u983B\u7387\u81F310\u6B21/\u79D2\u3002\u514D\u8CBB\u7372\u53D6API\u5BC6\u9470\uFF1A",
  searchSettings: "\u641C\u5C0B\u8A2D\u5B9A",
  rgPath: "Ripgrep \u8DEF\u5F91",
  rgPathDesc: "ripgrep (rg) \u7A0B\u5F0F\u8DEF\u5F91\uFF0C\u7559\u7A7A\u81EA\u52D5\u6AA2\u6E2C\u3002Linux\u4E0B\u901A\u5E38\u70BA /usr/bin/rg",
  // ── PDF 右鍵選單 ────────────────────────────────────────────
  rename: "\u91CD\u65B0\u547D\u540D",
  pdfRenamePrompt: "\u8ACB\u8F38\u5165\u65B0\u6A94\u6848\u540D\u7A31\uFF1A",
  pdfRenamed: "PDF \u6A94\u6848\u5DF2\u91CD\u65B0\u547D\u540D",
  pdfRenameFailed: "\u91CD\u65B0\u547D\u540D PDF \u6A94\u6848\u5931\u6557",
  pdfDeleteConfirm: "\u78BA\u5B9A\u8981\u522A\u9664\u6B64 PDF \u6A94\u6848\u55CE\uFF1F",
  pdfDeleted: "PDF \u6A94\u6848\u5DF2\u522A\u9664",
  pdfDeleteFailed: "\u522A\u9664 PDF \u6A94\u6848\u5931\u6557",
  // ── Batch operations ──────────────────────────────────────────
  batchDeleteConfirm: "\u78BA\u5B9A\u8981\u522A\u9664\u9078\u4E2D\u7684 {n} \u7BC7\u6587\u737B\u55CE\uFF1F",
  batchDeleteSuccess: "\u5DF2\u522A\u9664 {n} \u7BC7\u6587\u737B",
  generateGraph: "\u751F\u6210\u6587\u737B\u5716\u8B5C",
  graphGenerated: "\u6587\u737B\u5716\u8B5C\u5DF2\u751F\u6210\uFF0C\u5171 {n} \u7BC7",
  graphCrossrefFailed: "\u5F15\u7528\u67E5\u8A62\u5931\u6557\uFF0C\u5DF2\u964D\u7D1A\u70BA\u95DC\u9375\u8A5E\u9023\u7DDA",
  graphWriteFailed: "\u6587\u737B\u5716\u8B5C\u751F\u6210\u5931\u6557",
  graphNoEntries: "\u672A\u80FD\u8F09\u5165\u4EFB\u4F55\u6587\u737B\uFF0C\u7121\u6CD5\u751F\u6210\u5716\u8B5C",
  exportAttachments: "\u532F\u51FA\u9644\u4EF6",
  exportChooseFolder: "\u9078\u64C7\u532F\u51FA\u76EE\u9304",
  exportNoPdf: "\u6240\u9078\u6587\u737B\u6C92\u6709\u53EF\u532F\u51FA\u7684 PDF \u9644\u4EF6",
  exportPdfsSuccess: "\u5DF2\u532F\u51FA {n} \u500B PDF \u5230 {path}",
  exportPdfsPartial: "\u6709 {failed} \u500B\u6A94\u6848\u532F\u51FA\u5931\u6557",
  exportFailed: "\u532F\u51FA\u5931\u6557",
  exportDesktopOnly: "\u50C5\u684C\u9762\u7AEF\u652F\u63F4\u532F\u51FA\u9644\u4EF6",
  exportToVault: "\u532F\u51FA\u9078\u5B9A\u6587\u737B\u5230\u2026",
  exportVaultPickTitle: "\u9078\u64C7\u76EE\u6A19\u5009\u5EAB\u6216\u76EE\u9304",
  exportVaultPickPlaceholder: "\u641C\u5C0B\u5009\u5EAB\u540D\u7A31\u6216\u8DEF\u5F91",
  exportVaultBrowse: "\u700F\u89BD\u5176\u4ED6\u76EE\u9304\u2026",
  exportVaultCurrent: "\uFF08\u76EE\u524D\u5009\u5EAB\uFF09",
  exportVaultSuccess: "\u5DF2\u532F\u51FA {n} \u7BC7\u6587\u737B\uFF08\u8CC7\u6599\u6A94 {d} \u500B\u3001PDF {p} \u500B\uFF09\u5230 {path}",
  exportVaultSkipped: "\u7565\u904E {count} \u500B\u76EE\u6A19\u5DF2\u5B58\u5728\u7684\u6A94\u6848",
  exportVaultAllSkipped: "\u76EE\u6A19\u5DF2\u5B58\u5728\u5168\u90E8 {count} \u500B\u6A94\u6848\uFF0C\u672A\u8986\u5BEB",
  exportVaultNoFiles: "\u6240\u9078\u6587\u737B\u6C92\u6709\u53EF\u532F\u51FA\u7684\u6A94\u6848",
  exportVaultFailedFiles: "{count} \u500B\u6A94\u6848\u8907\u88FD\u5931\u6557",
  exportVaultSame: "\u6240\u9078\u76EE\u6A19\u5C31\u662F\u76EE\u524D\u5009\u5EAB\uFF0C\u5DF2\u53D6\u6D88",
  exportVaultDesktopOnly: "\u50C5\u684C\u9762\u7AEF\u652F\u63F4\u532F\u51FA\u5230\u5176\u4ED6\u5009\u5EAB",
  // ── UI Labels ─────────────────────────────────────────────────
  folderLabel: "[\u8CC7\u6599\u593E]",
  noMatchLiterature: "\u6C92\u6709\u627E\u5230\u5339\u914D\u7684\u6587\u737B",
  noMatchNotes: "\u6C92\u6709\u627E\u5230\u5339\u914D\u7684\u7B46\u8A18",
  noMatchOcr: "\u6C92\u6709\u627E\u5230\u5339\u914D\u7684 OCR \u5168\u6587",
  paginationTotal: "\u5171 {n} \u7BC7\u6587\u737B",
  paginationLatest: "\u5171 {total} \u7BC7\u6587\u737B\uFF0C\u986F\u793A\u6700\u65B0 {shown} \u7BC7",
  paginationQuery: "\u5171 {total} \u7BC7\u6587\u737B\uFF0C\u67E5\u8A62\u5339\u914D {matched} \u7BC7",
  paginationGroup: "\u672C\u7D44\u6587\u737B\u5171 {count} \u7BC7",
  paginationGroupQuery: "\u672C\u7D44\u6587\u737B\u5171 {count} \u7BC7\uFF0C\u67E5\u8A62\u5339\u914D {matched} \u7BC7",
  paginationNoteQuery: "\u5171 {total} \u7BC7\u6587\u737B\uFF0C\u7B46\u8A18\u5167\u5BB9\u5339\u914D {matched} \u7BC7",
  paginationOcrQuery: "\u5171 {total} \u7BC7\u6587\u737B\uFF0COCR \u5168\u6587\u5339\u914D {matched} \u7BC7",
  paginationGroupNoteQuery: "\u672C\u7D44\u6587\u737B\u5171 {count} \u7BC7\uFF0C\u7B46\u8A18\u5167\u5BB9\u5339\u914D {matched} \u7BC7",
  paginationGroupOcrQuery: "\u672C\u7D44\u6587\u737B\u5171 {count} \u7BC7\uFF0COCR \u5168\u6587\u5339\u914D {matched} \u7BC7",
  // ── Context Menu ──────────────────────────────────────────────
  batchOperations: "\u9078\u5B9A\u6587\u737B\u64CD\u4F5C ({n})",
  selectItem: "\u9078\u64C7",
  deselectItem: "\u4E0D\u9078\u6B64\u689D",
  selectAllItem: "\u5168\u9078",
  deselectAllItem: "\u53D6\u6D88\u5DF2\u9078",
  deleteThisTitle: "\u522A\u9664\u6B64\u6587\u737B",
  batchDeleteTitle: "\u522A\u9664\u9078\u5B9A\u6587\u737B",
  // ── AI 分析 ──────────────────────────────────────────────────
  aiAnalyze: "AI \u5206\u6790",
  aiAnalyzing: "\u6B63\u5728\u4F7F\u7528 AI \u5206\u6790...",
  aiAnalysisNoteSaved: "AI \u5206\u6790\u7D50\u679C\u5DF2\u5132\u5B58\u5230\u7B46\u8A18",
  aiAnalysisError: "AI \u5206\u6790\u5931\u6557",
  aiAnalysisNoModel: "\u672A\u8A2D\u5B9A Ollama \u6A21\u578B\uFF0C\u8ACB\u5728\u8A2D\u5B9A\u4E2D\u914D\u7F6E",
  aiAnalysisNoEndpoint: "\u672A\u8A2D\u5B9A Ollama \u5730\u5740",
  ollamaSettings: "AI \u5206\u6790\uFF08Ollama\uFF09",
  ollamaEndpoint: "Ollama \u5730\u5740",
  ollamaEndpointDesc: "Ollama \u670D\u52D9\u5730\u5740\uFF08\u9810\u8A2D\uFF1Ahttp://localhost:11434\uFF09",
  ollamaModel: "AI \u6A21\u578B",
  ollamaModelDesc: "\u9078\u64C7\u7528\u65BC\u6587\u737B\u5206\u6790\u7684 Ollama \u6A21\u578B",
  ollamaRefreshModels: "\u91CD\u65B0\u6574\u7406\u6A21\u578B\u5217\u8868",
  ollamaRefreshing: "\u6574\u7406\u4E2D...",
  ollamaNoModels: "\u627E\u4E0D\u5230\u6A21\u578B\uFF0C\u8ACB\u78BA\u8A8D Ollama \u6B63\u5728\u57F7\u884C",
  ollamaModelsFound: "\u627E\u5230 {n} \u500B\u6A21\u578B",
  ollamaPromptTemplate: "\u5206\u6790\u63D0\u793A\u8A5E\u6A21\u677F",
  ollamaPromptTemplateDesc: "AI \u5206\u6790\u63D0\u793A\u8A5E\u6A21\u677F\u3002\u4F7F\u7528 {{title}}\u3001{{authors}}\u3001{{journal}}\u3001{{year}}\u3001{{abstract}} \u4F5C\u70BA\u4F54\u4F4D\u7B26\u3002",
  ollamaPromptPlaceholder: "\u8F38\u5165\u4F60\u7684\u5206\u6790\u63D0\u793A\u8A5E\u6A21\u677F...",
  // ── OCR 文字提取 ────────────────────────────────────────────────
  extractAllText: "\u63D0\u53D6\u5168\u90E8\u6587\u5B57",
  extractPages: "\u63D0\u53D6\u6307\u5B9A\u9801...",
  extractingText: "\u6B63\u5728\u5F9EPDF\u4E2D\u63D0\u53D6\u6587\u5B57...",
  extractingPageRange: "\u6B63\u5728\u63D0\u53D6\u7B2C {first}-{last} \u9801...",
  textExtracted: "\u6587\u5B57\u63D0\u53D6\u5B8C\u6210",
  extractTextError: "\u6587\u5B57\u63D0\u53D6\u5931\u6557",
  noOcrTextAvailable: "\u66AB\u7121\u63D0\u53D6\u7684OCR\u6587\u672C\u3002\u8ACB\u5148\u63D0\u53D6\u6587\u5B57\u3002",
  ocrModel: "OCR \u6A21\u578B",
  ocrModelDesc: "\u9078\u64C7\u7528\u65BC PDF \u6587\u5B57\u63D0\u53D6\u7684 Ollama \u6A21\u578B\uFF08\u4F8B\u5982 deepseek-ocr\u3001glm-ocr\uFF09",
  ocrModePrompt: "OCR \u6587\u5B57\u5DF2\u5B58\u5728\uFF0C\u8ACB\u9078\u64C7\u8655\u7406\u65B9\u5F0F",
  ocrModeAppend: "\u9644\u52A0",
  ocrModeOverwrite: "\u8986\u84CB",
  ocrModeHintRange: "\u5C07\u63D0\u53D6\u7B2C {first}-{last} \u9801",
  ocrModeHintAll: "\u5C07\u63D0\u53D6\u5168\u90E8\u9801\u9762",
  pageRangePrompt: "\u9801\u78BC\u7BC4\u570D",
  pageRangePlaceholder: "\u4F8B\u5982 1-10\uFF0C\u7559\u7A7A\u70BA\u5168\u90E8",
  pageRangeHint: '\u8F38\u5165\u9801\u78BC\u7BC4\u570D\u5982 "3-8"\u3001\u55AE\u9801 "5"\uFF0C\u6216\u7559\u7A7A\u63D0\u53D6\u5168\u90E8\u9801\u9762\u3002',
  pageRangeInvalid: '\u9801\u78BC\u7BC4\u570D\u7121\u6548\uFF0C\u8ACB\u4F7F\u7528 "3-8" \u683C\u5F0F\u6216\u7559\u7A7A\u3002',
  openOcrText: "\u958B\u555FOCR\u6587\u5B57",
  openOcrTextFailed: "\u7121\u6CD5\u958B\u555FOCR\u6587\u5B57",
  // ── 分段 AI 分析 ────────────────────────────────────────────────
  aiAnalyzeIntroduction: "AI \u5206\u6790\u5F15\u8A00",
  aiAnalyzeResults: "AI \u5206\u6790\u7D50\u679C",
  aiAnalyzeDiscussion: "AI \u5206\u6790\u8A0E\u8AD6",
  aiAnalysisPromptNotFound: "\u627E\u4E0D\u5230 AI \u5206\u6790\u63D0\u793A\u8A5E",
  // ── 並發任務 ─────────────────────────────────────────────────────
  ollamaTaskRunning: "\u53E6\u4E00\u500B AI \u4EFB\u52D9\u6B63\u5728\u57F7\u884C\uFF0C\u8ACB\u7B49\u5F85\u5B8C\u6210\u5F8C\u518D\u8A66\u3002",
  // ── 附件列 ──────────────────────────────────────────────────
  attachments: "\u9644\u4EF6",
  filterAttachments: "\u50C5\u986F\u793A\u6709\u9644\u4EF6",
  hasNote: "\u6709\u95B1\u8B80\u7B46\u8A18",
  hasPdf: "\u6709PDF\u9644\u4EF6",
  hasData: "\u6709\u8CC7\u6599\u593E",
  hasOcrText: "\u6709\u63D0\u53D6\u7684OCR\u6587\u672C",
  // ── 星標列 ──────────────────────────────────────────────────
  rank: "\u661F\u6A19",
  rankSet: "\u9EDE\u64CA\u8A2D\u70BA {n} \u661F",
  rankClear: "\u6E05\u9664\u661F\u6A19",
  // text to speech
  textToSpeech: "\u6587\u5B57\u8F49\u8A9E\u97F3",
  // ── 分組右鍵選單 ────────────────────────────────────────────
  addSubGroup: "\u6DFB\u52A0\u5B50\u5206\u7D44",
  editGroup: "\u7DE8\u8F2F\u5206\u7D44",
  deleteGroup: "\u522A\u9664\u5206\u7D44",
  // ── Citation formatting ─────────────────────────────────────
  citationSettings: "\u5F15\u7528\u683C\u5F0F",
  citationInlineFormat: "\u884C\u5185\u5F15\u7528\u683C\u5F0F",
  citeOneAuthor: "\u5355\u4F5C\u8005\u6A21\u677F",
  citeOneAuthorDesc: "\u4F7F\u7528 {author}\u3001{author1}\u3001{year} \u5360\u4F4D\u7B26",
  citeTwoAuthors: "\u53CC\u4F5C\u8005\u6A21\u677F",
  citeTwoAuthorsDesc: "\u4F7F\u7528 {author}\u3001{author1}\u3001{author2}\u3001{year} \u5360\u4F4D\u7B26",
  citeManyAuthors: "\u591A\u4F5C\u8005\u6A21\u677F",
  citeManyAuthorsDesc: "\u4E09\u4F5C\u8005\u53CA\u4EE5\u4E0A\uFF0C\u4F7F\u7528 {author1}\u3001{year} \u5360\u4F4D\u7B26",
  authorFormat: "\u4F5C\u8005\u59D3\u540D\u683C\u5F0F",
  authorFormatApa: "Smith, J.",
  authorFormatLastOnly: "Smith",
  authorFormatFull: "John Smith",
  etAlToken: "\u7701\u7565\u6807\u8BC6",
  bracketStyle: "\u62EC\u53F7\u6837\u5F0F",
  biblioSettings: "\u53C2\u8003\u6587\u732E\u5217\u8868\u683C\u5F0F",
  biblioPreset: "\u9884\u8BBE\u6837\u5F0F",
  biblioPresetCustom: "\u81EA\u5B9A\u4E49",
  biblioPresetAPA: "APA 7th",
  biblioPresetMLA: "MLA 9th",
  biblioPresetGB7714: "GB/T 7714",
  biblioPresetVancouver: "Vancouver",
  biblioTemplate: "\u81EA\u5B9A\u4E49\u6761\u76EE\u6A21\u677F",
  biblioTemplateDesc: "\u4F7F\u7528 {author} {year} {title} {journal} {volume} {issue} {pages} {doi} {pmid} {citekey} \u5360\u4F4D\u7B26",
  biblioSort: "\u6392\u5E8F\u65B9\u5F0F",
  biblioSortOrder: "\u5F15\u7528\u987A\u5E8F",
  biblioSortAuthor: "\u4F5C\u8005\u540D A-Z",
  biblioSortYearAsc: "\u5E74\u4EFD \u5347\u5E8F",
  biblioSortYearDesc: "\u5E74\u4EFD \u964D\u5E8F",
  biblioNumbering: "\u7F16\u53F7\u65B9\u5F0F",
  biblioNumberingNone: "\u65E0\u7F16\u53F7",
  biblioNumberingVancouver: "[1] [2] ...",
  biblioNumberingNumeric: "1. 2. ...",
  biblioNumberingCitekey: "[citekey]",
  biblioAuthorSep: "\u4F5C\u8005\u5206\u9694\u7B26",
  biblioLastAuthorConn: "\u672B\u4F4D\u4F5C\u8005\u8FDE\u63A5\u8BCD",
  biblioMaxAuthors: "\u6700\u5927\u4F5C\u8005\u6570",
  insertCitation: "\u63D2\u5165\u5F15\u7528",
  refreshBibliography: "\u5237\u65B0\u53C2\u8003\u6587\u732E\u5217\u8868",
  exportFormatted: "\u5BFC\u51FA\u4E3A\u6295\u7A3F\u6587\u4EF6",
  biblioRefreshed: "\u53C2\u8003\u6587\u732E\u5217\u8868\u5DF2\u5237\u65B0",
  biblioNoKeys: "\u5F53\u524D\u7B14\u8BB0\u4E2D\u672A\u627E\u5230\u5F15\u7528\u952E",
  biblioEntryMissing: "\u672A\u627E\u5230\u5C0D\u61C9\u6587\u737B",
  biblioMissingKeys: "\u4EE5\u4E0B\u5F15\u7528\u9375\u672A\u627E\u5230\u5C0D\u61C9\u6587\u737B\uFF1A{keys}",
  exportComplete: "\u5DF2\u5BFC\u51FA\u5230\uFF1A",
  fileExists: '\u6587\u4EF6 "{name}" \u5DF2\u5B58\u5728\uFF0C\u662F\u5426\u8986\u76D6\uFF1F'
};

// src/lang/index.ts
var langMap = {
  "en": en,
  "zh": zh,
  "zh-cn": zh,
  "zh-CN": zh,
  "zh-tw": zhTW,
  "zh-TW": zhTW,
  "zh-hk": zhTW,
  "zh-HK": zhTW
};
function getLang(app) {
  let langCode = "";
  if (typeof window !== "undefined") {
    langCode = window.localStorage.getItem("language") || "";
  }
  if (!langCode && typeof navigator !== "undefined") {
    langCode = navigator.language || "";
  }
  if (!langCode) {
    langCode = "en";
  }
  const lowerCode = langCode.toLowerCase();
  if (langMap[lowerCode]) return langMap[lowerCode];
  const primary = lowerCode.split(/[-_]/)[0];
  if (primary && langMap[primary]) return langMap[primary];
  return langMap["en"];
}
function t(app, key) {
  const lang = getLang(app);
  return lang[key] || key;
}

// src/modal/ConfirmModal.ts
var ConfirmModal = class extends import_obsidian.Modal {
  constructor(app, message, onConfirm, onCancel) {
    super(app);
    this.message = message;
    this.onConfirm = onConfirm;
    this.onCancel = onCancel;
    this.t = (key) => t(this.app, key);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.t("confirm") });
    contentEl.createEl("p", { text: this.message });
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian.ButtonComponent(buttonContainer).setButtonText(this.t("confirm")).setCta().onClick(() => {
      this.close();
      this.onConfirm();
    });
    new import_obsidian.ButtonComponent(buttonContainer).setButtonText(this.t("cancel")).onClick(() => {
      this.close();
      if (this.onCancel) this.onCancel();
    });
  }
};

// src/utils/ollama.ts
var import_obsidian2 = require("obsidian");
var _isOllamaRunning = false;
function getOllamaRunning() {
  return _isOllamaRunning;
}
var _progressState = { running: false, current: 0, total: 0, label: "" };
var _progressListeners = [];
function addProgressListener(fn) {
  _progressListeners.push(fn);
}
function removeProgressListener(fn) {
  const idx = _progressListeners.indexOf(fn);
  if (idx >= 0) _progressListeners.splice(idx, 1);
}
function _notifyProgress() {
  const snapshot = { ..._progressState };
  for (const fn of _progressListeners) {
    fn(snapshot);
  }
}
function updateOllamaProgress(partial) {
  _progressState = { ..._progressState, ...partial };
  _notifyProgress();
}
function resetOllamaProgress() {
  _progressState = { running: false, current: 0, total: 0, label: "" };
  _notifyProgress();
}
async function fetchOllamaModels(endpoint) {
  try {
    const url = endpoint.replace(/\/+$/, "") + "/api/tags";
    const res = await (0, import_obsidian2.requestUrl)({ url, method: "GET" });
    const data = res.json;
    if (data?.models && Array.isArray(data.models)) {
      return data.models.map((m) => m.name);
    }
    return [];
  } catch (e) {
    console.error("[Ollama] Failed to fetch models:", e);
    return [];
  }
}
async function ollamaGenerate(endpoint, model, prompt) {
  _isOllamaRunning = true;
  try {
    const url = endpoint.replace(/\/+$/, "") + "/api/generate";
    const body = JSON.stringify({
      model,
      prompt,
      stream: false
    });
    const res = await (0, import_obsidian2.requestUrl)({
      url,
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" }
    });
    const data = res.json;
    if (data?.response !== void 0) {
      return data.response;
    }
    throw new Error('Ollama response missing "response" field');
  } finally {
    _isOllamaRunning = false;
  }
}
async function ollamaGenerateWithImages(endpoint, model, prompt, images) {
  _isOllamaRunning = true;
  try {
    const url = endpoint.replace(/\/+$/, "") + "/api/generate";
    const body = JSON.stringify({
      model,
      prompt,
      images,
      stream: false,
      options: {
        temperature: 0
      }
    });
    const res = await (0, import_obsidian2.requestUrl)({
      url,
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" }
    });
    const data = res.json;
    if (data?.response !== void 0) {
      return data.response;
    }
    throw new Error('Ollama response missing "response" field');
  } finally {
    _isOllamaRunning = false;
  }
}

// src/utils/latexFormatter.ts
var ELEMENTS = /* @__PURE__ */ new Set([
  "H",
  "He",
  "Li",
  "Be",
  "B",
  "C",
  "N",
  "O",
  "F",
  "Ne",
  "Na",
  "Mg",
  "Al",
  "Si",
  "P",
  "S",
  "Cl",
  "Ar",
  "K",
  "Ca",
  "Sc",
  "Ti",
  "V",
  "Cr",
  "Mn",
  "Fe",
  "Co",
  "Ni",
  "Cu",
  "Zn",
  "Ga",
  "Ge",
  "As",
  "Se",
  "Br",
  "Kr",
  "Rb",
  "Sr",
  "Y",
  "Zr",
  "Nb",
  "Mo",
  "Tc",
  "Ru",
  "Rh",
  "Pd",
  "Ag",
  "Cd",
  "In",
  "Sn",
  "Sb",
  "Te",
  "I",
  "Xe",
  "Cs",
  "Ba",
  "La",
  "Ce",
  "Pr",
  "Nd",
  "Pm",
  "Sm",
  "Eu",
  "Gd",
  "Tb",
  "Dy",
  "Ho",
  "Er",
  "Tm",
  "Yb",
  "Lu",
  "Hf",
  "Ta",
  "W",
  "Re",
  "Os",
  "Ir",
  "Pt",
  "Au",
  "Hg",
  "Tl",
  "Pb",
  "Bi",
  "Po",
  "At",
  "Rn",
  "Fr",
  "Ra",
  "Ac",
  "Th",
  "Pa",
  "U",
  "Np",
  "Pu",
  "Am",
  "Cm",
  "Bk",
  "Cf",
  "Es",
  "Fm",
  "Md",
  "No",
  "Lr",
  "Rf",
  "Db",
  "Sg",
  "Bh",
  "Hs",
  "Mt",
  "Ds",
  "Rg",
  "Cn",
  "Nh",
  "Fl",
  "Mc",
  "Lv",
  "Ts",
  "Og"
]);
function detectChemical(line) {
  const s = line.replace(/^\s*\$\$?|\$\$?\s*$/g, "").trim();
  const signals = [];
  let score = 0;
  if (!s) return { isChem: false, score: 0, signals };
  if (/\\(?:frac|sqrt|int|sum|prod|lim|alpha|beta|gamma|theta|lambda|mu|sigma|phi|psi|omega|vec|hat|bar|partial|nabla|infty)\b/.test(s)) {
    return { isChem: false, score: 0, signals: ["math-command"] };
  }
  if (/[→⟶⟹⇌↔]|\\rightarrow|\\longrightarrow|\\rightleftharpoons|->|=>/.test(s)) {
    signals.push("reaction-arrow");
    score += 3;
  }
  if (/\((?:aq|s|l|g)\)/.test(s)) {
    signals.push("state-symbol");
    score += 2;
  }
  const formulaMatches = s.match(/(?:[A-Z][a-z]?\d*){2,}/g) ?? [];
  const hasValidFormula = formulaMatches.some((f) => {
    const elems = f.match(/[A-Z][a-z]?/g) ?? [];
    return elems.length >= 2 && elems.every((e) => ELEMENTS.has(e));
  });
  if (hasValidFormula) {
    signals.push("element-formula");
    score += 2;
  }
  if (/[A-Z][a-z]?\d*[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/.test(s)) {
    signals.push("charge");
    score += 1;
  }
  if (/^\s*\d+\s*(?:[A-Z][a-z]?\d*)+/.test(s)) {
    signals.push("coefficient");
    score += 1;
  }
  return { isChem: score >= 2, score, signals };
}
function toCeExpression(body, xmap) {
  let s = body.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, "^{$1}");
  s = s.replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, "_{$1}");
  s = s.replace(/[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺-]/g, (ch) => xmap[ch] ?? ch);
  return `\\ce{${s}}`;
}
function formatChemLine(line, xmap) {
  const m = line.match(/^(\s*\$\$\{?)([\s\S]*?)(\}?\$\$\s*)$/);
  if (!m) {
    return toCeExpression(line, xmap);
  }
  const [, prefix, body, suffix] = m;
  return prefix + toCeExpression(body, xmap) + suffix;
}
function formatInlineLatex(text) {
  text = text.replace(/\\\(/g, () => "${");
  text = text.replace(/\\\)/g, () => "}$ ");
  text = text.replace(/\\textsuperscript(\{[^}]+})/g, (_match, p1) => `$^${p1}$`);
  text = text.replace(/\\textsubscript(\{[^}]+})/g, (_match, p1) => `$_${p1}$`);
  text = text.replace(/([\[\]][^\[\]])/g, "\\$1");
  return text;
}
function mergeAdjacentInlineMath(line) {
  const cell = String.raw`\$([^$\n]+?)\$`;
  const glue = String.raw`\s*([,，;；、])\s*`;
  const re = new RegExp(`${cell}${glue}${cell}`, "g");
  let prev = "";
  while (prev !== line) {
    prev = line;
    line = line.replace(re, (_match, a, punct, b) => {
      const m1 = a.match(/^([\^_])\{([^}]*)\}$/);
      const m2 = b.match(/^([\^_])\{([^}]*)\}$/);
      if (m1 && m2 && m1[1] === m2[1]) {
        return `$${m1[1]}{${m1[2]}${punct}${m2[2]}}$`;
      }
      return `$${a}${punct}${b}$`;
    });
  }
  return line;
}
function formatLatex(lines) {
  let inLatexSection = false;
  const ans = [];
  const xmap = {
    "\u2080": "0",
    "\u2081": "1",
    "\u2082": "2",
    "\u2083": "3",
    "\u2084": "4",
    "\u2085": "5",
    "\u2086": "6",
    "\u2087": "7",
    "\u2088": "8",
    "\u2089": "9",
    "\u2070": "0",
    "\xB9": "1",
    "\xB2": "2",
    "\xB3": "3",
    "\u2074": "4",
    "\u2075": "5",
    "\u2076": "6",
    "\u2077": "7",
    "\u2078": "8",
    "\u2079": "9",
    "\u207A": "+",
    "\u207B": "-",
    "-": "-"
  };
  const toAscii = (s) => Array.from(s).map((c) => xmap[c] ?? c).join("");
  for (let line of lines) {
    line = line.replace(/^\s*\\\[/, () => "$${");
    line = line.replace(/\\]\s*$/, () => "}$$");
    line = line.replace(/\\text\{([^}]+)\}/g, "$1");
    if (/^\$\$/.test(line)) inLatexSection = true;
    if (inLatexSection) {
      const verdict = detectChemical(line);
      if (verdict.isChem) {
        line = formatChemLine(line, xmap);
      } else {
        line = line.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (m) => `^{${toAscii(m)}}`);
        line = line.replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, (m) => `_{${toAscii(m)}}`);
        line = line.replace(/[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻-]/g, (ch) => xmap[ch] ?? ch);
        line = line.replace(/\\quad *\( *(\d+(\.\d+)*) *\) */g, "\\tag{$1}");
      }
    } else {
      line = line.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (m) => `$^{${toAscii(m)}}$`);
      line = line.replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, (m) => `$_{${toAscii(m)}}$`);
      line = formatInlineLatex(line);
    }
    if (/\$\$$/.test(line)) inLatexSection = false;
    line = mergeAdjacentInlineMath(line);
    ans.push(line);
  }
  return ans;
}
function convertLatexForObsidian(text) {
  let lines = text.split("\n");
  lines = formatLatex(lines);
  lines = lines.map((x) => x.replace(/___+/g, "\uFF3F\uFF3F\uFF3F\uFF3F"));
  lines = lines.map((x) => x.replace(/<tr>/g, "|"));
  lines = lines.map((x) => x.replace(/<\/td>/g, "|"));
  lines = lines.map((x) => x.replace(/<td>/g, ""));
  lines = lines.map((x) => x.replace(/<\/tr>/g, "\n"));
  lines = lines.map((x) => x.replace(/<\/?table>/g, "\n"));
  lines = lines.map((x) => x.replace(/\|\|/g, "| |"));
  return lines.join("\n");
}

// src/utils/crossref.ts
var CROSSREF_URL = "https://api.crossref.org/works/{doi}/references";
var TIMEOUT_MS = 1e4;
var CONCURRENCY = 5;
var cache = /* @__PURE__ */ new Map();
async function fetchReferences(doi) {
  const key = doi.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const url = CROSSREF_URL.replace("{doi}", encodeURIComponent(doi));
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      cache.set(key, null);
      return null;
    }
    const data = await res.json();
    const refs = (data?.message?.reference || []).map((r) => r?.DOI).filter((d) => typeof d === "string" && d.length > 0);
    cache.set(key, refs);
    return refs;
  } catch {
    cache.set(key, null);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function queryReferenceDois(app, entries) {
  const result = /* @__PURE__ */ new Map();
  const targets = entries.filter((e) => e.doi && e.doi.trim());
  if (targets.length === 0) return result;
  let index = 0;
  async function worker() {
    while (index < targets.length) {
      const entry = targets[index++];
      const refs = await fetchReferences(entry.doi.trim());
      if (refs) {
        result.set(entry.id, new Set(refs));
      }
    }
  }
  const workerCount = Math.min(CONCURRENCY, targets.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return result;
}

// src/utils/canvasGraph.ts
var CARD_WIDTH = 300;
var CARD_HEIGHT = 120;
var YEAR_SPACING = 320;
var ROW_SPACING = 130;
var GROUP_SPACING = 190;
var GROUP_PADDING = 40;
var REF_EDGE_COLOR = "#3b82f6";
var KEYWORD_EDGE_COLOR = "#22c55e";
var KEYWORD_THRESHOLD = 2;
function buildCardText(entry) {
  const authors = (entry.authors || []).join(", ") || "";
  const parts = [authors, entry.year, entry.journal].filter(Boolean);
  const meta = parts.length > 0 ? `

**${parts.join("** \xB7 **")}**` : "";
  return `# ${entry.title || ""}${meta}

[[${entry.id}]]`;
}
function buildGraphJson(entries, entryGroups, refMap) {
  const nodes = [];
  const nodeById = /* @__PURE__ */ new Map();
  const years = entries.map((e) => e.year).filter((y) => y !== null);
  const minYear = years.length > 0 ? Math.min(...years) : 0;
  const sorted = [...entries].sort((a, b) => {
    const ay = a.year ?? -1;
    const by = b.year ?? -1;
    if (ay !== by) return ay - by;
    const ag = entryGroups.get(a.id)?.displayName ?? "";
    const bg = entryGroups.get(b.id)?.displayName ?? "";
    if (ag !== bg) {
      if (!ag) return 1;
      if (!bg) return -1;
      return ag.localeCompare(bg);
    }
    return (a.title || "").localeCompare(b.title || "");
  });
  let currentX = null;
  let currentGroup = null;
  let rowY = 0;
  for (const entry of sorted) {
    const x = ((entry.year ?? minYear - 1) - minYear + 1) * YEAR_SPACING;
    if (x !== currentX) {
      currentX = x;
      currentGroup = null;
      rowY = 0;
    }
    const groupName = entryGroups.get(entry.id)?.displayName ?? "";
    if (groupName !== currentGroup) {
      currentGroup = groupName;
      if (rowY > 0) rowY += GROUP_SPACING;
    }
    const node = {
      id: entry.id,
      type: "text",
      text: buildCardText(entry),
      x,
      y: rowY,
      width: CARD_WIDTH,
      height: CARD_HEIGHT
    };
    nodes.push(node);
    nodeById.set(entry.id, node);
    rowY += ROW_SPACING;
  }
  const edges = [];
  const edgeSet = /* @__PURE__ */ new Set();
  const edgeKey = (a, b) => `${a}->${b}`;
  let edgeCounter = 0;
  for (const [id, refDois] of refMap) {
    if (!nodeById.has(id)) continue;
    for (const doi of refDois) {
      const target = entries.find(
        (e) => e.doi && e.doi.toLowerCase() === doi.toLowerCase()
      );
      if (target && target.id !== id && nodeById.has(target.id)) {
        edges.push({
          id: `edge-${edgeCounter++}`,
          fromNode: id,
          fromSide: "right",
          toNode: target.id,
          toSide: "left",
          color: REF_EDGE_COLOR
        });
        edgeSet.add(edgeKey(id, target.id));
      }
    }
  }
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (!nodeById.has(a.id) || !nodeById.has(b.id)) continue;
      const shared = (a.keywords || []).filter((k) => (b.keywords || []).includes(k));
      if (shared.length >= KEYWORD_THRESHOLD && !edgeSet.has(edgeKey(a.id, b.id)) && !edgeSet.has(edgeKey(b.id, a.id))) {
        edges.push({
          id: `edge-${edgeCounter++}`,
          fromNode: a.id,
          fromSide: "right",
          toNode: b.id,
          toSide: "left",
          color: KEYWORD_EDGE_COLOR
        });
      }
    }
  }
  const groups = [];
  const groupNodes = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const info = entryGroups.get(entry.id);
    const node = nodeById.get(entry.id);
    if (!info || !node) continue;
    const bucket = groupNodes.get(info.displayName) || { nodes: [], color: info.color };
    bucket.nodes.push(node);
    groupNodes.set(info.displayName, bucket);
  }
  let groupCounter = 0;
  for (const [label, bucket] of groupNodes) {
    const xs = bucket.nodes.map((n) => n.x);
    const ys = bucket.nodes.map((n) => n.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    groups.push({
      id: `group-${groupCounter++}`,
      label,
      color: bucket.color,
      rect: {
        x: minX - GROUP_PADDING,
        y: minY - GROUP_PADDING,
        width: maxX - minX + CARD_WIDTH + GROUP_PADDING * 2,
        height: maxY - minY + CARD_HEIGHT + GROUP_PADDING * 2
      }
    });
  }
  return { nodes, edges, groups, version: "1.0.0" };
}
function timestamp() {
  const d = /* @__PURE__ */ new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
async function generateLiteratureCanvas(app, storage, ids) {
  const entries = [];
  for (const id of ids) {
    const entry = storage.getLiteratureById(id) || await storage.reloadEntry(id);
    if (entry) entries.push(entry);
  }
  if (entries.length === 0) return { ok: false, crossrefFailed: false, count: 0 };
  await storage.ensureGroupIndexReady();
  const entryGroups = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const display = storage.getDisplayGroups(entry)[0];
    if (display) entryGroups.set(entry.id, { displayName: display.displayName, color: display.color });
  }
  const refMap = await queryReferenceDois(app, entries);
  const withDoi = entries.filter((e) => e.doi && e.doi.trim());
  const crossrefFailed = withDoi.length > 0 && refMap.size === 0;
  const json = buildGraphJson(entries, entryGroups, refMap);
  const canvasDir = storage.paths.canvas;
  if (!await app.vault.adapter.exists(canvasDir)) {
    await app.vault.createFolder(canvasDir);
  }
  const filePath = `${canvasDir}/\u6587\u732E\u56FE\u8C31-${timestamp()}.canvas`;
  await app.vault.create(filePath, JSON.stringify(json, null, 2));
  const file = app.vault.getAbstractFileByPath(filePath);
  if (file) {
    await app.workspace.getLeaf("tab").openFile(file);
  }
  return { ok: true, crossrefFailed, count: entries.length };
}

// src/utils/pdfExport.ts
async function exportPdfFiles(files, sourceDir, targetDir, fs2, pathJoin) {
  const result = { copied: 0, failed: 0, names: [] };
  if (files.length === 0) return result;
  await fs2.mkdir(targetDir, { recursive: true });
  for (const file of files) {
    const baseName2 = file.name.split("/").pop();
    const source = pathJoin(sourceDir, baseName2);
    const dest = pathJoin(targetDir, baseName2);
    try {
      await fs2.copyFile(source, dest);
      result.copied++;
      result.names.push(baseName2);
    } catch (e) {
      console.error("Failed to export PDF:", source, e);
      result.failed++;
    }
  }
  return result;
}

// src/utils/vaultExport.ts
async function pathExists(fs2, absolute) {
  try {
    await fs2.stat(absolute);
    return true;
  } catch {
    return false;
  }
}
function baseName(name) {
  return name.split(/[\\/]/).pop() || "";
}
async function exportLiteratureToVault(items, sourceRoot, targetRoot, fs2, pathOps) {
  const paths = new LiteraturePaths();
  const result = { entries: 0, data: 0, pdfs: 0, skipped: 0, failed: 0 };
  const copyFile = async (relative, counter) => {
    const source = pathOps.join(sourceRoot, relative);
    if (!await pathExists(fs2, source)) return false;
    const dest = pathOps.join(targetRoot, relative);
    if (await pathExists(fs2, dest)) {
      result.skipped++;
      return true;
    }
    try {
      await fs2.mkdir(pathOps.dirname(dest), { recursive: true });
      await fs2.copyFile(source, dest);
      result[counter]++;
    } catch (e) {
      console.error("[vaultExport] failed to copy:", source, e);
      result.failed++;
    }
    return true;
  };
  const copyDataDir = async (relativeDir) => {
    const sourceDir = pathOps.join(sourceRoot, relativeDir);
    if (!await pathExists(fs2, sourceDir)) return;
    let children;
    try {
      children = await fs2.readdir(sourceDir, { withFileTypes: true });
    } catch (e) {
      console.error("[vaultExport] failed to list data folder:", sourceDir, e);
      result.failed++;
      return;
    }
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      const relative = `${relativeDir}/${child.name}`;
      if (child.isDirectory()) {
        await copyDataDir(relative);
      } else {
        await copyFile(relative, "data");
      }
    }
  };
  for (const item of items) {
    const id = (item.id || "").trim();
    if (!id) continue;
    await copyFile(paths.entryFile(item.year, id), "entries");
    await copyDataDir(`${paths.data}/${id}`);
    for (const name of item.pdfNames) {
      const pdf = baseName(name);
      if (pdf) await copyFile(`${paths.papers}/${pdf}`, "pdfs");
    }
  }
  return result;
}

// src/utils/vaultList.ts
function baseNameFromPath(path2) {
  const cleaned = path2.replace(/[\\/]+$/, "");
  const index = Math.max(cleaned.lastIndexOf("/"), cleaned.lastIndexOf("\\"));
  return index >= 0 ? cleaned.slice(index + 1) : cleaned;
}
function parseObsidianVaults(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const vaults = parsed?.vaults;
  if (!vaults || typeof vaults !== "object") return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const key of Object.keys(vaults)) {
    const value = vaults[key];
    const rawPath = value?.path;
    if (typeof rawPath !== "string" || !rawPath.trim()) continue;
    const normalized = rawPath.replace(/[\\/]+$/, "");
    const key2 = normalizeVaultPath(normalized);
    if (seen.has(key2)) continue;
    seen.add(key2);
    out.push({ name: baseNameFromPath(normalized) || normalized, path: normalized });
  }
  return out;
}
function listVaultsFromCandidates(candidateFiles, fs2, opts = {}) {
  for (const file of candidateFiles) {
    try {
      if (!fs2.existsSync(file)) continue;
      const list = parseObsidianVaults(fs2.readFileSync(file));
      if (list.length === 0) continue;
      const usable = opts.requireExisting === false ? list : list.filter((v) => {
        try {
          return fs2.existsSync(v.path);
        } catch {
          return false;
        }
      });
      if (usable.length > 0) return usable;
    } catch {
    }
  }
  return [];
}
function normalizeVaultPath(path2) {
  let out = (path2 || "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  if (/^[a-zA-Z]:\//.test(out)) out = out.toLowerCase();
  return out;
}
function isSameVaultPath(a, b) {
  const left = normalizeVaultPath(a);
  const right = normalizeVaultPath(b);
  return left.length > 0 && left === right;
}

// src/modal/VaultPickerModal.ts
var import_obsidian3 = require("obsidian");
var VaultPickerModal = class extends import_obsidian3.SuggestModal {
  constructor(app, choices, onPick) {
    super(app);
    this.choices = choices;
    this.onPick = onPick;
    this.settled = false;
  }
  onOpen() {
    super.onOpen();
    try {
      this.setPlaceholder(t(this.app, "exportVaultPickPlaceholder"));
    } catch {
    }
  }
  getSuggestions(query) {
    const needle = query.trim().toLowerCase();
    if (!needle) return this.choices;
    return this.choices.filter((choice) => {
      if (choice.browse) return true;
      return `${choice.name} ${choice.path}`.toLowerCase().includes(needle);
    });
  }
  renderSuggestion(choice, el) {
    if (choice.browse) {
      el.createDiv({ text: t(this.app, "exportVaultBrowse") });
      return;
    }
    el.createDiv({ text: choice.name });
    const detail = el.createDiv({ cls: "literature-vault-path", text: choice.path });
    if (choice.current) {
      detail.setText(`${choice.path} ${t(this.app, "exportVaultCurrent")}`);
    }
  }
  /**
   * Obsidian's own `selectSuggestion` closes the modal **before** calling
   * `onChooseSuggestion`, and closing runs `onClose` — which is exactly where
   * "no choice" is decided. Settling here, before `super`, keeps the picked
   * vault from being overwritten by that cancellation.
   */
  selectSuggestion(choice, evt) {
    this.settle(choice);
    super.selectSuggestion(choice, evt);
  }
  onChooseSuggestion(choice) {
    this.settle(choice);
  }
  onClose() {
    super.onClose();
    setTimeout(() => this.settle(null), 0);
  }
  settle(choice) {
    if (this.settled) return;
    this.settled = true;
    this.onPick(choice);
  }
};

// src/utils/literatureActions.ts
function menuAnchor(evt, fallbackEl) {
  if (evt && "clientX" in evt) {
    return { x: evt.clientX, y: evt.clientY };
  }
  const rect = fallbackEl?.getBoundingClientRect?.();
  return { x: rect ? rect.left : 0, y: rect ? rect.top : 0 };
}
var SECTION_HEADERS = [
  { label: "INTRODUCTION", patterns: [/^INTRODUCTION\b/im] },
  { label: "METHODS", patterns: [/^\*\*METHODS\*\*/m, /^METHODS\b/im] },
  { label: "RESULTS", patterns: [/^RESULTS\b/im] },
  { label: "DISCUSSION", patterns: [/^\*\*DISCUSSION\*\*/m, /^DISCUSSION\b/im] },
  { label: "CONCLUSION", patterns: [/^CONCLUSION\b/im, /^Conclusion\b/im] },
  { label: "REFERENCES", patterns: [/^REFERENCES\b/im] }
];
var SECTION_BOUNDARIES = {
  introduction: { endLabels: ["RESULTS", "METHODS"] },
  results: { startLabel: "RESULTS", endLabels: ["DISCUSSION"] },
  discussion: { startLabel: "DISCUSSION", endLabels: ["METHODS", "CONCLUSION", "REFERENCES"] }
};
function findHeaderPositions(text) {
  const positions = {};
  for (const { label, patterns } of SECTION_HEADERS) {
    let foundPos = -1;
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (match) {
        foundPos = match.index;
        break;
      }
    }
    positions[label] = foundPos;
  }
  return positions;
}
function extractSectionFromOcr(text, sectionId) {
  const boundaries = SECTION_BOUNDARIES[sectionId];
  if (!boundaries) return text;
  const headerPositions = findHeaderPositions(text);
  const startPos = boundaries.startLabel ? headerPositions[boundaries.startLabel] ?? -1 : 0;
  const effectiveStart = startPos >= 0 ? startPos : 0;
  let endPos = text.length;
  for (const label of boundaries.endLabels) {
    const pos = headerPositions[label];
    if (pos !== void 0 && pos >= 0 && pos > effectiveStart && pos < endPos) {
      endPos = pos;
    }
  }
  const sectionText = text.substring(effectiveStart, endPos).trim();
  return sectionText || text.substring(0, 1e4).trim();
}
var LiteratureActions = class {
  constructor(context) {
    this.context = context;
  }
  /**
   * Open a reading note of an entry in a new tab.
   *
   * With `notePath` (a note menu entry) that exact note opens. Without it the
   * highest-numbered note opens; when the entry has none yet, a new #1 is
   * created after confirmation.
   */
  async openNote(lit, notePath) {
    const { app, storage, t: t2 } = this.context;
    try {
      let file = null;
      if (notePath) {
        const path2 = await this._migrateLegacyNotePath(lit.id, notePath.replace(/^\/+/, ""));
        file = this._fileByPath(path2);
        if (!file) {
          new import_obsidian4.Notice(t2("openNoteFailed"));
          return;
        }
      } else {
        const notes = await storage.resolveNoteFiles(lit.id);
        if (notes.length > 0) file = this._fileByPath(notes[notes.length - 1]);
        if (!file) {
          const shouldCreate = await new Promise((resolve) => {
            new ConfirmModal(
              app,
              t2("noteNotFound"),
              () => resolve(true),
              () => resolve(false)
            ).open();
          });
          if (!shouldCreate) return;
          file = await storage.createNote(lit.id, storage.getDefaultTemplate());
        }
      }
      if (file) {
        const leaf = app.workspace.getLeaf("tab");
        await leaf.openFile(file);
      } else {
        new import_obsidian4.Notice(t2("openNoteFailed"));
      }
    } catch (e) {
      console.error("Failed to open note:", e);
      new import_obsidian4.Notice(t2("openNoteError") + ": " + e.message);
    }
  }
  /**
   * Build the reading-note menu for an entry as a standalone popup: one item
   * per existing note, then "New Note".
   *
   * Used by the misc panel's note button — its trigger is a button, so there
   * is no parent menu to hang a submenu on. Building it also performs the
   * lazy legacy-note migration: the click that opened it is already the user
   * reaching for this entry's notes.
   */
  async buildNoteMenu(lit) {
    const { storage } = this.context;
    const notePaths = await storage.resolveNoteFiles(lit.id);
    const menu = new import_obsidian4.Menu();
    this.fillNoteMenu(menu, lit, notePaths);
    return menu;
  }
  /**
   * Turn an existing menu item into a real submenu listing the entry's notes
   * (the details panel's context menu).
   *
   * Obsidian expands such a submenu on hover as well as on click/Enter and
   * draws the trailing chevron itself — native menu behaviour, nothing to
   * wire up here. The list is read synchronously from the vault index, so
   * merely opening the context menu never writes to the vault: an unmigrated
   * legacy note stays listed under its real file name until it is picked.
   */
  attachNoteSubmenu(item, lit, fallbackEl) {
    if (typeof item.setSubmenu !== "function") {
      item.onClick((evt) => {
        void this.openNoteMenu(lit, menuAnchor(evt, fallbackEl));
      });
      return;
    }
    const submenu = item.setSubmenu();
    this.fillNoteMenu(submenu, lit, this.context.storage.getNoteFiles(lit.id));
  }
  /**
   * Fill `menu` with one item per note of the entry, then "New Note".
   *
   * Deliberately synchronous: Obsidian shows a submenu as soon as it is
   * attached, so it has to be complete while the parent menu is being built —
   * no `await` may sit between `setSubmenu()` and this call. Shared by the
   * standalone menu and the submenu so both always offer the same choices.
   */
  fillNoteMenu(menu, lit, notePaths) {
    const { t: t2 } = this.context;
    for (const path2 of notePaths) {
      const name = path2.split("/").pop() || path2;
      const number = LiteraturePaths.noteNumber(name) ?? 0;
      menu.addItem((item) => item.setTitle(number > 0 ? t2("noteLabel").replace("{n}", String(number)) : name).setIcon("file-text").onClick(() => {
        void this.openNote(lit, path2);
      }));
    }
    if (notePaths.length === 0) {
      menu.addItem((item) => item.setTitle(t2("noNotes")).setIcon("file-text").setDisabled(true));
    }
    menu.addSeparator();
    menu.addItem((item) => item.setTitle(t2("newNote")).setIcon("plus").onClick(() => {
      void this.createNoteAndOpen(lit);
    }));
  }
  /**
   * Rename a still-unnumbered legacy note to the numbered scheme before it is
   * opened, and return the path that now holds it.
   *
   * The note menu is built without touching the vault, so a legacy file is
   * still listed under its old name; picking it is the moment it gets
   * migrated. When `#1` is already taken the migration is skipped by design
   * and the old path is kept — that is the very file the user picked.
   */
  async _migrateLegacyNotePath(id, path2) {
    const { storage } = this.context;
    const name = path2.split("/").pop() || path2;
    if (LiteraturePaths.noteNumber(name) !== 0) return path2;
    await storage.migrateLegacyNote(id);
    if (this._fileByPath(path2)) return path2;
    return storage.paths.noteFile(id, 1);
  }
  /**
   * Show the reading-note menu as a popup at `anchor` (the misc panel's note
   * button, and the details panel's context-menu item on Obsidian builds
   * without the submenu API).
   */
  async openNoteMenu(lit, anchor) {
    const menu = await this.buildNoteMenu(lit);
    menu.showAtPosition(anchor ?? { x: 0, y: 0 });
  }
  /** Create the next reading note and open it — the menu's "New Note". */
  async createNoteAndOpen(lit) {
    const { app, storage, t: t2 } = this.context;
    try {
      const file = await storage.createNote(lit.id);
      if (!file) {
        new import_obsidian4.Notice(t2("createNoteFailed"));
        return;
      }
      new import_obsidian4.Notice(t2("noteCreated"));
      const leaf = app.workspace.getLeaf("tab");
      await leaf.openFile(file);
    } catch (e) {
      console.error("Failed to create note:", e);
      new import_obsidian4.Notice(t2("createNoteFailed") + ": " + e.message);
    }
  }
  /** Resolve a vault-relative path to a file (vault index first, then a scan). */
  _fileByPath(path2) {
    const { app } = this.context;
    const byPath = app.vault.getFileByPath?.(path2);
    if (byPath) return byPath;
    return app.vault.getFiles().find((f) => f.path === path2) ?? null;
  }
  async openDataFolder(lit) {
    const { app, storage, t: t2 } = this.context;
    try {
      const dataPath = storage.getDataFolderPath(lit.id);
      if (await app.vault.adapter.exists(dataPath)) {
        const basePath = app.vault.adapter.getBasePath?.() || "";
        const fullPath = require("path").join(basePath, dataPath);
        const result = await require("electron").shell.openPath(fullPath);
        if (result) {
          new import_obsidian4.Notice(t2("openDataFailed") + ": " + result);
        }
      } else {
        const shouldCreate = await new Promise((resolve) => {
          new ConfirmModal(
            app,
            t2("dataFolderNotExist") + ", " + t2("createFolderConfirm"),
            () => resolve(true),
            () => resolve(false)
          ).open();
        });
        if (shouldCreate) {
          await app.vault.createFolder(dataPath);
          const basePath = app.vault.adapter.getBasePath?.() || "";
          const fullPath = require("path").join(basePath, dataPath);
          const result = await require("electron").shell.openPath(fullPath);
          if (result) {
            new import_obsidian4.Notice(t2("openDataFailed") + ": " + result);
          }
        }
      }
    } catch (e) {
      console.error("Failed to open data folder:", e);
      new import_obsidian4.Notice(t2("openDataError") + ": " + e.message);
    }
  }
  async editLiterature(lit) {
    const { app, storage, t: t2 } = this.context;
    try {
      const entryPath = storage.paths.entryFile(lit.year, lit.id);
      const file = app.vault.getAbstractFileByPath(entryPath);
      if (file) {
        await app.workspace.getLeaf("tab").openFile(file);
      } else {
        new import_obsidian4.Notice(t2("litFileNotFound"));
      }
    } catch (e) {
      console.error("Failed to open entry file:", e);
      new import_obsidian4.Notice(t2("openLitFailed"));
    }
  }
  async deleteCurrentLiterature(lit) {
    const { app, storage, t: t2 } = this.context;
    return new Promise((resolve) => {
      new ConfirmModal(app, t2("deleteConfirm"), async () => {
        const deleted = await storage.deleteLiterature(lit.id);
        if (deleted) {
          new import_obsidian4.Notice(t2("litDeleted"));
          resolve(true);
        } else {
          new import_obsidian4.Notice(t2("deleteHasAttachment"));
          resolve(false);
        }
      }, () => {
        resolve(false);
      }).open();
    });
  }
  /**
   * Delete the entries a keyboard gesture targets (Del key).
   *
   * One entry is removed without asking — the gesture is already
   * unambiguous — while a multi-entry delete goes through batchDelete's
   * confirmation, since part of the selection may be scrolled out of sight.
   */
  async deleteSelection(ids) {
    const { storage, t: t2 } = this.context;
    if (ids.size === 0) return false;
    if (ids.size > 1) {
      return this.batchDelete(ids);
    }
    const [id] = ids;
    const deleted = await storage.deleteLiterature(id);
    new import_obsidian4.Notice(deleted ? t2("litDeleted") : t2("deleteHasAttachment"));
    return deleted;
  }
  async batchDelete(ids) {
    const { app, storage, t: t2 } = this.context;
    const count = ids.size;
    return new Promise((resolve) => {
      new ConfirmModal(app, t2("batchDeleteConfirm").replace("{n}", String(count)), async () => {
        let deletedCount = 0;
        await storage.withPdfRebuildBatch(async () => {
          for (const id of ids) {
            const deleted = await storage.deleteLiterature(id);
            if (deleted) deletedCount++;
          }
        });
        new import_obsidian4.Notice(t2("batchDeleteSuccess").replace("{n}", String(deletedCount)));
        resolve(deletedCount > 0);
      }, () => {
        resolve(false);
      }).open();
    });
  }
  async batchGenerateGraph(ids) {
    const { app, storage, t: t2 } = this.context;
    try {
      const result = await generateLiteratureCanvas(app, storage, ids);
      if (result.ok) {
        new import_obsidian4.Notice(t2("graphGenerated").replace("{n}", String(result.count)));
        if (result.crossrefFailed) {
          new import_obsidian4.Notice(t2("graphCrossrefFailed"));
        }
      } else {
        throw new Error(t2("graphNoEntries"));
      }
    } catch (e) {
      console.error("Failed to generate literature graph:", e);
      new import_obsidian4.Notice(t2("graphWriteFailed") + ": " + e.message);
    }
  }
  /**
   * Copy every PDF attached to the selected entries into a user-chosen
   * directory. Files keep their `{id}-s{n}.pdf` names, so the batch cannot
   * collide with itself; an existing name in the target directory is
   * overwritten (copyFile's default).
   *
   * PDFs are resolved through the PdfIndex (`getPdfFiles`), which covers the
   * whole library — the lazily loaded entry objects only exist for the most
   * recent window, so looking entries up by id would miss older selections.
   */
  async batchExportPdfs(ids) {
    const { app, storage, t: t2 } = this.context;
    if (ids.size === 0) return;
    try {
      const files = [];
      for (const id of ids) {
        files.push(...await storage.getPdfFiles(id));
      }
      if (files.length === 0) {
        new import_obsidian4.Notice(t2("exportNoPdf"));
        return;
      }
      const basePath = app.vault.adapter.getBasePath?.() || "";
      if (!basePath) {
        new import_obsidian4.Notice(t2("exportDesktopOnly"));
        return;
      }
      const dialog = require("electron").remote?.dialog;
      if (!dialog?.showOpenDialog) {
        new import_obsidian4.Notice(t2("exportDesktopOnly"));
        return;
      }
      const picked = await dialog.showOpenDialog({
        title: t2("exportChooseFolder"),
        properties: ["openDirectory", "createDirectory"]
      });
      if (picked.canceled || !picked.filePaths?.length) return;
      const path2 = require("path");
      const result = await exportPdfFiles(
        files,
        path2.join(basePath, storage.getPapersPath()),
        picked.filePaths[0],
        require("fs").promises,
        path2.join
      );
      if (result.copied > 0) {
        new import_obsidian4.Notice(t2("exportPdfsSuccess").replace("{n}", String(result.copied)).replace("{path}", picked.filePaths[0]));
      }
      if (result.failed > 0) {
        new import_obsidian4.Notice(t2("exportPdfsPartial").replace("{failed}", String(result.failed)));
      }
    } catch (e) {
      console.error("Failed to export PDF attachments:", e);
      new import_obsidian4.Notice(t2("exportFailed") + ": " + e.message);
    }
  }
  /**
   * Copy the selected entries (entry markdown + data folder + PDFs) into
   * another vault or directory, mirroring the `literatures/` layout.
   *
   * Files already present at the destination are skipped, never overwritten.
   * The target is picked from the vaults Obsidian has registered (read from
   * `obsidian.json`) or any directory: plugins cannot open Obsidian's own
   * vault switcher, so this reproduces its useful part.
   */
  async exportToVault(ids) {
    const { app, storage, t: t2 } = this.context;
    if (ids.size === 0) return;
    const basePath = app.vault.adapter.getBasePath?.() || "";
    if (!basePath) {
      new import_obsidian4.Notice(t2("exportVaultDesktopOnly"));
      return;
    }
    const dialog = require("electron").remote?.dialog;
    if (!dialog?.showOpenDialog) {
      new import_obsidian4.Notice(t2("exportVaultDesktopOnly"));
      return;
    }
    try {
      const items = [];
      for (const id of ids) {
        const meta = storage.getEntryMetaById(id);
        const pdfs = await storage.getPdfFiles(id);
        items.push({
          id,
          year: meta?.year ?? null,
          pdfNames: pdfs.map((f) => f.name).filter(Boolean)
        });
      }
      const pathMod = require("path");
      const fsMod = require("fs");
      const registered = listVaultsFromCandidates(
        this.vaultListCandidates(pathMod),
        {
          existsSync: (p) => fsMod.existsSync(p),
          readFileSync: (p) => fsMod.readFileSync(p, "utf8")
        }
      );
      const choices = registered.map((vault) => ({
        name: vault.name,
        path: vault.path,
        current: this.isSameVault(vault.path, basePath)
      }));
      choices.push({ name: t2("exportVaultBrowse"), path: "", browse: true });
      const target = await this.pickExportTarget(choices, registered.length === 0, dialog);
      if (!target) return;
      if (this.isSameVault(target, basePath)) {
        new import_obsidian4.Notice(t2("exportVaultSame"));
        return;
      }
      const result = await exportLiteratureToVault(
        items,
        basePath,
        target,
        fsMod.promises,
        pathMod
      );
      const copied = result.entries + result.data + result.pdfs;
      if (copied > 0) {
        new import_obsidian4.Notice(t2("exportVaultSuccess").replace("{n}", String(result.entries)).replace("{d}", String(result.data)).replace("{p}", String(result.pdfs)).replace("{path}", target));
      } else if (result.skipped > 0) {
        new import_obsidian4.Notice(t2("exportVaultAllSkipped").replace("{count}", String(result.skipped)));
      } else {
        new import_obsidian4.Notice(t2("exportVaultNoFiles"));
      }
      if (copied > 0 && result.skipped > 0) {
        new import_obsidian4.Notice(t2("exportVaultSkipped").replace("{count}", String(result.skipped)));
      }
      if (result.failed > 0) {
        new import_obsidian4.Notice(t2("exportVaultFailedFiles").replace("{count}", String(result.failed)));
      }
    } catch (e) {
      console.error("Failed to export literature to another vault:", e);
      new import_obsidian4.Notice(t2("exportFailed") + ": " + e.message);
    }
  }
  /**
   * Same directory check that also resolves symlinks: the test vault is a
   * symlink into the real vault, so `obsidian.json` (real path) and the
   * running vault's base path (symlink path) must still compare equal.
   */
  isSameVault(a, b) {
    if (isSameVaultPath(a, b)) return true;
    try {
      const fsMod = require("fs");
      return isSameVaultPath(fsMod.realpathSync(a), fsMod.realpathSync(b));
    } catch {
      return false;
    }
  }
  /**
   * Resolve the export destination: picker over registered vaults, or the
   * system directory dialog when nothing is registered / "browse" is chosen.
   */
  async pickExportTarget(choices, noRegisteredVaults, dialog) {
    const { app, t: t2 } = this.context;
    if (noRegisteredVaults) {
      return this.chooseExportDirectory(dialog, t2("exportVaultPickTitle"));
    }
    const choice = await new Promise((resolve) => {
      new VaultPickerModal(app, choices, resolve).open();
    });
    if (!choice) return null;
    if (choice.browse) {
      return this.chooseExportDirectory(dialog, t2("exportVaultPickTitle"));
    }
    return choice.path;
  }
  async chooseExportDirectory(dialog, title) {
    const picked = await dialog.showOpenDialog({
      title,
      properties: ["openDirectory", "createDirectory"]
    });
    if (picked?.canceled || !picked?.filePaths?.length) return null;
    return picked.filePaths[0];
  }
  /** Candidate locations of Obsidian's own vault registry (`obsidian.json`). */
  vaultListCandidates(pathMod) {
    const candidates = [];
    try {
      const userData = require("electron").remote?.app?.getPath?.("userData");
      if (typeof userData === "string" && userData) {
        candidates.push(pathMod.join(userData, "obsidian.json"));
      }
    } catch {
    }
    const home = process.env.HOME || process.env.USERPROFILE || "";
    if (home) {
      candidates.push(pathMod.join(home, ".config", "obsidian", "obsidian.json"));
      candidates.push(pathMod.join(home, "Library", "Application Support", "obsidian", "obsidian.json"));
    }
    if (process.env.APPDATA) {
      candidates.push(pathMod.join(process.env.APPDATA, "obsidian", "obsidian.json"));
    }
    return candidates;
  }
  generateCitation(lit) {
    const authors = (lit.authors || []).join("; ");
    const year = lit.year || "";
    const title = lit.title || "";
    const journal = lit.journal || "";
    const volume = lit.volume || "";
    const issue = lit.issue || "";
    const pages = lit.pages || "";
    const doi = lit.doi || "";
    let citation = "";
    if (authors && year && title) {
      citation = `${authors} (${year}). ${title.replace(/\.+$/, "")}.`;
      if (journal) {
        citation += ` *${journal}*,`;
        if (volume) {
          citation += ` ${volume}`;
          if (issue) {
            citation += `(${issue})`;
          }
          if (pages) {
            citation += `, ${pages}`;
          }
        }
      }
      if (doi) {
        citation += ` https://doi.org/${doi}`;
      }
    }
    return citation;
  }
  async aiAnalyzeLiterature(lit) {
    const { app, storage, settings, t: t2 } = this.context;
    if (getOllamaRunning()) {
      new import_obsidian4.Notice(t2("ollamaTaskRunning"));
      return;
    }
    const endpoint = settings.ollamaEndpoint?.trim();
    const model = settings.ollamaModel?.trim();
    if (!endpoint) {
      new import_obsidian4.Notice(t2("aiAnalysisNoEndpoint"));
      return;
    }
    if (!model) {
      new import_obsidian4.Notice(t2("aiAnalysisNoModel"));
      return;
    }
    const promptDef = await getPromptById(app, "abstract");
    const authors = (lit.authors || []).join(", ");
    let prompt = promptDef?.content.replace(/{{title}}/g, lit.title || "") ?? "";
    prompt = prompt.replace(/{{authors}}/g, authors);
    prompt = prompt.replace(/{{journal}}/g, lit.journal || "");
    prompt = prompt.replace(/{{year}}/g, lit.year?.toString() || "");
    prompt = prompt.replace(/{{abstract}}/g, lit.abstract || "");
    new import_obsidian4.Notice(t2("aiAnalyzing"));
    updateOllamaProgress({ running: true, current: 0, total: 1, label: "AI Analysis" });
    try {
      const result = await ollamaGenerate(endpoint, model, prompt);
      updateOllamaProgress({ current: 1 });
      const noteFile = await storage.getOrCreateActiveNote(lit.id);
      if (!noteFile) throw new Error(t2("createNoteFailed"));
      const currentTime = (/* @__PURE__ */ new Date()).toLocaleString().replace(/\//g, "-");
      const formattedResult = convertLatexForObsidian(result);
      const existingContent = await app.vault.adapter.read(noteFile.path);
      const analysisSection = `

## AI Analysis (${model}, ${currentTime})

${formattedResult}
`;
      await app.vault.adapter.write(noteFile.path, existingContent + analysisSection);
      const leaf = app.workspace.getLeaf("tab");
      await leaf.openFile(noteFile);
      new import_obsidian4.Notice(t2("aiAnalysisNoteSaved"));
      resetOllamaProgress();
    } catch (e) {
      console.error("[AI Analysis] Failed:", e);
      resetOllamaProgress();
      new import_obsidian4.Notice(t2("aiAnalysisError") + ": " + e.message);
    }
  }
  /**
   * Analyze a specific section of a PDF's extracted OCR text using AI,
   * then append the result to the literature's reading note.
   *
   * @param lit The literature entry
   * @param sectionId The prompt ID (e.g. "introduction", "results", "discussion")
   * @param pdfFileName The original PDF filename (used to locate the OCR text file)
   */
  async aiAnalyzeSection(lit, sectionId, pdfFileName) {
    const { app, storage, settings, t: t2 } = this.context;
    if (getOllamaRunning()) {
      new import_obsidian4.Notice(t2("ollamaTaskRunning"));
      return;
    }
    const endpoint = settings.ollamaEndpoint?.trim();
    const model = settings.ollamaModel?.trim();
    if (!endpoint) {
      new import_obsidian4.Notice(t2("aiAnalysisNoEndpoint"));
      return;
    }
    if (!model) {
      new import_obsidian4.Notice(t2("aiAnalysisNoModel"));
      return;
    }
    const ocrText = await storage.readOcrTextFile(lit.id, pdfFileName);
    if (!ocrText) {
      new import_obsidian4.Notice(t2("noOcrTextAvailable"));
      return;
    }
    const promptDef = await getPromptById(app, sectionId);
    if (!promptDef) {
      new import_obsidian4.Notice(t2("aiAnalysisPromptNotFound"));
      return;
    }
    const sectionText = extractSectionFromOcr(ocrText, sectionId);
    const prompt = promptDef.content.replace(/{{(fulltext|ocrtext)}}/g, sectionText);
    new import_obsidian4.Notice(t2("aiAnalyzing"));
    updateOllamaProgress({ running: true, current: 0, total: 1, label: "AI Analysis" });
    try {
      const result = await ollamaGenerate(endpoint, model, prompt);
      updateOllamaProgress({ current: 1 });
      const noteFile = await storage.getOrCreateActiveNote(lit.id);
      if (!noteFile) throw new Error(t2("createNoteFailed"));
      const currentTime = (/* @__PURE__ */ new Date()).toLocaleString().replace(/\//g, "-");
      const formattedResult = convertLatexForObsidian(result);
      const existingContent = await app.vault.adapter.read(noteFile.path);
      const analysisSection = `

## AI Analysis - ${promptDef.name} (${model}, ${currentTime})

${formattedResult}
`;
      await app.vault.adapter.write(noteFile.path, existingContent + analysisSection);
      const leaf = app.workspace.getLeaf("tab");
      await leaf.openFile(noteFile);
      new import_obsidian4.Notice(t2("aiAnalysisNoteSaved"));
      resetOllamaProgress();
    } catch (e) {
      console.error("[AI Analysis] Failed:", e);
      resetOllamaProgress();
      new import_obsidian4.Notice(t2("aiAnalysisError") + ": " + e.message);
    }
  }
  selectAllInGroup(selectedGroup, literature, groups) {
    if (selectedGroup === null || selectedGroup === NEW_MODIFIED_GROUP_ID) {
      return literature.map((l) => l.id);
    }
    const group = groups.find((g) => g.id === selectedGroup);
    if (!group) return [];
    const storage = this.context.storage;
    return literature.filter((l) => storage.getMatchedGroupsSync(l).some((g) => g.id === selectedGroup)).map((l) => l.id);
  }
};

// src/settings/layoutSettings.ts
var LayoutSettingsManager = class {
  constructor() {
    this.filePath = null;
    this.app = null;
    this.settings = { ...DEFAULT_LAYOUT_SETTINGS };
  }
  init(app, filePath) {
    this.app = app;
    this.filePath = filePath;
  }
  getRelativePath() {
    if (!this.filePath || !this.app) return null;
    const rootPath = this.app.vault.getRoot().path;
    let relativePath = this.filePath;
    if (relativePath.startsWith(rootPath)) {
      relativePath = relativePath.substring(rootPath.length);
      if (relativePath.startsWith("/")) {
        relativePath = relativePath.substring(1);
      }
    }
    return relativePath;
  }
  async load() {
    try {
      const relativePath = this.getRelativePath();
      if (relativePath && await this.app?.vault.adapter.exists(relativePath)) {
        const content = await this.app.vault.adapter.read(relativePath);
        const parsed = JSON.parse(content);
        this.settings = Object.assign({}, DEFAULT_LAYOUT_SETTINGS, parsed);
        delete this.settings.sidebarCollapsed;
      }
    } catch (e) {
      console.error("Failed to load layout settings:", e);
    }
    return { ...this.settings };
  }
  async save() {
    try {
      const relativePath = this.getRelativePath();
      if (!relativePath || !this.app) return;
      const dir = relativePath.substring(0, relativePath.lastIndexOf("/"));
      if (!await this.app.vault.adapter.exists(dir)) {
        await this.app.vault.createFolder(dir);
      }
      const saveObj = {};
      const keys = ["sidebarWidth", "tableHeight", "miscPanelWidth", "showRightPanel", "columnWidths"];
      for (const key of keys) {
        saveObj[key] = this.settings[key];
      }
      await this.app.vault.adapter.write(relativePath, JSON.stringify(saveObj, null, 2));
    } catch (e) {
      console.error("Failed to save layout settings:", e);
    }
  }
  get(key) {
    return this.settings[key];
  }
  async set(key, value) {
    this.settings[key] = value;
    await this.save();
  }
  getAll() {
    return { ...this.settings };
  }
  async update(settings) {
    Object.assign(this.settings, settings);
    await this.save();
  }
  async mergeFromSettings(settings) {
    const layoutKeys = ["sidebarWidth", "tableHeight", "miscPanelWidth", "showRightPanel", "columnWidths"];
    const layoutUpdates = {};
    for (const key of layoutKeys) {
      if (key in settings) {
        layoutUpdates[key] = settings[key];
      }
    }
    await this.update(layoutUpdates);
  }
};
var layoutSettings = new LayoutSettingsManager();

// src/settings/settingsFile.ts
var SETTINGS_KEYS = [
  // PluginSettings (pubmedApiKey stays in plugin data.json)
  "listFontSize",
  "detailFontSize",
  "defaultTemplate",
  "templates",
  "rgPath",
  "ollamaEndpoint",
  "ollamaModel",
  "ollamaAvailableModels",
  "ocrModel",
  // CitationSettings
  "citeOneAuthor",
  "citeTwoAuthors",
  "citeManyAuthors",
  "authorFormat",
  "etAlToken",
  "bracketLeft",
  "bracketRight",
  "biblioTemplate",
  "biblioPreset",
  "biblioSort",
  "biblioNumbering",
  "biblioAuthorSeparator",
  "biblioLastAuthorConnector",
  "biblioMaxAuthors"
];
var DEFAULT_SETTINGS = {
  ...DEFAULT_PLUGIN_SETTINGS,
  ...DEFAULT_CITATION_SETTINGS
};
var SettingsFileStore = class {
  constructor() {
    this.filePath = null;
    this.app = null;
    this.settings = { ...DEFAULT_SETTINGS };
  }
  init(app, filePath) {
    this.app = app;
    this.filePath = filePath;
  }
  getRelativePath() {
    if (!this.filePath || !this.app) return null;
    const rootPath = this.app.vault.getRoot().path;
    let relativePath = this.filePath;
    if (relativePath.startsWith(rootPath)) {
      relativePath = relativePath.substring(rootPath.length);
      if (relativePath.startsWith("/")) {
        relativePath = relativePath.substring(1);
      }
    }
    return relativePath;
  }
  /** Load config/settings.json merged over defaults. exists = the file is present. */
  async load() {
    let exists = false;
    try {
      const relativePath = this.getRelativePath();
      if (relativePath && await this.app?.vault.adapter.exists(relativePath)) {
        exists = true;
        const content = await this.app.vault.adapter.read(relativePath);
        const parsed = JSON.parse(content);
        this.settings = Object.assign({}, DEFAULT_SETTINGS, parsed);
      }
    } catch (e) {
      console.error("Failed to load settings file:", e);
    }
    return { settings: { ...this.settings }, exists };
  }
  /** Save only whitelist keys to config/settings.json. */
  async save(settings) {
    try {
      const relativePath = this.getRelativePath();
      if (!relativePath || !this.app) return;
      const dir = relativePath.substring(0, relativePath.lastIndexOf("/"));
      if (!await this.app.vault.adapter.exists(dir)) {
        await this.app.vault.createFolder(dir);
      }
      const saveObj = {};
      for (const key of SETTINGS_KEYS) {
        saveObj[key] = settings[key];
      }
      await this.app.vault.adapter.write(relativePath, JSON.stringify(saveObj, null, 2));
    } catch (e) {
      console.error("Failed to save settings file:", e);
    }
  }
};
var settingsFile = new SettingsFileStore();

// src/view/LiteratureToolbar.ts
var import_obsidian7 = require("obsidian");

// src/modal/ImportModal.ts
var import_obsidian5 = require("obsidian");

// src/parser/BibtexParser.ts
var BibtexParser = class {
  static parse(content) {
    const entries = [];
    const entryStartRegex = /@(\w+)\s*\{([^,]+),/g;
    let match;
    while ((match = entryStartRegex.exec(content)) !== null) {
      const type = match[1];
      const key = match[2].trim();
      let pos = match.index + match[0].length;
      let braceCount = 1;
      while (pos < content.length && braceCount > 0) {
        const ch = content[pos];
        if (ch === "{") braceCount++;
        else if (ch === "}") braceCount--;
        pos++;
      }
      const body = content.substring(match.index + match[0].length, pos - 1);
      const entry = { type, key };
      const fieldStartRegex = /(\w+)\s*=\s*/g;
      let fieldMatch;
      while ((fieldMatch = fieldStartRegex.exec(body)) !== null) {
        const fieldName = fieldMatch[1].toLowerCase();
        const valueStart = fieldMatch.index + fieldMatch[0].length;
        if (valueStart >= body.length) break;
        const quote = body[valueStart];
        let rawValue;
        if (quote === "{") {
          let bCount = 1;
          let vPos = valueStart + 1;
          while (vPos < body.length && bCount > 0) {
            const ch = body[vPos];
            if (ch === "{") bCount++;
            else if (ch === "}") bCount--;
            vPos++;
          }
          rawValue = body.substring(valueStart + 1, vPos - 1);
        } else {
          const endQuote = body.indexOf(quote, valueStart + 1);
          if (endQuote === -1) continue;
          rawValue = body.substring(valueStart + 1, endQuote);
        }
        let fieldValue = rawValue.replace(/\n/g, " ").replace(/\s+/g, " ").trim();
        if (fieldName === "author") {
          let authors = fieldValue.split(/\s+and\s+/i).map((s) => s.trim()).filter((s) => s);
          if (authors.length <= 1) {
            authors = fieldValue.split(";").map((s) => s.trim()).filter((s) => s);
          }
          fieldValue = authors;
        } else if (fieldName === "keywords") {
          fieldValue = fieldValue.split(/[;\n]/).map((s) => s.trim()).filter((s) => s);
        }
        entry[fieldName] = fieldValue;
      }
      entries.push(entry);
    }
    return entries;
  }
  static toLiterature(entry) {
    return {
      title: typeof entry.title === "string" ? entry.title.trim() : "",
      authors: Array.isArray(entry.author) ? entry.author.filter((a) => typeof a === "string") : [],
      year: entry.year === null || entry.year === void 0 ? null : typeof entry.year === "number" ? entry.year : parseInt(entry.year, 10) || null,
      journal: typeof entry.journal === "string" ? entry.journal.trim() : typeof entry.journaltitle === "string" ? entry.journaltitle.trim() : "",
      journalFull: typeof entry.journal === "string" ? entry.journal.trim() : typeof entry.journaltitle === "string" ? entry.journaltitle.trim() : "",
      volume: typeof entry.volume === "string" ? entry.volume.trim() : "",
      issue: typeof entry.number === "string" ? entry.number.trim() : "",
      pages: typeof entry.pages === "string" ? entry.pages.trim() : "",
      doi: typeof entry.doi === "string" && entry.doi.trim() ? entry.doi.trim() : null,
      pmid: typeof entry.pmid === "string" && entry.pmid.trim() ? entry.pmid.trim() : null,
      institution: typeof entry.institution === "string" ? entry.institution.trim() : "",
      issn: typeof entry.issn === "string" ? entry.issn.trim() : "",
      abstract: typeof entry.abstract === "string" ? entry.abstract.trim() : "",
      keywords: Array.isArray(entry.keywords) ? entry.keywords.filter((k) => typeof k === "string") : [],
      pubtype: [],
      url: typeof entry.url === "string" ? entry.url.trim() : "",
      fund: ""
    };
  }
};

// src/parser/CnkiParser.ts
var _CnkiParser = class _CnkiParser {
  /** Parse a raw CNKI export (possibly containing many records). */
  static parse(text) {
    return _CnkiParser.splitRecords(text).map((block) => _CnkiParser.toLiterature(_CnkiParser.readFields(block)));
  }
  // ── Private ─────────────────────────────────────────────────
  /**
   * Split the export into one string per record.
   *
   * Records are separated by a blank line, but CNKI also emits bare BOM
   * characters on their own line in the middle of a record — once the BOMs
   * are stripped those become blank lines too, so fragments left without a
   * record-start label are folded back into the record they came from.
   */
  static splitRecords(text) {
    const normalized = text.replace(/\uFEFF/g, "").replace(/\r\n?/g, "\n");
    const records = [];
    for (const block of normalized.split(/\n[ \t]*\n/)) {
      if (!block.trim()) continue;
      if (records.length === 0 || _CnkiParser.RECORD_START.test(block)) {
        records.push(block);
      } else {
        records[records.length - 1] += "\n" + block;
      }
    }
    return records;
  }
  /** Read one record block into `key → value`, joining wrapped lines. */
  static readFields(block) {
    const fields = /* @__PURE__ */ new Map();
    let lastKey = "";
    for (const rawLine of block.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = line.match(_CnkiParser.FIELD_LINE);
      const key = match && _CnkiParser.FIELD_KEYS.has(match[1].toLowerCase()) ? match[1].toLowerCase() : "";
      if (!key || !match) {
        if (lastKey) {
          fields.set(lastKey, `${fields.get(lastKey) ?? ""} ${line}`.trim());
        }
        continue;
      }
      const value = match[2].trim();
      fields.set(key, fields.has(key) ? `${fields.get(key)} ${value}` : value);
      lastKey = key;
    }
    return fields;
  }
  static toLiterature(fields) {
    const value = (key) => (fields.get(key) ?? "").trim();
    const list = (key) => value(key).split(";").map((part) => part.trim()).filter((part) => part.length > 0);
    const journal = value("source");
    return {
      title: value("title"),
      authors: list("author"),
      // `Year-年` is absent on some records; `PubTime-发表时间`
      // ("2026-09-15" or "2026-07-06 08:11") always carries one.
      year: _CnkiParser.readYear(value("year") || value("pubtime")),
      journal,
      journalFull: journal,
      volume: value("volume"),
      issue: value("period"),
      pages: value("pagecount"),
      doi: value("doi") || null,
      pmid: null,
      institution: value("organ"),
      issn: value("issn"),
      abstract: value("summary"),
      keywords: list("keyword"),
      pubtype: [],
      // CNKI separates funding programmes with ";;" and leaves a
      // trailing separator behind.
      fund: value("fund").replace(/;{2,}/g, ";").replace(/;\s*$/, ""),
      url: value("url")
    };
  }
  static readYear(raw) {
    const match = raw.match(/\b(1[89]\d{2}|20\d{2})\b/);
    return match ? parseInt(match[1], 10) : null;
  }
};
/**
 * The English field keys CNKI emits. A label-shaped line whose key is not
 * in this set counts as a wrapped value instead: continuation lines can
 * legitimately start with `Word-...:` (e.g. "COVID-19疫情: ...").
 */
_CnkiParser.FIELD_KEYS = /* @__PURE__ */ new Set([
  "srcdatabase",
  "title",
  "author",
  "organ",
  "source",
  "keyword",
  "summary",
  "pubtime",
  "firstduty",
  "fund",
  "year",
  "volume",
  "period",
  "pagecount",
  "clc",
  "issn",
  "url",
  "doi"
]);
/** One field line: `Title-题名: 值`, `Author-作者:值`, or a bare `DOI: 值`. */
_CnkiParser.FIELD_LINE = /^([A-Za-z][A-Za-z0-9]*)\s*(?:-[^:\n]*?)?\s*[:：][ \t]?(.*)$/;
/** A block that starts a new record rather than continuing the previous one. */
_CnkiParser.RECORD_START = /^(?:SrcDatabase|Title)\s*-/m;
var CnkiParser = _CnkiParser;

// src/parser/RisParser.ts
var _RisParser = class _RisParser {
  /** Parse a raw RIS export (possibly containing many records). */
  static parse(text) {
    return _RisParser.readRecords(text).map((fields) => _RisParser.toLiterature(fields));
  }
  // ── Private ─────────────────────────────────────────────────
  /**
   * Split the export into records and read each into `tag → values`.
   *
   * `ER` normally ends a record, but exporters occasionally drop it, so a
   * new `TY` starts a fresh record as well.
   */
  static readRecords(text) {
    const normalized = text.replace(/\uFEFF/g, "").replace(/\r\n?/g, "\n");
    const records = [];
    let current = null;
    let lastTag = "";
    for (const rawLine of normalized.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = line.match(_RisParser.TAG_LINE);
      const tag = match && _RisParser.TAGS.has(match[1]) ? match[1] : "";
      if (!tag || !match) {
        if (current && lastTag) {
          const values2 = current.get(lastTag);
          if (values2 && values2.length > 0) {
            values2[values2.length - 1] = `${values2[values2.length - 1]} ${line}`.trim();
          }
        }
        continue;
      }
      if (tag === "TY" && current) {
        current = null;
      }
      if (!current) {
        current = /* @__PURE__ */ new Map();
        records.push(current);
      }
      const value = match[2].trim();
      const values = current.get(tag) ?? [];
      values.push(value);
      current.set(tag, values);
      if (tag === "ER") {
        current = null;
        lastTag = "";
      } else {
        lastTag = tag;
      }
    }
    return records;
  }
  /** First non-empty value among `tags`, whitespace-collapsed. */
  static scalar(fields, ...tags) {
    for (const tag of tags) {
      for (const value of fields.get(tag) ?? []) {
        const clean = value.replace(/\s+/g, " ").trim();
        if (clean) return clean;
      }
    }
    return "";
  }
  /** Every value among `tags`, split on `;` and cleaned. */
  static list(fields, ...tags) {
    const out = [];
    for (const tag of tags) {
      for (const value of fields.get(tag) ?? []) {
        for (const part of value.split(";")) {
          const clean = part.replace(/\s+/g, " ").trim();
          if (clean) out.push(clean);
        }
      }
    }
    return out;
  }
  static toLiterature(fields) {
    const scalar = (...tags) => _RisParser.scalar(fields, ...tags);
    const journalFull = scalar("T2", "JO", "JF", "JT");
    const journal = scalar("JA", "J2", "JI", "TA") || journalFull;
    const type = scalar("TY").toUpperCase();
    const institution = type === "THES" || type === "RPRT" ? scalar("PB") : "";
    const startPage = scalar("SP");
    const endPage = scalar("EP");
    const pages = !startPage || endPage === startPage ? startPage : endPage ? `${startPage}-${endPage}` : startPage;
    const keywords = [...new Set(
      _RisParser.list(fields, "KW").map((keyword) => keyword.replace(/\.$/, "").trim())
    )].filter((keyword) => keyword.length > 0);
    const authors = _RisParser.list(fields, "AU");
    const fallbackAuthors = authors.length > 0 ? authors : _RisParser.list(fields, "A1", "A2");
    const doi = scalar("DO");
    return {
      title: scalar("TI", "T1", "BT"),
      authors: fallbackAuthors,
      year: _RisParser.readYear(scalar("PY", "Y1", "DA")),
      journal,
      journalFull,
      volume: scalar("VL", "VO"),
      issue: scalar("IS"),
      pages,
      doi: doi || null,
      pmid: null,
      institution,
      issn: scalar("SN"),
      abstract: scalar("AB", "N2"),
      keywords,
      pubtype: [],
      url: scalar("UR"),
      fund: ""
    };
  }
  static readYear(raw) {
    const match = raw.match(/\b(1[89]\d{2}|20\d{2})\b/);
    return match ? parseInt(match[1], 10) : null;
  }
};
/** `TI  - value`, `TY - JOUR`, `A1  - value` — tags are one or two characters. */
_RisParser.TAG_LINE = /^([A-Z][A-Z0-9])[ \t]{0,2}-[ \t]?(.*)$/;
/**
 * Tags this parser understands. A tag-shaped line whose tag is not in this
 * set is a wrapped value instead, so a continuation line like "XY  - ..."
 * cannot invent a field.
 */
_RisParser.TAGS = new Set("TY A1 A2 A3 A4 AB AD AN AU AV BT C1 C2 C3 C4 C5 C6 C7 C8 CA CN CP CT CY DA DB DO DP ED EP ET ID IS J1 J2 JA JF JO JT KW L1 L2 L3 L4 LA LB LK M1 M2 M3 N1 N2 NV OP PB PP PY RI RN RP SE SN SP ST TA TI T1 T2 T3 TT U1 U2 U3 UR VL VO Y1 Y2 ER".split(" "));
var RisParser = _RisParser;

// src/parser/PubMedParser.ts
var PubMedParser = class _PubMedParser {
  /** Extract PMID list from esearch JSON response */
  static parseSearchResponse(json) {
    try {
      const idList = json?.esearchresult?.idlist;
      if (!Array.isArray(idList)) {
        console.warn("[PubMed] Unexpected esearch response structure", json);
        return [];
      }
      return idList.map((id) => String(id));
    } catch (e) {
      console.error("[PubMed] Failed to parse search response:", e);
      return [];
    }
  }
  /** Parse esearch JSON response with usehistory=y into structured result */
  static parseSearchResponseWithHistory(json) {
    const er = json?.esearchresult;
    const count = parseInt(String(er?.count ?? "0"), 10);
    const webEnv = String(er?.webenv ?? "");
    const queryKey = String(er?.querykey ?? "");
    const idList = Array.isArray(er?.idlist) ? er.idlist.map((id) => String(id)) : [];
    return { count, webEnv, queryKey, pmidList: idList };
  }
  /** Parse esummary JSON response into an array of PubMedResultRaw */
  static parseSummaryResponse(json) {
    const results = [];
    try {
      const uids = json?.result?.uids;
      if (!Array.isArray(uids)) {
        console.warn("[PubMed] Unexpected esummary response structure", json);
        return [];
      }
      for (const uid of uids) {
        try {
          const item = json.result[String(uid)];
          if (!item) continue;
          const authors = [];
          if (Array.isArray(item.authors)) {
            for (const author of item.authors) {
              if (typeof author.name === "string" && author.name.trim()) {
                authors.push(author.name.trim());
              }
            }
          }
          const pubdate = item.pubdate || item.epubdate || "";
          const yearMatch = pubdate.match(/\b(\d{4})\b/);
          const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
          let doi = null;
          const elocationid = item.elocationid || "";
          const doiMatch = elocationid.match(/doi:\s*(10\.[\d.]+\/\S+)/i);
          if (doiMatch) {
            doi = doiMatch[1].replace(/\.$/, "");
          } else if (typeof item.doi === "string" && item.doi.trim()) {
            doi = item.doi.trim();
          }
          results.push({
            pmid: String(item.pmid || item.uid || ""),
            title: typeof item.title === "string" ? item.title.trim() : "Untitled",
            authors,
            year,
            journal: typeof item.source === "string" ? item.source.trim() : "",
            journalFull: "",
            volume: typeof item.volume === "string" ? item.volume.trim() : "",
            issue: typeof item.issue === "string" ? item.issue.trim() : "",
            pages: typeof item.pages === "string" ? item.pages.trim() : "",
            doi,
            issn: typeof item.issn === "string" ? item.issn.trim() : "",
            institution: "",
            pubtype: []
          });
        } catch (e) {
          console.error(`[PubMed] Failed to parse item uid=${uid}:`, e);
        }
      }
    } catch (e) {
      console.error("[PubMed] Failed to parse summary response:", e);
    }
    return results;
  }
  /**
   * Filter out grant/funding types from PubMed PublicationType values.
   * PubMed mixes funding information (MeSH Category V terms like
   * "Research Support, N.I.H., Extramural") into the PT field; these are
   * not publication types and are dropped.
   */
  static cleanPubTypes(pubtypes) {
    const FUNDING_PATTERNS = [
      /^Research Support/,
      // Research Support, N.I.H. / Non-U.S. Gov't / ...
      /^U\.S\. Gov't/,
      // legacy grant types without the prefix (pre-2007 data)
      /^Support of Research/
    ];
    return pubtypes.filter(
      (t2) => !FUNDING_PATTERNS.some((pattern) => pattern.test(t2))
    );
  }
  /**
   * Whether a parsed record is meaningful enough to import. Records missing
   * required fields (title, journal), records with no real author (placeholder
   * "Unknown"), or records that cannot produce a stable ID (no year, and no
   * doi/pmid/pages — generateId() would fall back to a random suffix) are
   * rejected.
   */
  static isValidResult(raw) {
    if (!raw.title || raw.title === "Untitled") return false;
    if (!raw.journal) return false;
    if (raw.authors.length === 0) return false;
    if (raw.authors.some((a) => !a || a.toLowerCase() === "unknown")) return false;
    if (!raw.year) return false;
    if (!raw.doi && !raw.pmid && !raw.pages) return false;
    return true;
  }
  /** Convert PubMedResultRaw to NewLiteratureInput for storage.addLiterature() */
  static toLiteratureInput(raw) {
    return {
      title: raw.title,
      authors: raw.authors,
      year: raw.year,
      journal: raw.journal,
      journalFull: raw.journalFull || "",
      volume: raw.volume,
      issue: raw.issue,
      pages: raw.pages,
      doi: raw.doi,
      pmid: raw.pmid || null,
      institution: raw.institution || "",
      issn: raw.issn || "",
      abstract: raw.abstract || "",
      keywords: raw.keywords || [],
      pubtype: raw.pubtype || [],
      url: "",
      fund: ""
    };
  }
  // ── efetch XML parser ──────────────────────────────────────
  /**
   * Parse NCBI efetch XML response into NewLiteratureInput[].
   * efetch returns full article data (abstract, keywords, DOI, full authors).
   */
  static parseEfetchXML(xmlStr) {
    const results = [];
    try {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlStr, "text/xml");
      const articles = xmlDoc.getElementsByTagName("PubmedArticle");
      for (let i = 0; i < articles.length; i++) {
        try {
          const article = articles[i];
          const pmid = _PubMedParser._text(article, "MedlineCitation > PMID") || _PubMedParser._getArticleId(article, "pubmed");
          const title = _PubMedParser._text(article, "MedlineCitation > Article > ArticleTitle") || "";
          const authors = [];
          let institution = "";
          const authorList = article.querySelector("MedlineCitation > Article > AuthorList");
          if (authorList) {
            const authorEls = authorList.querySelectorAll("Author");
            authorEls.forEach((auth, idx) => {
              const last = _PubMedParser._text(auth, "LastName");
              const fore = _PubMedParser._text(auth, "ForeName") || _PubMedParser._text(auth, "FirstName") || "";
              if (last) {
                authors.push(fore ? `${last}, ${fore}` : last);
              }
              if (idx === 0) {
                const affil = _PubMedParser._text(auth, "AffiliationInfo > Affiliation");
                if (affil) {
                  institution = affil;
                }
              }
            });
          }
          let year = null;
          const pubDateEl = article.querySelector("MedlineCitation > Article > Journal > JournalIssue > PubDate");
          if (pubDateEl) {
            const yearStr = _PubMedParser._text(pubDateEl, "Year");
            if (yearStr) {
              const m = yearStr.match(/\b(\d{4})\b/);
              if (m) year = parseInt(m[1], 10);
            }
          }
          const journal = _PubMedParser._text(article, "MedlineCitation > Article > Journal > ISOAbbreviation") || _PubMedParser._text(article, "MedlineCitation > Article > Journal > Title") || "";
          const journalFull = _PubMedParser._text(article, "MedlineCitation > Article > Journal > Title") || "";
          const issn = _PubMedParser._text(article, "MedlineCitation > Article > Journal > ISSN") || "";
          const volume = _PubMedParser._text(article, "MedlineCitation > Article > Journal > JournalIssue > Volume") || "";
          const issue = _PubMedParser._text(article, "MedlineCitation > Article > Journal > JournalIssue > Issue") || "";
          const pages = _PubMedParser._text(article, "MedlineCitation > Article > Pagination > MedlinePgn") || "";
          const doi = _PubMedParser._getArticleId(article, "doi");
          const abstractParts = [];
          const abstractEls = article.querySelectorAll("MedlineCitation > Article > Abstract > AbstractText");
          if (abstractEls.length > 0) {
            abstractEls.forEach((el) => {
              const label = el.getAttribute("Label");
              const text = el.textContent || "";
              if (label && text) {
                abstractParts.push(`${label}: ${text}`);
              } else if (text) {
                abstractParts.push(text);
              }
            });
          }
          const abstract = abstractParts.join("\n");
          const keywords = [];
          const keywordLists = article.querySelectorAll("MedlineCitation > KeywordList");
          keywordLists.forEach((kl) => {
            const kwEls = kl.querySelectorAll("Keyword");
            kwEls.forEach((kw) => {
              const k = (kw.textContent || "").trim();
              if (k) keywords.push(k);
            });
          });
          const pubtype = [];
          const ptEls = article.querySelectorAll("PubmedData > PublicationTypeList > PublicationType");
          ptEls.forEach((el) => {
            const t2 = (el.textContent || "").trim();
            if (t2) pubtype.push(t2);
          });
          const cleanedPubtype = _PubMedParser.cleanPubTypes(pubtype);
          results.push({
            title,
            authors,
            year,
            journal,
            journalFull,
            volume,
            issue,
            pages,
            doi,
            pmid: pmid || null,
            institution,
            issn,
            abstract,
            keywords: [...new Set(keywords)],
            pubtype: cleanedPubtype,
            url: "",
            fund: ""
          });
        } catch (e) {
          console.error(`[PubMed] Failed to parse efetch article #${i}:`, e);
        }
      }
    } catch (e) {
      console.error("[PubMed] Failed to parse efetch XML:", e);
    }
    return results;
  }
  /** Helper: get text content of a child element via CSS selector */
  static _text(parent, selector) {
    const el = parent.querySelector(selector);
    return el?.textContent?.trim() ?? "";
  }
  /** Helper: find ArticleId by IdType attribute */
  static _getArticleId(article, idType) {
    const selector = `PubmedData > ArticleIdList > ArticleId[IdType="${idType}"]`;
    const el = article.querySelector(selector);
    const val = el?.textContent?.trim();
    return val || null;
  }
};

// src/parser/MedlineParser.ts
var MedlineParser = class _MedlineParser {
  /**
   * Parse a raw medline text string (possibly containing multiple records)
   * into an array of PubMedResultRaw.
   */
  static parse(text) {
    const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const blocks = normalized.split(/\n(?=PMID\s*- )/).filter((b) => b.trim().length > 0);
    const results = [];
    for (const block of blocks) {
      try {
        const parsed = _MedlineParser._parseOne(block);
        if (parsed) results.push(parsed);
      } catch (e) {
        console.error("[MedlineParser] Failed to parse a record:", e);
      }
    }
    return results;
  }
  // ── Private ─────────────────────────────────────────────────
  /**
   * Parse a single medline record block into a PubMedResultRaw.
   * Returns null if the block has no PMID or title.
   */
  static _parseOne(block) {
    const lines = block.split("\n");
    const joined = [];
    for (const rawLine of lines) {
      if (rawLine.startsWith("      ") && joined.length > 0) {
        const trimmed = rawLine.trimEnd();
        if (trimmed.length > 6) {
          joined[joined.length - 1] += " " + trimmed.substring(6).trimStart();
        }
      } else {
        joined.push(rawLine);
      }
    }
    const firstValue = (prefix) => {
      for (const line of joined) {
        if (line.startsWith(prefix)) {
          return line.substring(prefix.length).trim();
        }
      }
      return "";
    };
    const allValues = (prefix) => {
      const vals = [];
      for (const line of joined) {
        if (line.startsWith(prefix)) {
          const v = line.substring(prefix.length).trim();
          if (v) vals.push(v);
        }
      }
      return vals;
    };
    const pmid = firstValue("PMID- ");
    if (!pmid) return null;
    const title = firstValue("TI  - ");
    if (!title) return null;
    let authors = allValues("FAU - ");
    if (authors.length === 0) {
      authors = allValues("AU  - ");
    }
    const dp = firstValue("DP  - ");
    let year = null;
    if (dp) {
      const m = dp.match(/\b(\d{4})\b/);
      if (m) year = parseInt(m[1], 10);
    }
    const journal = firstValue("TA  - ") || firstValue("JT  - ") || "";
    const journalFull = firstValue("JT  - ") || "";
    const volume = firstValue("VI  - ") || "";
    const issue = firstValue("IP  - ") || "";
    const pages = firstValue("PG  - ") || "";
    const institution = firstValue("AD  - ") || "";
    let doi = null;
    for (const tag of ["AID - ", "LID - "]) {
      for (const value of allValues(tag)) {
        const doiMatch = value.match(/^(10\.[\d.]+\/\S+?)\s*\[doi\]/i);
        if (doiMatch) {
          doi = doiMatch[1].replace(/[.,;:]$/, "");
          break;
        }
      }
      if (doi) break;
    }
    const abstract = firstValue("AB  - ") || "";
    const keywords = [];
    for (const kw of allValues("MH  - ")) {
      const base = kw.split("*")[0].trim().replace(/\s*\/.*$/, "");
      if (base && !keywords.includes(base)) keywords.push(base);
    }
    for (const kw of allValues("OT  - ")) {
      if (!keywords.includes(kw)) keywords.push(kw);
    }
    const issn = (firstValue("IS  - ") || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
    const pubtype = PubMedParser.cleanPubTypes(allValues("PT  - "));
    return {
      pmid,
      title,
      authors,
      year,
      journal,
      journalFull,
      volume,
      issue,
      pages,
      doi,
      issn,
      institution,
      abstract,
      keywords,
      pubtype
    };
  }
};

// src/parser/ImportParser.ts
var _ImportParser = class _ImportParser {
  static detect(content) {
    if (_ImportParser.CNKI_FIELD_LINE.test(content)) return "cnki";
    if (_ImportParser.MEDLINE_HEADER.test(content) && _ImportParser.MEDLINE_FIELD.test(content)) {
      return "medline";
    }
    if (_ImportParser.RIS_HEADER.test(content) && _ImportParser.RIS_FIELD.test(content)) {
      return "ris";
    }
    return "bibtex";
  }
  static parse(content) {
    const format = _ImportParser.detect(content);
    if (format === "cnki") {
      return { format, literatures: CnkiParser.parse(content) };
    }
    if (format === "ris") {
      return { format, literatures: RisParser.parse(content) };
    }
    if (format === "medline") {
      return {
        format,
        literatures: MedlineParser.parse(content).map((result) => PubMedParser.toLiteratureInput(result))
      };
    }
    return {
      format,
      literatures: BibtexParser.parse(content).map((entry) => BibtexParser.toLiterature(entry))
    };
  }
};
_ImportParser.CNKI_FIELD_LINE = /^(?:SrcDatabase|Title|Author|Source|Keyword|Summary|PubTime|Organ)-[^:\n]*[:：]/m;
/** MEDLINE record header — `PMID- 12345` at the start of a line. */
_ImportParser.MEDLINE_HEADER = /^PMID[ \t]*- \d+/m;
/** Another line-initial MEDLINE tag, so a stray `PMID- ` line is not enough. */
_ImportParser.MEDLINE_FIELD = /^(?:TI|FAU|AU|DP|AB|TA|JT|PT|LID|AID|VI|PG|IS)[ \t]*- \S/m;
/** RIS record header — `TY` must start the line. */
_ImportParser.RIS_HEADER = /^TY[ \t]{0,2}-/m;
/** A second line-initial RIS tag, so a stray `TY  - ` is not enough. */
_ImportParser.RIS_FIELD = /^(?:AU|A1|A2|TI|T1|PY|ER)[ \t]{0,2}-/m;
var ImportParser = _ImportParser;

// src/modal/ImportModal.ts
var ImportModal = class extends import_obsidian5.Modal {
  constructor(app, storage, onImport) {
    super(app);
    /** "Delete the source file after import" — desktop only, opt-in per import. */
    this.deleteSourceCheckbox = null;
    this.storage = storage;
    this.onImport = onImport;
    this.t = (key) => t(this.app, key);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.createEl("h2", { text: this.t("importLiterature") });
    contentEl.createEl("p", { text: this.t("importFileHint"), cls: "literature-modal-subtitle" });
    if (import_obsidian5.Platform.isDesktopApp) {
      const optionRow = contentEl.createDiv("literature-import-delete-option");
      const checkbox = optionRow.createEl("input", { type: "checkbox" });
      checkbox.id = "literature-import-delete-source";
      const label = optionRow.createEl("label", { text: this.t("importDeleteSource") });
      label.htmlFor = checkbox.id;
      this.deleteSourceCheckbox = checkbox;
    }
    const fileInput = contentEl.createEl("input", { type: "file" });
    fileInput.accept = ".bib,.bibtex,.txt,.ris,.nbib";
    fileInput.style.display = "none";
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian5.ButtonComponent(buttonContainer).setButtonText(this.t("cancel")).onClick(() => this.close());
    new import_obsidian5.ButtonComponent(buttonContainer).setButtonText(this.t("importLiterature")).setCta().onClick(() => fileInput.click());
    fileInput.addEventListener("change", (e) => this.handleFileSelect(e));
  }
  async handleFileSelect(e) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result;
      await this.parseAndImport(content, file);
    };
    reader.readAsText(file);
  }
  async parseAndImport(content, sourceFile) {
    const { format, literatures } = ImportParser.parse(content);
    if (literatures.length === 0) {
      new import_obsidian5.Notice(this.t("noLiterature"));
      this.close();
      return;
    }
    this.storage.refreshAllEntryMeta();
    const allIds = new Set(this.storage.allEntryMeta.map((m) => m.id));
    let imported = 0;
    let skipped = 0;
    let duplicate = 0;
    const progressBar = this.contentEl.createEl("div", "literature-progress-bar");
    const progressText = this.contentEl.createEl("div", "literature-progress-text");
    await this.storage.withPdfRebuildBatch(async () => {
      for (let i = 0; i < literatures.length; i++) {
        const literature = literatures[i];
        if (!literature.title || !literature.authors || !literature.year) {
          skipped++;
          continue;
        }
        const generatedId = generateId(literature.authors, literature.year, literature.doi, literature.pmid, literature.pages);
        if (allIds.has(generatedId)) {
          duplicate++;
          continue;
        }
        await this.storage.addLiterature(literature);
        imported++;
        allIds.add(generatedId);
        const progress = (i + 1) / literatures.length * 100;
        progressBar.style.width = `${progress}%`;
        progressText.textContent = `${this.t("importing")} ${i + 1}/${literatures.length}`;
      }
    });
    const deleteRequested = this.deleteSourceCheckbox?.checked === true;
    let sourceDeleted = false;
    let sourceDeleteError = "";
    if (deleteRequested && sourceFile && imported > 0) {
      const result = await this.trashSourceFile(sourceFile);
      sourceDeleted = result.ok;
      sourceDeleteError = result.error ?? "";
    }
    const formatLabels = {
      bibtex: "importFormatBibtex",
      cnki: "importFormatCnki",
      ris: "importFormatRis",
      medline: "importFormatMedline"
    };
    const formatName = this.t(formatLabels[format]);
    const msg = `${this.t("imported")} ${imported} \xB7 ${formatName}` + (skipped > 0 ? `, ${this.t("skipped")} ${skipped}` : "") + (duplicate > 0 ? `, ${this.t("duplicated")} ${duplicate}` : "") + (sourceDeleted ? ` \xB7 ${this.t("importSourceDeleted")}` : "");
    new import_obsidian5.Notice(msg);
    if (sourceDeleteError) {
      new import_obsidian5.Notice(`${this.t("importSourceDeleteFailed")} ${sourceDeleteError}`.trim());
    } else if (deleteRequested && imported === 0) {
      new import_obsidian5.Notice(this.t("importSourceKept"));
    }
    this.onImport();
    this.close();
  }
  /**
   * Move the imported source file to the OS trash (recoverable), never
   * unlink. Path resolution mirrors the PDF-drop path: `webUtils` on
   * Electron ≥ 32, `File.path` on older builds. Never throws — the import
   * itself already succeeded, so a cleanup failure must not look like one.
   */
  async trashSourceFile(file) {
    try {
      const { webUtils, shell } = require("electron");
      const sourcePath = webUtils?.getPathForFile?.(file) || file.path || "";
      if (!sourcePath) return { ok: false };
      await shell.trashItem(sourcePath);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  }
};

// src/modal/NewLiteratureModal.ts
var import_obsidian6 = require("obsidian");
var NewLiteratureModal = class extends import_obsidian6.Modal {
  constructor(app, storage, onSave) {
    super(app);
    this.storage = storage;
    this.onSave = onSave;
    this.t = (key) => t(this.app, key);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("literature-modal-content");
    contentEl.createEl("h2", { text: this.t("addLiterature"), cls: "literature-modal-title" });
    contentEl.createEl("p", { text: this.t("newLitTip"), cls: "literature-modal-subtitle" });
    const form = contentEl.createDiv("literature-form");
    const titleField = form.createDiv("literature-form-field");
    const titleLabel = titleField.createEl("label");
    titleLabel.innerHTML = this.t("title") + ' <span class="literature-required">*</span>';
    const titleInput = new import_obsidian6.TextComponent(titleField).setPlaceholder(this.t("enterTitle")).setValue("");
    const row1 = form.createDiv("literature-form-row");
    const authorsField = row1.createDiv("literature-form-field");
    const authorsLabel = authorsField.createEl("label");
    authorsLabel.innerHTML = this.t("authors") + ' <span class="literature-required">*</span>';
    const authorsInput = new import_obsidian6.TextComponent(authorsField).setPlaceholder(this.t("enterAuthors")).setValue("");
    authorsField.createEl("span", { text: this.t("authorsTip"), cls: "literature-form-hint" });
    const yearField = row1.createDiv("literature-form-field");
    const yearLabel = yearField.createEl("label");
    yearLabel.innerHTML = this.t("year") + ' <span class="literature-required">*</span>';
    const yearInput = new import_obsidian6.TextComponent(yearField).setPlaceholder(this.t("enterYear")).setValue((/* @__PURE__ */ new Date()).getFullYear().toString());
    const journalField = form.createDiv("literature-form-field");
    const journalLabel = journalField.createEl("label");
    journalLabel.innerHTML = this.t("journal") + ' <span class="literature-required">*</span>';
    const journalInput = new import_obsidian6.TextComponent(journalField).setPlaceholder(this.t("enterJournal")).setValue("");
    const row2 = form.createDiv("literature-form-row");
    const volumeField = row2.createDiv("literature-form-field");
    const volumeLabel = volumeField.createEl("label");
    volumeLabel.textContent = this.t("volume");
    const volumeInput = new import_obsidian6.TextComponent(volumeField).setPlaceholder(this.t("enterVolume")).setValue("");
    const issueField = row2.createDiv("literature-form-field");
    const issueLabel = issueField.createEl("label");
    issueLabel.textContent = this.t("issue");
    const issueInput = new import_obsidian6.TextComponent(issueField).setPlaceholder(this.t("enterIssue")).setValue("");
    const row3 = form.createDiv("literature-form-row");
    const pagesField = row3.createDiv("literature-form-field");
    const pagesLabel = pagesField.createEl("label");
    pagesLabel.textContent = this.t("pages");
    const pagesInput = new import_obsidian6.TextComponent(pagesField).setPlaceholder(this.t("enterPages")).setValue("");
    const doiField = row3.createDiv("literature-form-field");
    const doiLabel = doiField.createEl("label");
    doiLabel.textContent = this.t("doi");
    const doiInput = new import_obsidian6.TextComponent(doiField).setPlaceholder(this.t("enterDoi")).setValue("");
    const row4 = form.createDiv("literature-form-row");
    const urlField = row4.createDiv("literature-form-field");
    const urlLabel = urlField.createEl("label");
    urlLabel.textContent = this.t("url");
    const urlInput = new import_obsidian6.TextComponent(urlField).setPlaceholder(this.t("enterUrl")).setValue("");
    const fundField = row4.createDiv("literature-form-field");
    const fundLabel = fundField.createEl("label");
    fundLabel.textContent = this.t("fund");
    const fundInput = new import_obsidian6.TextComponent(fundField).setPlaceholder(this.t("enterFund")).setValue("");
    const abstractField = form.createDiv("literature-form-field");
    const abstractLabel = abstractField.createEl("label");
    abstractLabel.innerHTML = this.t("abstract") + ' <span class="literature-required">*</span>';
    const abstractInput = new import_obsidian6.TextAreaComponent(abstractField).setPlaceholder(this.t("enterAbstract")).setValue("");
    const actions = contentEl.createDiv("literature-modal-actions");
    const cancelBtn = new import_obsidian6.ButtonComponent(actions).setButtonText(this.t("cancel")).onClick(() => this.close());
    cancelBtn.buttonEl.addClasses(["literature-btn", "literature-btn-secondary"]);
    const confirmBtn = new import_obsidian6.ButtonComponent(actions).setButtonText(this.t("confirm")).setDisabled(true);
    confirmBtn.buttonEl.addClasses(["literature-btn", "literature-btn-primary"]);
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
        const authors = authorsStr.split(/[,;，；]/).map((a) => a.trim()).filter((a) => a);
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
          new import_obsidian6.Notice(this.t("newLitInvalid"));
          return;
        }
        if (authors.some((a) => a.toLowerCase() === "unknown")) {
          new import_obsidian6.Notice(this.t("newLitUnknownAuthor"));
          return;
        }
        if (!doi && !pages) {
          new import_obsidian6.Notice(this.t("newLitNoStableId"));
          return;
        }
        const literature = {
          title,
          authors,
          year,
          journal,
          journalFull: "",
          volume,
          issue,
          pages,
          doi,
          pmid: null,
          institution: "",
          issn: "",
          abstract,
          keywords: [],
          pubtype: [],
          url,
          fund
        };
        const saved = await this.storage.addLiterature(literature);
        this.close();
        this.onSave(saved);
      } catch (e) {
        console.error("Failed to create literature:", e);
        new import_obsidian6.Notice(this.t("createLitError"));
      }
    });
    validateForm();
  }
};

// src/view/BaseComponent.ts
var BaseComponent = class {
  constructor(context, container) {
    this.context = context;
    this.container = container;
  }
};

// src/view/LiteratureToolbar.ts
var _LiteratureToolbar = class _LiteratureToolbar extends BaseComponent {
  constructor(context, container, callbacks) {
    super(context, container);
    this.callbacks = callbacks;
  }
  render() {
    const { t: t2, app, storage } = this.context;
    const searchPlaceholder = t2("searchPlaceholder");
    const importBtn = t2("importLiterature");
    const addBtn = t2("addLiterature");
    const settingsBtn = t2("settings");
    const pubmedBtn = t2("pubmedSearch");
    const pdfIndexBtn = t2("updatePdfIndex");
    const scopeOptions = _LiteratureToolbar.SCOPES.map((s) => `<option value="${s.value}">${t2(s.labelKey)}</option>`).join("");
    this.container.innerHTML = `
            <select class="literature-scope-select" title="${t2("searchScopeHint")}">
                ${scopeOptions}
            </select>
            <input type="text" class="literature-search" placeholder="\u{1F50D}${searchPlaceholder}">
            <button class="literature-btn" id="literature-pubmed-btn" title="${pubmedBtn}">\u{1F310}</button>
            <button class="literature-btn" id="literature-import-btn" title="${importBtn}">\u{1F4E5}</button>
            <button class="literature-btn" id="literature-new-btn" title="${addBtn}">\u{1F4C4}</button>
            <button class="literature-btn" id="literature-update-pdfindex-btn" title="${pdfIndexBtn} \xB7 ${t2("updatePdfIndexHint")}" aria-label="${pdfIndexBtn}">\u{1F504}</button>
            <button class="literature-btn" id="literature-settings-btn" title="${settingsBtn}">\u2699\uFE0F</button>
        `;
    this.bindEvents(app, storage);
  }
  bindEvents(app, storage) {
    const t2 = (key) => this.context.t(key);
    const scopeSelect = this.container.querySelector(".literature-scope-select");
    scopeSelect?.addEventListener("change", (e) => {
      this.callbacks.onSearchScopeChange?.(e.target.value);
    });
    const searchInput = this.container.querySelector(".literature-search");
    searchInput?.addEventListener("input", (e) => {
      this.callbacks.onSearch?.(e.target.value);
    });
    searchInput?.addEventListener("keydown", (e) => {
      const keyboardEvent = e;
      if (keyboardEvent.key === "Enter") {
        keyboardEvent.preventDefault();
        this.callbacks.onSearchExecute?.();
      }
    });
    this.container.querySelector("#literature-import-btn")?.addEventListener("click", () => {
      new ImportModal(app, storage, () => {
        this.callbacks.onImport?.();
      }).open();
    });
    this.container.querySelector("#literature-new-btn")?.addEventListener("click", () => {
      new NewLiteratureModal(app, storage, () => {
        this.callbacks.onNew?.();
      }).open();
    });
    this.container.querySelector("#literature-settings-btn")?.addEventListener("click", () => {
      this.callbacks.onOpenSettings?.();
    });
    const pdfIndexBtn = this.container.querySelector("#literature-update-pdfindex-btn");
    pdfIndexBtn?.addEventListener("click", async () => {
      if (pdfIndexBtn.disabled) return;
      pdfIndexBtn.disabled = true;
      try {
        const { files, associated } = await storage.updatePdfIndex();
        new import_obsidian7.Notice(
          t2("pdfIndexUpdated").replace("{files}", String(files)).replace("{associated}", String(associated))
        );
      } catch (e) {
        console.error("Failed to update PDF index:", e);
        new import_obsidian7.Notice(`${t2("pdfIndexUpdateFailed")} ${e.message}`);
      } finally {
        pdfIndexBtn.disabled = false;
      }
    });
    this.container.querySelector("#literature-pubmed-btn")?.addEventListener("click", () => {
      this.callbacks.onPubMedQuery?.();
    });
  }
};
/** The selectable scopes, in toolbar order (left → right). */
_LiteratureToolbar.SCOPES = [
  { value: "all", labelKey: "searchScopeAll" },
  { value: "abstract", labelKey: "searchScopeAbstract" },
  { value: "title", labelKey: "searchScopeTitle" },
  { value: "journal", labelKey: "searchScopeJournal" },
  { value: "authors", labelKey: "searchScopeAuthors" },
  { value: "notes", labelKey: "searchScopeNotes" },
  { value: "fulltext", labelKey: "searchScopeFullText" }
];
var LiteratureToolbar = _LiteratureToolbar;

// src/view/LiteratureTable.ts
var import_obsidian8 = require("obsidian");
var _LiteratureTable = class _LiteratureTable extends BaseComponent {
  constructor(context, container, callbacks) {
    super(context, container);
    this.selectedIds = /* @__PURE__ */ new Set();
    this.lastClickedId = null;
    this.sortConfig = [{ field: "journal", asc: true }];
    this.allLiterature = [];
    this.attachmentMap = /* @__PURE__ */ new Map();
    this.displayCount = 50;
    this.loadMoreCount = 50;
    this.isLoading = false;
    this._isColumnResizing = false;
    this.filterHasAttachment = false;
    /**
     * The currently focused literature row (highlighted with .active). Kept
     * in sync by render() and setCurrentLiterature() so internal re-renders
     * (loadMore, sort, filter) keep highlighting the same row.
     */
    this.currentLiterature = null;
    /**
     * Id set of the last rendered list, used to detect "same view" re-renders
     * (identical list, deletions, or filter narrowing) so the scroll position
     * and loaded-row count survive background re-renders (group-index rebuild,
     * entry-change refresh) instead of jumping back to the top.
     */
    this.previousIds = /* @__PURE__ */ new Set();
    this.callbacks = callbacks;
  }
  /**
   * Update the current literature row (highlight). Called by the view on
   * row clicks and selection changes; also applied by render(). Updates the
   * stored value AND the DOM highlight immediately so the table never shows
   * a stale .active row between renders.
   */
  setCurrentLiterature(lit) {
    this.currentLiterature = lit;
    const rows = this.container.querySelectorAll(".literature-table-row");
    rows.forEach((row) => {
      const id = row.dataset.id || "";
      if (lit && id === lit.id) {
        row.classList.add("active");
      } else {
        row.classList.remove("active");
      }
    });
  }
  /**
   * Return the entry adjacent to the given deleted id(s) in the DISPLAYED
   * (sorted + filtered) list — the previous row if any, else the next one.
   * The view calls this BEFORE an async delete so the snapshot reflects
   * exactly what the user saw, immune to view-state rebuilds that happen
   * during the delete's awaits.
   */
  getAdjacentEntry(deletedIds) {
    const idx = this.allLiterature.findIndex((l) => deletedIds.has(l.id));
    if (idx === -1) return null;
    return this.allLiterature[idx - 1] ?? this.allLiterature[idx + 1] ?? null;
  }
  render(literature, currentLiterature, selectedIds, listFontSize, tableHeight, attachmentMap, preservedScrollTop) {
    const { t: t2 } = this.context;
    const yearHeader = t2("year");
    const authorHeader = t2("author");
    const titleHeader = t2("title");
    const journalHeader = t2("journal");
    const groupsHeader = t2("groups");
    const filesHeader = t2("attachments");
    const rankHeader = t2("rank");
    const filterLabel = t2("filterAttachments");
    this.attachmentMap = attachmentMap || /* @__PURE__ */ new Map();
    this.selectedIds = new Set(selectedIds);
    this.currentLiterature = currentLiterature;
    this.allLiterature = [...literature];
    this.applySort(this.allLiterature);
    const idSet = new Set(literature.map((l) => l.id));
    const sameView = idSet.size <= this.previousIds.size && [...idSet].every((id) => this.previousIds.has(id));
    this.previousIds = idSet;
    const filtered = this.getFilteredList();
    if (!sameView) {
      this.displayCount = Math.min(50, filtered.length);
    }
    this.container.style.fontSize = `${listFontSize}px`;
    this.container.style.height = `${tableHeight}%`;
    this.container.innerHTML = `
            <div class="literature-table-wrapper">
                <table class="literature-table">
                    <thead>
                        <tr>
                            <th class="literature-th-index">#</th>
                            <th class="literature-th-year" data-field="year">${yearHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-author" data-field="author">${authorHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-title" data-field="title">${titleHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-journal" data-field="journal">${journalHeader}<span class="sort-indicator"></span></th>
                            <th class="literature-th-files">
                                <span>${filesHeader}</span>
                                <label class="literature-filter-checkbox" title="${filterLabel}">
                                    <input type="checkbox" id="literature-filter-attach" ${this.filterHasAttachment ? "checked" : ""}/>
                                </label>
                            </th>
                            <th class="literature-th-rank" data-field="rank">${rankHeader}<span class="sort-indicator"></span></th>
                        </tr>
                    </thead>
                    <tbody id="literature-table-body"></tbody>
                </table>
            </div>
            <div class="literature-pagination" id="literature-pagination"></div>
        `;
    const tbody = this.container.querySelector("#literature-table-body");
    if (tbody && filtered.length > 0) {
      this.renderItems(filtered.slice(0, this.displayCount), tbody, currentLiterature);
    }
    this.bindSortEvents();
    this.refreshSortHeaders();
    this.bindFilterCheckbox();
    this.applyColumnWidths();
    this.attachResizeHandles();
    this.bindKeyEvents();
    if (filtered.length > this.displayCount) {
      this.bindScrollEvent();
    }
    if (sameView && preservedScrollTop !== void 0 && filtered.length > 0) {
      const newWrapper = this.container.querySelector(".literature-table-wrapper");
      if (newWrapper && newWrapper.scrollHeight > newWrapper.clientHeight) {
        newWrapper.scrollTop = Math.min(preservedScrollTop, newWrapper.scrollHeight - newWrapper.clientHeight);
      }
    }
  }
  /**
   * Incrementally update the attachments cell of one row (no re-render).
   * Called by the async PDF matching path once the association is ready.
   */
  updateAttachmentCell(id, att) {
    this.attachmentMap.set(id, att);
    const row = this.container.querySelector(`tr.literature-table-row[data-id="${CSS.escape(id)}"]`);
    if (!row) return;
    const cell = row.querySelector(".literature-td-files");
    if (!cell) return;
    cell.empty();
    _LiteratureTable.appendAttachmentIcons(cell, att, this.context.t);
  }
  /** Append note/pdf/data/ocr icons into a cell based on attachment status. */
  static appendAttachmentIcons(cell, att, t2) {
    if (att.note) {
      const icon = document.createElement("span");
      icon.className = "attachment-icon attachment-icon-note";
      icon.textContent = "\u{1F4CC}";
      icon.title = t2("hasNote");
      cell.appendChild(icon);
    }
    if (att.pdf) {
      const icon = document.createElement("span");
      icon.className = "attachment-icon attachment-icon-pdf";
      icon.textContent = "\u{1F4CE}";
      icon.title = t2("hasPdf");
      cell.appendChild(icon);
    }
    if (att.data) {
      const icon = document.createElement("span");
      icon.className = "attachment-icon attachment-icon-data";
      icon.textContent = "\u{1F4C1}";
      icon.title = t2("hasData");
      cell.appendChild(icon);
    }
    if (att.ocr) {
      const icon = document.createElement("span");
      icon.className = "attachment-icon attachment-icon-ocr";
      icon.textContent = "\u{1F4DD}";
      icon.title = t2("hasOcrText");
      cell.appendChild(icon);
    }
  }
  /**
   * Rank of an entry as a 0–5 star count. Entries without the property
   * (never ranked) count as 0, and any out-of-range value is clamped so a
   * hand-edited file can never break the rendering.
   */
  static getRank(lit) {
    const rank = lit.rank;
    if (typeof rank !== "number" || !Number.isFinite(rank)) return 0;
    return Math.max(0, Math.min(MAX_LITERATURE_RANK, Math.round(rank)));
  }
  /**
   * Build the star cell of one row.
   *
   * Stars up to the current rank are always visible; the remaining ones are
   * revealed while the row is hovered (see styles.css), so an unranked
   * entry shows nothing at rest and every row offers all five stars to
   * click on hover.
   */
  appendRankCell(cell, lit) {
    const rank = _LiteratureTable.getRank(lit);
    const rating = document.createElement("span");
    rating.className = "literature-star-rating";
    rating.dataset.id = lit.id;
    for (let value = 1; value <= MAX_LITERATURE_RANK; value++) {
      const star = document.createElement("span");
      star.className = "literature-star" + (value <= rank ? " is-on" : "");
      star.dataset.value = String(value);
      star.textContent = "\u2605";
      star.setAttribute("title", this.rankTooltip(value, rank));
      rating.appendChild(star);
    }
    rating.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const value = parseInt(e.target.dataset.value || "", 10);
      if (!Number.isFinite(value)) return;
      const current = _LiteratureTable.getRank(lit);
      this.applyRank(lit, value === current ? 0 : value);
    });
    rating.addEventListener("dblclick", (e) => e.stopPropagation());
    cell.appendChild(rating);
  }
  /** Tooltip for one star: "set to N" normally, "clear" on the current rank. */
  rankTooltip(value, rank) {
    const { t: t2 } = this.context;
    return value === rank ? t2("rankClear") : t2("rankSet").replace("{n}", String(value));
  }
  /**
   * Apply a rank picked in the UI: repaint the row immediately (no
   * re-render, no selection change) and let the view persist it.
   */
  applyRank(lit, rank) {
    lit.rank = rank;
    this.refreshRankCell(lit.id, rank);
    this.callbacks.onLiteratureAction?.("setRank", lit, rank);
  }
  /** Repaint a single rank cell in place (used after a star click). */
  refreshRankCell(id, rank) {
    const rating = this.container.querySelector(`.literature-star-rating[data-id="${CSS.escape(id)}"]`);
    if (!rating) return;
    rating.querySelectorAll(".literature-star").forEach((node) => {
      const star = node;
      const value = parseInt(star.dataset.value || "", 10);
      star.classList.toggle("is-on", value <= rank);
      star.setAttribute("title", this.rankTooltip(value, rank));
    });
  }
  renderItems(items, tbody, currentLiterature, offset = 0) {
    const { t: t2 } = this.context;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < items.length; i++) {
      const lit = items[i];
      const row = document.createElement("tr");
      row.className = "literature-table-row" + (currentLiterature?.id === lit.id ? " active" : "") + (this.selectedIds.has(lit.id) ? " selected" : "");
      row.dataset.id = lit.id;
      const idxCell = document.createElement("td");
      idxCell.className = "literature-td-index";
      idxCell.textContent = (offset + i + 1).toString();
      const yearCell = document.createElement("td");
      yearCell.className = "literature-td-year";
      yearCell.textContent = lit.year?.toString() || "";
      const authorCell = document.createElement("td");
      authorCell.className = "literature-td-author";
      authorCell.textContent = lit.authors[0] || "";
      authorCell.title = lit.authors[0] || "";
      const titleCell = document.createElement("td");
      titleCell.className = "literature-td-title";
      titleCell.textContent = lit.title || "";
      titleCell.title = lit.title || "";
      const journalCell = document.createElement("td");
      journalCell.className = "literature-td-journal";
      journalCell.textContent = lit.journal || "";
      journalCell.title = lit.journal || "";
      const filesCell = document.createElement("td");
      filesCell.className = "literature-td-files";
      const att = this.attachmentMap.get(lit.id);
      if (att) {
        _LiteratureTable.appendAttachmentIcons(filesCell, att, t2);
      }
      const rankCell = document.createElement("td");
      rankCell.className = "literature-td-rank";
      this.appendRankCell(rankCell, lit);
      row.appendChild(idxCell);
      row.appendChild(yearCell);
      row.appendChild(authorCell);
      row.appendChild(titleCell);
      row.appendChild(journalCell);
      row.appendChild(filesCell);
      row.appendChild(rankCell);
      row.addEventListener("click", (e) => {
        this.handleRowClick(e, lit);
      });
      row.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.callbacks.onLiteratureSelect?.(lit);
        this.showRowContextMenu(e.clientX, e.clientY, lit);
      });
      row.addEventListener("dblclick", (e) => {
        e.preventDefault();
        if (this.selectedIds.has(lit.id)) {
          this.selectedIds.delete(lit.id);
        } else {
          this.selectedIds.add(lit.id);
        }
        this.lastClickedId = lit.id;
        this.updateSelection();
      });
      frag.appendChild(row);
    }
    tbody.appendChild(frag);
  }
  /**
   * Asynchronous batched rendering — yields to the browser between chunks
   * so large renders (e.g. after a group search returns 200+ entries)
   * don't block the main thread.
   */
  async renderItemsAsync(items, tbody, currentLiterature, chunkSize = 50, offset = 0) {
    if (items.length <= chunkSize) {
      this.renderItems(items, tbody, currentLiterature, offset);
      return;
    }
    const { t: t2 } = this.context;
    let pos = offset;
    let chunkIdx = 0;
    while (chunkIdx < items.length) {
      const chunk = items.slice(chunkIdx, chunkIdx + chunkSize);
      const frag = document.createDocumentFragment();
      for (let i = 0; i < chunk.length; i++) {
        frag.appendChild(this._createRow(chunk[i], currentLiterature, pos + i, t2));
      }
      tbody.appendChild(frag);
      pos += chunk.length;
      chunkIdx += chunkSize;
      if (chunkIdx < items.length) {
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      }
    }
  }
  _createRow(lit, currentLiterature, index, t2) {
    const row = document.createElement("tr");
    row.className = "literature-table-row" + (currentLiterature?.id === lit.id ? " active" : "") + (this.selectedIds.has(lit.id) ? " selected" : "");
    row.dataset.id = lit.id;
    const idxCell = document.createElement("td");
    idxCell.className = "literature-td-index";
    idxCell.textContent = index.toString();
    const yearCell = document.createElement("td");
    yearCell.className = "literature-td-year";
    yearCell.textContent = lit.year?.toString() || "";
    const authorCell = document.createElement("td");
    authorCell.className = "literature-td-author";
    authorCell.textContent = lit.authors[0] || "";
    authorCell.title = lit.authors[0] || "";
    const titleCell = document.createElement("td");
    titleCell.className = "literature-td-title";
    titleCell.textContent = lit.title || "";
    titleCell.title = lit.title || "";
    const journalCell = document.createElement("td");
    journalCell.className = "literature-td-journal";
    journalCell.textContent = lit.journal || "";
    journalCell.title = lit.journal || "";
    const filesCell = document.createElement("td");
    filesCell.className = "literature-td-files";
    const att = this.attachmentMap.get(lit.id);
    if (att) {
      _LiteratureTable.appendAttachmentIcons(filesCell, att, t2);
    }
    const rankCell = document.createElement("td");
    rankCell.className = "literature-td-rank";
    this.appendRankCell(rankCell, lit);
    row.appendChild(idxCell);
    row.appendChild(yearCell);
    row.appendChild(authorCell);
    row.appendChild(titleCell);
    row.appendChild(journalCell);
    row.appendChild(filesCell);
    row.appendChild(rankCell);
    row.addEventListener("click", (e) => {
      this.handleRowClick(e, lit);
    });
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.callbacks.onLiteratureSelect?.(lit);
      this.showRowContextMenu(e.clientX, e.clientY, lit);
    });
    row.addEventListener("dblclick", (e) => {
      e.preventDefault();
      if (this.selectedIds.has(lit.id)) {
        this.selectedIds.delete(lit.id);
      } else {
        this.selectedIds.add(lit.id);
      }
      this.lastClickedId = lit.id;
      this.updateSelection();
    });
    return row;
  }
  handleRowClick(e, lit) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      if (this.selectedIds.has(lit.id)) {
        this.selectedIds.delete(lit.id);
      } else {
        this.selectedIds.add(lit.id);
      }
      this.lastClickedId = lit.id;
      this.updateSelection();
    } else if (e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      if (this.lastClickedId) {
        const rows = Array.from(this.container.querySelectorAll(".literature-table-row"));
        const lastIndex = rows.findIndex((r) => r.dataset.id === this.lastClickedId);
        const currentIndex = rows.findIndex((r) => r.dataset.id === lit.id);
        if (lastIndex !== -1 && currentIndex !== -1) {
          const start = Math.min(lastIndex, currentIndex);
          const end = Math.max(lastIndex, currentIndex);
          for (let i = start; i <= end; i++) {
            const id = rows[i].dataset.id;
            if (id) this.selectedIds.add(id);
          }
        }
      } else {
        this.selectedIds.add(lit.id);
      }
      this.lastClickedId = lit.id;
      this.updateSelection();
    } else {
      this.lastClickedId = lit.id;
      this.callbacks.onLiteratureSelect?.(lit);
    }
  }
  updateSelection(selectedIds) {
    if (selectedIds) {
      this.selectedIds = new Set(selectedIds);
    }
    const rows = this.container.querySelectorAll(".literature-table-row");
    rows.forEach((row) => {
      const id = row.dataset.id || "";
      if (this.selectedIds.has(id)) {
        row.classList.add("selected");
      } else {
        row.classList.remove("selected");
      }
    });
    this.callbacks.onSelectionChange?.(new Set(this.selectedIds));
  }
  refreshSortHeaders() {
    const headers = this.container.querySelectorAll("th[data-field]");
    headers.forEach((th) => {
      const field = th.dataset.field || "";
      const indicator = th.querySelector(".sort-indicator");
      if (!indicator) return;
      const sc = this.sortConfig.find((s) => s.field === field);
      if (sc) {
        const order = this.sortConfig.indexOf(sc) + 1;
        indicator.textContent = sc.asc ? ` \u25B2${order}` : ` \u25BC${order}`;
      } else {
        indicator.textContent = "";
      }
    });
  }
  bindSortEvents() {
    const thead = this.container.querySelector("thead");
    if (!thead) return;
    thead.addEventListener("click", (e) => {
      if (this._isColumnResizing) return;
      const th = e.target.closest("th[data-field]");
      if (!th) return;
      const field = th.dataset.field || "";
      this.handleSort(field, e.shiftKey);
    });
  }
  handleSort(field, shiftKey) {
    field = this.getSortField(field);
    const idx = this.sortConfig.findIndex((s) => s.field === field);
    if (shiftKey) {
      if (idx !== -1) {
        this.sortConfig[idx].asc = !this.sortConfig[idx].asc;
      } else {
        this.sortConfig.push({ field, asc: true });
      }
    } else {
      if (idx === 0) {
        if (this.sortConfig[0].asc) {
          this.sortConfig[0].asc = false;
        } else {
          this.sortConfig.shift();
        }
      } else if (idx > 0) {
        this.sortConfig.splice(idx, 1);
      } else {
        this.sortConfig = [{ field, asc: true }];
      }
    }
    this.refreshSortHeaders();
    if (this.allLiterature.length > 0) {
      this.applySort(this.allLiterature);
      const filtered = this.getFilteredList();
      this.displayCount = Math.min(50, filtered.length);
      const tbody = this.container.querySelector("#literature-table-body");
      if (tbody) {
        tbody.innerHTML = "";
        if (filtered.length > 0) {
          this.renderItems(filtered.slice(0, this.displayCount), tbody, this.currentLiterature);
        }
      }
    }
  }
  /**
   * Returns the sorted literature list, filtered by attachment checkbox if active.
   * Entries whose attachment status is not yet known (matchAttachments still
   * running) are included rather than excluded — they'll be narrowed down
   * once refreshAttachmentFilter() is called after matching completes.
   */
  getFilteredList() {
    if (!this.filterHasAttachment) return this.allLiterature;
    return this.allLiterature.filter((lit) => {
      const att = this.attachmentMap.get(lit.id);
      if (!att) return true;
      return att.note || att.pdf || att.data || att.ocr;
    });
  }
  /** Bind the attachment-filter checkbox change event. */
  bindFilterCheckbox() {
    const cb = this.container.querySelector("#literature-filter-attach");
    if (!cb) return;
    cb.addEventListener("change", () => {
      this.filterHasAttachment = cb.checked;
      this.rerenderFiltered();
    });
  }
  /** Re-render the table body with the current filter applied. */
  rerenderFiltered() {
    const filtered = this.getFilteredList();
    this.displayCount = Math.min(50, filtered.length);
    const tbody = this.container.querySelector("#literature-table-body");
    if (tbody) {
      tbody.innerHTML = "";
      if (filtered.length > 0) {
        this.renderItems(filtered.slice(0, this.displayCount), tbody, this.currentLiterature);
      }
    }
    if (filtered.length > this.displayCount) {
      this.bindScrollEvent();
    }
  }
  /**
   * Called by LiteratureView after background attachment matching completes.
   * If the attachment filter is active, re-applies the filter so entries
   * whose status just became known are correctly shown/hidden.
   */
  refreshAttachmentFilter() {
    if (this.filterHasAttachment) {
      this.rerenderFiltered();
    }
  }
  getSortField(field) {
    const valid = ["year", "author", "title", "journal", "groups", "rank"];
    return valid.includes(field) ? field : "year";
  }
  applySort(literature) {
    if (this.sortConfig.length === 0) return;
    _LiteratureTable.applySortTo(literature, this.sortConfig, this.context.storage);
  }
  /** Public: sort any literature array with a given multi-column sort config. */
  static applySortTo(literature, sortConfig, storage) {
    if (sortConfig.length === 0) return;
    const validFields = ["year", "author", "title", "journal", "groups", "rank"];
    literature.sort((a, b) => {
      for (const s of sortConfig) {
        const field = validFields.includes(s.field) ? s.field : "year";
        const dir = s.asc ? 1 : -1;
        const valA = _LiteratureTable._entryValue(a, field, storage);
        const valB = _LiteratureTable._entryValue(b, field, storage);
        if (valA < valB) return -1 * dir;
        if (valA > valB) return 1 * dir;
      }
      return 0;
    });
  }
  static _entryValue(entry, field, storage) {
    switch (field) {
      case "year":
        return entry.year ?? -Infinity;
      case "author":
        return (entry.authors[0] || "").toLowerCase();
      case "title":
        return entry.title.toLowerCase();
      case "journal":
        return entry.journal.toLowerCase();
      case "rank":
        return entry.rank ?? 0;
      case "groups": {
        const groups = storage?.getMatchedGroupsSync?.(entry) || matchGroups(entry, storage?.getGroups?.() || []);
        return groups.map((g) => g.name).join(", ");
      }
      default:
        return 0;
    }
  }
  /** Expose current sort config so the view can re-apply it on refresh. */
  getSortConfig() {
    return this.sortConfig;
  }
  getColumnKey(th) {
    const field = th.dataset.field;
    if (field) return field;
    for (const [cls, key] of Object.entries(_LiteratureTable.COLUMN_KEYS)) {
      if (th.classList.contains(cls)) return key;
    }
    return "";
  }
  applyColumnWidths() {
    const widths = this.context.settings.columnWidths || {};
    const headers = this.container.querySelectorAll("th");
    headers.forEach((th) => {
      const key = this.getColumnKey(th);
      if (key && widths[key]) {
        th.style.width = `${widths[key]}px`;
      }
    });
  }
  attachResizeHandles() {
    const headers = this.container.querySelectorAll("th");
    headers.forEach((th) => {
      if (th.querySelector(".literature-resize-handle")) return;
      const handle = document.createElement("div");
      handle.className = "literature-resize-handle";
      th.appendChild(handle);
      handle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._isColumnResizing = true;
        this.startColumnResize(e, th);
      });
      handle.addEventListener("click", (e) => {
        e.stopPropagation();
      });
    });
  }
  startColumnResize(e, th) {
    const startX = e.clientX;
    const startWidth = th.offsetWidth;
    document.body.classList.add("literature-resizing");
    const onMouseMove = (ev) => {
      const delta = ev.clientX - startX;
      const newWidth = Math.max(_LiteratureTable.MIN_COL_WIDTH, startWidth + delta);
      th.style.width = `${newWidth}px`;
    };
    const onMouseUp = () => {
      document.body.classList.remove("literature-resizing");
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      this.persistColumnWidths();
      setTimeout(() => {
        this._isColumnResizing = false;
      }, 0);
    };
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  }
  persistColumnWidths() {
    const widths = {};
    const headers = this.container.querySelectorAll("th");
    headers.forEach((th) => {
      const key = this.getColumnKey(th);
      if (key) {
        widths[key] = th.offsetWidth;
      }
    });
    this.context.settings.columnWidths = widths;
    this.callbacks.onColumnWidthsChange?.(widths);
    layoutSettings.set("columnWidths", widths).catch(console.error);
  }
  bindScrollEvent() {
    const tableWrapper = this.container.querySelector(".literature-table-wrapper");
    if (!tableWrapper) return;
    tableWrapper.addEventListener("scroll", () => {
      if (this.isLoading) return;
      const { scrollTop, scrollHeight, clientHeight } = tableWrapper;
      if (scrollTop + clientHeight >= scrollHeight - 50) {
        this.loadMore();
      }
    });
  }
  /**
   * Make the panel focusable and bind its keyboard shortcuts: row
   * navigation, Del (delete) and Esc (drop the selection).
   *
   * Bound on every render, not only when the list paginates — panel keys
   * must not depend on there being more than `displayCount` rows. Only the
   * scroll listener stays conditional (bindScrollEvent).
   */
  bindKeyEvents() {
    const tableWrapper = this.container.querySelector(".literature-table-wrapper");
    if (!tableWrapper) return;
    tableWrapper.tabIndex = 0;
    tableWrapper.addEventListener("keydown", (e) => {
      const rows = this.container.querySelectorAll(".literature-table-row");
      if (rows.length === 0) return;
      if (e.key === "Delete") {
        const target = e.target;
        if (target && (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName))) {
          return;
        }
        e.preventDefault();
        this.deleteByKeyboard();
        return;
      }
      if (e.key === "Escape") {
        if (this.selectedIds.size > 0) {
          e.preventDefault();
          this.clearSelection();
        }
        return;
      }
      const activeIndex = Array.from(rows).findIndex((row) => row.classList.contains("active"));
      let newIndex = activeIndex;
      switch (e.key) {
        case "ArrowDown":
          newIndex = Math.min(rows.length - 1, activeIndex === -1 ? 0 : activeIndex + 1);
          break;
        case "ArrowUp":
          newIndex = Math.max(0, activeIndex === -1 ? 0 : activeIndex - 1);
          break;
        case "PageDown":
          newIndex = Math.min(rows.length - 1, activeIndex === -1 ? 0 : activeIndex + 10);
          break;
        case "PageUp":
          newIndex = Math.max(0, activeIndex === -1 ? 0 : activeIndex - 10);
          break;
        case "Home":
          newIndex = 0;
          break;
        case "End":
          newIndex = rows.length - 1;
          break;
        default:
          return;
      }
      if (newIndex !== activeIndex) {
        rows[newIndex].click();
        rows[newIndex].scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }
  /**
   * Del key: hand the gesture to the view, which owns the authoritative
   * selection and current-row state and decides between "delete the
   * selection" and "delete the current row". The entry passed here only
   * satisfies the callback signature.
   */
  deleteByKeyboard() {
    const target = this.currentLiterature ?? this.allLiterature.find((l) => this.selectedIds.has(l.id)) ?? null;
    if (target) {
      this.callbacks.onLiteratureAction?.("deleteSelection", target);
    }
  }
  /** Drop the multi-selection (Esc); the view is notified via onSelectionChange. */
  clearSelection() {
    this.selectedIds.clear();
    this.updateSelection();
  }
  /**
   * Refocus the panel. render() replaces the wrapper element, which drops
   * the focus the keyboard shortcuts depend on, so the view calls this after
   * a keyboard-driven re-render to keep chained key presses working.
   */
  focusPanel() {
    const tableWrapper = this.container.querySelector(".literature-table-wrapper");
    tableWrapper?.focus({ preventScroll: true });
  }
  async loadMore() {
    const filtered = this.getFilteredList();
    if (this.isLoading || this.displayCount >= filtered.length) return;
    this.isLoading = true;
    const newCount = Math.min(this.displayCount + this.loadMoreCount, filtered.length);
    const newItems = filtered.slice(this.displayCount, newCount);
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    const tbody = this.container.querySelector("#literature-table-body");
    if (tbody) {
      this.renderItems(newItems, tbody, this.currentLiterature, this.displayCount);
    }
    this.displayCount = newCount;
    this.isLoading = false;
  }
  showRowContextMenu(x, y, lit) {
    const { t: t2, storage } = this.context;
    const menu = new import_obsidian8.Menu();
    menu.addItem((item) => {
      item.setTitle(t2("batchOperations").replace("{n}", String(this.selectedIds.size))).setDisabled(true);
    });
    if (this.selectedIds.size < 1) {
      menu.addItem((item) => {
        item.setTitle(t2("edit")).setIcon("pencil").onClick(() => {
          this.callbacks.onLiteratureAction?.("edit", lit);
        });
      });
      menu.addItem((item) => {
        item.setTitle(t2("selectItem")).setIcon("check").onClick(() => {
          this.selectedIds.add(lit.id);
          this.updateSelection();
        });
      });
    }
    if (this.selectedIds.size > 0) {
      if (this.selectedIds.has(lit.id)) {
        menu.addItem((item) => {
          item.setTitle(t2("deselectItem")).setIcon("x").onClick(() => {
            this.selectedIds.delete(lit.id);
            this.updateSelection();
          });
        });
        menu.addItem((item) => {
          item.setTitle(t2("deselectAllItem")).setIcon("x-square").onClick(() => {
            this.clearSelection();
          });
        });
      } else {
        menu.addItem((item) => {
          item.setTitle(t2("selectItem")).setIcon("check").onClick(() => {
            this.selectedIds.add(lit.id);
            this.updateSelection();
          });
        });
      }
    }
    menu.addItem((item) => {
      item.setTitle(t2("selectAllItem")).setIcon("check-square").onClick(() => {
        this.callbacks.onLiteratureAction?.("selectAll", lit);
      });
    });
    if (this.selectedIds.size > 0) {
      menu.addItem((item) => {
        item.setTitle(t2("generateGraph")).setIcon("layout-dashboard").onClick(() => {
          this.callbacks.onLiteratureAction?.("batchGenerateGraph", lit);
        });
      });
      menu.addItem((item) => {
        item.setTitle(t2("exportAttachments")).setIcon("download").onClick(() => {
          this.callbacks.onLiteratureAction?.("batchExportPdfs", lit);
        });
      });
      menu.addItem((item) => {
        item.setTitle(t2("exportToVault")).setIcon("folder-symlink").onClick(() => {
          this.callbacks.onLiteratureAction?.("exportToVault", lit);
        });
      });
    }
    menu.addSeparator();
    menu.addItem((item) => {
      item.setTitle(t2("deleteThisTitle")).setIcon("trash-2").setWarning(true).onClick(() => {
        this.callbacks.onLiteratureAction?.("deleteThis", lit);
      });
    });
    if (this.selectedIds.size > 0) {
      menu.addItem((item) => {
        item.setTitle(t2("batchDeleteTitle")).setIcon("trash-2").setWarning(true).onClick(() => {
          this.callbacks.onLiteratureAction?.("batchDelete", lit);
        });
      });
    }
    menu.showAtPosition({ x, y });
  }
};
// ── Column width resize ───────────────────────────────────
_LiteratureTable.COLUMN_KEYS = {
  "literature-th-index": "index",
  "literature-th-year": "year",
  "literature-th-author": "author",
  "literature-th-title": "title",
  "literature-th-journal": "journal",
  "literature-th-files": "files",
  "literature-th-rank": "rank"
};
_LiteratureTable.MIN_COL_WIDTH = 40;
var LiteratureTable = _LiteratureTable;

// src/view/literatureSelection.ts
var LiteratureSelectionStore = class {
  constructor() {
    this.group = null;
    this.keyword = null;
    this.entries = null;
    this.subscribers = [];
  }
  subscribe(fn) {
    this.subscribers.push(fn);
    return () => {
      const i = this.subscribers.indexOf(fn);
      if (i >= 0) this.subscribers.splice(i, 1);
    };
  }
  getSnapshot() {
    return { group: this.group, keyword: this.keyword, entries: this.entries };
  }
  /** Selecting a group always drops the keyword filter (existing convention). */
  setGroup(group) {
    if (group === this.group && this.keyword === null) return;
    const groupChanged = group !== this.group;
    const keywordChanged = this.keyword !== null;
    this.group = group;
    this.keyword = null;
    this.emit({ groupChanged, keywordChanged });
  }
  setKeyword(keyword) {
    if (keyword === this.keyword) return;
    this.keyword = keyword;
    this.emit({ keywordChanged: true });
  }
  /** Reference comparison — callers publish the array they just built. */
  setEntries(entries) {
    if (entries === this.entries) return;
    this.entries = entries;
    this.emit({ entriesChanged: true });
  }
  /** Group create / rename / delete: both the tree and the lists must refresh. */
  notifyGroupsChanged() {
    this.emit({ groupsChanged: true });
  }
  /**
   * Synchronous fan-out over a copy of the subscriber list, so a subscriber
   * may (un)subscribe or call `set*` while being notified: the nested emit
   * runs to completion first and every subscriber still sees a consistent
   * snapshot.
   */
  emit(change) {
    const full = {
      groupChanged: false,
      keywordChanged: false,
      entriesChanged: false,
      groupsChanged: false,
      ...change
    };
    const snapshot = this.getSnapshot();
    for (const fn of [...this.subscribers]) fn(snapshot, full);
  }
};
var literatureSelection = new LiteratureSelectionStore();

// src/view/LiteratureMisc.ts
var import_obsidian10 = require("obsidian");

// src/utils/ocr.ts
var import_obsidian9 = require("obsidian");
var path = __toESM(require("path"));
var fs = __toESM(require("fs"));
var os = __toESM(require("os"));
var import_child_process2 = require("child_process");
function isBlankImage(imagePath, thresholdKb = 40) {
  try {
    const stat = fs.statSync(imagePath);
    return stat.size < thresholdKb * 1024;
  } catch {
    return false;
  }
}
async function ocrExtractText(app, endpoint, model, pdfVaultPath, pageRange) {
  try {
    const stat = await app.vault.adapter.stat(pdfVaultPath);
    if (!stat) {
      new import_obsidian9.Notice("PDF file not found");
      return null;
    }
    const MAX_SIZE = 200 * 1024 * 1024;
    if (stat.size > MAX_SIZE) {
      new import_obsidian9.Notice(`PDF too large (${(stat.size / 1024 / 1024).toFixed(1)} MB). Max: 200 MB.`);
      return null;
    }
    const basePath = app.vault.adapter.getBasePath?.() || "";
    if (!basePath) {
      new import_obsidian9.Notice("Cannot resolve vault base path");
      return null;
    }
    const fullPdfPath = path.join(basePath, pdfVaultPath);
    try {
      (0, import_child_process2.execSync)("which pdftoppm", { stdio: "pipe" });
    } catch {
      new import_obsidian9.Notice("pdftoppm not found. Please install poppler-utils:\nsudo apt install poppler-utils   (Linux)\nbrew install poppler               (macOS)");
      return null;
    }
    const skipBlank = /deepseek/i.test(model);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ocr-"));
    try {
      const outputPrefix = path.join(tmpDir, "p");
      let pdftoppmCmd = `pdftoppm -jpeg -r 200`;
      if (pageRange) {
        pdftoppmCmd += ` -f ${pageRange.first} -l ${pageRange.last}`;
      }
      pdftoppmCmd += ` ${JSON.stringify(fullPdfPath)} ${JSON.stringify(outputPrefix)}`;
      (0, import_child_process2.execSync)(pdftoppmCmd, {
        timeout: 3e5,
        stdio: "pipe",
        maxBuffer: 50 * 1024 * 1024
      });
      const imageFiles = fs.readdirSync(tmpDir).filter((f) => /^p-\d+\.jpe?g$/i.test(f)).sort((a, b) => {
        const na = parseInt(a.match(/p-(\d+)/i)?.[1] || "0", 10);
        const nb = parseInt(b.match(/p-(\d+)/i)?.[1] || "0", 10);
        return na - nb;
      });
      if (imageFiles.length === 0) {
        new import_obsidian9.Notice("Failed to convert PDF to images \u2014 no pages produced");
        return null;
      }
      const textParts = [];
      updateOllamaProgress({ running: true, current: 0, total: imageFiles.length, label: "OCR" });
      let ipage = 1;
      const npage = imageFiles.length;
      for (const imgFile of imageFiles) {
        const imgPath = path.join(tmpDir, imgFile);
        textParts.push("<!-- page " + ipage++ + " of " + npage + " -->");
        if (skipBlank && isBlankImage(imgPath)) {
          updateOllamaProgress({ current: ipage });
          continue;
        }
        const imgBuffer = fs.readFileSync(imgPath);
        const base64 = imgBuffer.toString("base64");
        const result = await ollamaGenerateWithImages(
          endpoint,
          model,
          "Text Recognition.",
          [base64]
        );
        const trimmed = result.trim();
        if (trimmed) {
          textParts.push(trimmed);
        }
        updateOllamaProgress({ current: ipage });
      }
      resetOllamaProgress();
      return textParts.join("\n\n");
    } finally {
      try {
        const tmpFiles = fs.readdirSync(tmpDir);
        for (const f of tmpFiles) {
          fs.unlinkSync(path.join(tmpDir, f));
        }
        fs.rmdirSync(tmpDir);
      } catch (cleanupErr) {
        console.error("[OCR] Failed to clean up temp files:", cleanupErr);
      }
    }
  } catch (e) {
    console.error("[OCR] Failed to extract text:", e);
    resetOllamaProgress();
    new import_obsidian9.Notice("Text extraction failed: " + e.message);
    return null;
  }
}

// src/view/LiteratureMisc.ts
var LiteratureMisc = class extends BaseComponent {
  constructor(context, container, callbacks) {
    super(context, container);
    this.clickHandler = null;
    this.contextmenuHandler = null;
    this._renderId = 0;
    this.callbacks = callbacks;
  }
  async render(literature, showRightPanel) {
    const { t: t2, storage, app } = this.context;
    if (!showRightPanel || !literature) {
      this.container.innerHTML = "";
      return;
    }
    const renderId = ++this._renderId;
    const pdfFiles = await storage.getPdfFiles(literature.id, literature);
    const filesLabel = t2("detailFiles");
    let pdfHtml = "";
    if (pdfFiles.length > 0) {
      pdfHtml = `
                <div class="literature-section">
                    <div class="literature-section-title">${filesLabel}</div>
                    <ul class="literature-pdf-list">
                        ${pdfFiles.map((pdf) => `
                            <li class="literature-pdf-item" data-path="${pdf.path}">${pdf.name}</li>
                        `).join("")}
                    </ul>
                </div>
            `;
    }
    const pdfDropZoneHtml = `
            <div class="literature-section">
                <div class="literature-section-title">${t2("addPdf")}</div>
                <div class="literature-pdf-drop-zone" id="literature-pdf-drop-zone">
                    <div class="literature-pdf-drop-zone-icon">\u{1F4C4}</div>
                    <div class="literature-pdf-drop-zone-text">${t2("dropPdf")}</div>
                    <div class="literature-pdf-drop-zone-hint">${t2("pdfFormat")}</div>
                </div>
            </div>
        `;
    if (renderId !== this._renderId) return;
    this.container.innerHTML = `
            <div class="literature-detail-actions">
                <div class="literature-actions">
                    <button class="literature-btn" id="literature-data-btn">\u{1F4C1} ${t2("dataFolder")}</button>
                    <button class="literature-btn" id="literature-open-note-btn">\u{1F4CC} ${t2("literatureNotes")}</button>
                </div>
                <div class="literature-data-content">
                    ${pdfHtml}
                    ${pdfDropZoneHtml}
                </div>
            </div>
        `;
    if (renderId !== this._renderId) return;
    this.bindEvents(literature);
  }
  bindEvents(literature) {
    const { t: t2, app } = this.context;
    if (this.clickHandler) {
      this.container.removeEventListener("click", this.clickHandler);
    }
    if (this.contextmenuHandler) {
      this.container.removeEventListener("contextmenu", this.contextmenuHandler);
    }
    this.clickHandler = (e) => {
      const target = e.target;
      if (target.closest("#literature-open-note-btn")) {
        this.callbacks.onLiteratureAction?.("openNoteMenu", literature, menuAnchor(e, this.container));
        return;
      }
      if (target.closest("#literature-data-btn")) {
        this.callbacks.onLiteratureAction?.("openDataFolder", literature);
        return;
      }
      const pdfItem = target.closest(".literature-pdf-item[data-path]");
      if (pdfItem) {
        const path2 = pdfItem.dataset.path;
        const basePath = app.vault.adapter.getBasePath?.() || "";
        const fullPath = require("path").join(basePath, path2);
        require("electron").shell.openPath(fullPath).catch(() => {
          new import_obsidian10.Notice(t2("openPdfFailed"));
        });
      }
    };
    this.container.addEventListener("click", this.clickHandler);
    this.contextmenuHandler = (e) => {
      const target = e.target;
      const pdfItem = target.closest(".literature-pdf-item[data-path]");
      if (!pdfItem) return;
      e.preventDefault();
      const path2 = pdfItem.dataset.path;
      (async () => {
        await this.showPdfContextMenu(e.clientX, e.clientY, path2, literature);
      })();
    };
    this.container.addEventListener("contextmenu", this.contextmenuHandler);
    const pdfDropZone = this.container.querySelector("#literature-pdf-drop-zone");
    if (pdfDropZone) {
      pdfDropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        pdfDropZone.classList.add("dragover");
      });
      pdfDropZone.addEventListener("dragleave", (e) => {
        e.preventDefault();
        pdfDropZone.classList.remove("dragover");
      });
      pdfDropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        pdfDropZone.classList.remove("dragover");
        const files = e.dataTransfer?.files;
        if (files && files.length > 0) {
          this.showPdfAddModeDialog(Array.from(files), literature);
        }
      });
      pdfDropZone.addEventListener("click", () => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".pdf";
        input.multiple = true;
        input.addEventListener("change", (event) => {
          const target = event.target;
          if (target.files && target.files.length > 0) {
            this.showPdfAddModeDialog(Array.from(target.files), literature);
          }
        });
        input.click();
      });
    }
  }
  showPdfAddModeDialog(files, literature) {
    const { t: t2, app } = this.context;
    new PdfAddModeModal(
      app,
      t2("pdfAddModePrompt"),
      (mode) => {
        this.handlePdfDrop(files, literature, mode);
      }
    ).open();
  }
  async handlePdfDrop(files, literature, mode) {
    const { t: t2, app, storage } = this.context;
    const addedNames = [];
    try {
      const papersPath = storage.getPapersPath();
      const fs2 = require("fs");
      const path2 = require("path");
      const { webUtils, shell } = require("electron");
      if (!await app.vault.adapter.exists(papersPath)) {
        await app.vault.createFolder(papersPath);
      }
      const pdfFiles = await storage.getPdfFiles(literature.id, literature);
      let nextIndex = 1;
      if (pdfFiles.length > 0) {
        const indices = pdfFiles.map((pdf) => {
          const match = pdf.name.match(/-s(\d+)\.pdf$/);
          return match ? parseInt(match[1]) : 0;
        });
        nextIndex = Math.max(...indices) + 1;
      }
      let addedCount = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.name.toLowerCase().endsWith(".pdf")) continue;
        const newFileName = `${literature.id}-s${nextIndex}.pdf`;
        const newFilePath = path2.join(papersPath, newFileName);
        const basePath = app.vault.adapter.getBasePath?.() || "";
        const fullNewPath = path2.join(basePath, newFilePath);
        const sourcePath = webUtils.getPathForFile(file) || file.path || "";
        try {
          if (sourcePath) {
            await fs2.promises.copyFile(sourcePath, fullNewPath);
          } else {
            await this.copyViaFileReader(file, fullNewPath);
          }
          if (mode === "move" && sourcePath) {
            try {
              await shell.trashItem(sourcePath);
            } catch (trashErr) {
              console.error("Failed to move source file to trash:", trashErr);
              new import_obsidian10.Notice(t2("moveFailedKeepSource"));
            }
          }
        } catch (copyErr) {
          console.error("Failed to copy PDF:", copyErr);
          await this.copyViaFileReader(file, fullNewPath);
          if (mode === "move" && sourcePath) {
            try {
              await shell.trashItem(sourcePath);
            } catch (trashErr) {
              console.error("Failed to move source file to trash after fallback copy:", trashErr);
              new import_obsidian10.Notice(t2("moveFailedKeepSource"));
            }
          }
        }
        nextIndex++;
        addedCount++;
        addedNames.push(newFileName);
      }
      await storage.registerAddedPdfFiles(addedNames);
      new import_obsidian10.Notice(t2("pdfAdded").replace("{n}", String(addedCount)));
      this.callbacks.onLiteratureAction?.("refreshDetail", literature);
    } catch (e) {
      if (addedNames.length > 0) {
        try {
          await storage.registerAddedPdfFiles(addedNames);
          this.callbacks.onLiteratureAction?.("refreshDetail", literature);
        } catch (regErr) {
          console.error("Failed to register added PDFs:", regErr);
        }
      }
      console.error("Failed to add PDF:", e);
      new import_obsidian10.Notice(t2("addPdfFailed") + ": " + e.message);
    }
  }
  async copyViaFileReader(file, fullNewPath) {
    const fs2 = require("fs");
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const arrayBuffer = e.target?.result;
        const buffer = Buffer.from(arrayBuffer);
        fs2.writeFile(fullNewPath, buffer, (err) => {
          if (err) reject(err);
          else resolve();
        });
      };
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsArrayBuffer(file);
    });
  }
  /**
   * Show right-click context menu for a PDF file item
   */
  async showPdfContextMenu(x, y, path2, literature) {
    const { t: t2, app, storage } = this.context;
    const ocrPath = storage.paths.ocrTextFile(literature.id);
    const hasOcrText = await app.vault.adapter.exists(ocrPath);
    const menu = new import_obsidian10.Menu();
    if (hasOcrText) {
      menu.addItem((item) => {
        item.setTitle(t2("openOcrText")).setIcon("book").onClick(() => this.handleOpenOcrText(literature));
      });
      menu.addSeparator();
    }
    menu.addItem((item) => {
      item.setTitle(t2("extractPages")).setIcon("file-text").onClick(() => this.showPageRangeDialog(path2, literature));
    });
    if (hasOcrText) {
      menu.addSeparator();
      menu.addItem((item) => {
        item.setTitle(t2("aiAnalyzeIntroduction")).setIcon("book-open").onClick(() => this.handleAiAnalyzeSection(path2, literature, "introduction"));
      });
      menu.addItem((item) => {
        item.setTitle(t2("aiAnalyzeResults")).setIcon("bar-chart").onClick(() => this.handleAiAnalyzeSection(path2, literature, "results"));
      });
      menu.addItem((item) => {
        item.setTitle(t2("aiAnalyzeDiscussion")).setIcon("message-square").onClick(() => this.handleAiAnalyzeSection(path2, literature, "discussion"));
      });
    }
    menu.addSeparator();
    menu.addItem((item) => {
      item.setTitle(t2("rename")).setIcon("pencil").onClick(() => this.handlePdfRename(path2, literature));
    });
    menu.addItem((item) => {
      item.setTitle(t2("delete")).setIcon("trash-2").setWarning(true).onClick(() => this.handlePdfDelete(path2, literature));
    });
    menu.showAtPosition({ x, y });
  }
  /**
   * Handle PDF rename: show rename modal and rename in vault
   */
  handlePdfRename(path2, literature) {
    const { t: t2, app } = this.context;
    const fileName = path2.split("/").pop() || "";
    new RenameModal(
      app,
      fileName,
      t2("pdfRenamePrompt"),
      async (newName) => {
        if (newName === fileName) return;
        try {
          const dir = path2.substring(0, path2.lastIndexOf("/") + 1);
          const newPath = dir + newName;
          const file = app.vault.getAbstractFileByPath(path2);
          if (file) {
            await app.vault.rename(file, newPath);
            new import_obsidian10.Notice(t2("pdfRenamed"));
            this.callbacks.onLiteratureAction?.("refreshDetail", literature);
          }
        } catch (e) {
          console.error("Failed to rename PDF:", e);
          new import_obsidian10.Notice(t2("pdfRenameFailed"));
        }
      }
    ).open();
  }
  /**
   * Handle PDF delete: confirm and remove from vault,
   * also delete the corresponding OCR text file if it exists.
   */
  async handlePdfDelete(path2, literature) {
    const { t: t2, app, storage } = this.context;
    const confirmDelete = await new Promise((resolve) => {
      new ConfirmModal(
        app,
        t2("pdfDeleteConfirm"),
        () => resolve(true),
        () => resolve(false)
      ).open();
    });
    if (!confirmDelete) return;
    try {
      const file = app.vault.getAbstractFileByPath(path2);
      if (file) {
        const pdfFileName = path2.split("/").pop() || "";
        await app.vault.delete(file);
        await storage.deleteOcrTextFile(literature.id, pdfFileName);
        new import_obsidian10.Notice(t2("pdfDeleted"));
        this.callbacks.onLiteratureAction?.("refreshDetail", literature);
      }
    } catch (e) {
      console.error("Failed to delete PDF:", e);
      new import_obsidian10.Notice(t2("pdfDeleteFailed"));
    }
  }
  /**
   * Handle PDF OCR text extraction: calls Ollama OCR, saves to notes/{id}@ocr.md.
   *
   * When an OCR file already exists the user picks how the new extraction is
   * merged into it (append / overwrite / cancel) — see {@link OcrModeModal}.
   * The choice is asked *before* the (long) extraction starts, so cancelling
   * costs nothing and never touches the existing file.
   *
   * @param pageRange Optional page range to extract only specific pages.
   */
  async handleExtractText(path2, literature, pageRange) {
    const { t: t2, app, storage, settings } = this.context;
    if (getOllamaRunning()) {
      new import_obsidian10.Notice(t2("ollamaTaskRunning"));
      return;
    }
    const endpoint = settings.ollamaEndpoint?.trim();
    const model = settings.ocrModel?.trim();
    if (!endpoint) {
      new import_obsidian10.Notice(t2("aiAnalysisNoEndpoint"));
      return;
    }
    if (!model) {
      new import_obsidian10.Notice(t2("aiAnalysisNoModel"));
      return;
    }
    const ocrPath = storage.paths.ocrTextFile(literature.id);
    if (await app.vault.adapter.exists(ocrPath)) {
      new OcrModeModal(
        app,
        t2("ocrModePrompt"),
        pageRange ? t2("ocrModeHintRange").replace("{first}", String(pageRange.first)).replace("{last}", String(pageRange.last)) : t2("ocrModeHintAll"),
        (mode) => this.runOcrExtraction(path2, literature, pageRange, mode),
        () => {
        }
      ).open();
      return;
    }
    await this.runOcrExtraction(path2, literature, pageRange, "overwrite");
  }
  /**
   * Run the OCR extraction and write the result to notes/{id}@ocr.md.
   * A failed extraction returns null and nothing is written — in append mode
   * too, so the existing text is never truncated to an empty file.
   */
  async runOcrExtraction(path2, literature, pageRange, mode) {
    const { t: t2, app, storage, settings } = this.context;
    const endpoint = settings.ollamaEndpoint?.trim();
    const model = settings.ocrModel?.trim();
    if (!endpoint || !model) return;
    if (pageRange) {
      new import_obsidian10.Notice(t2("extractingPageRange").replace("{first}", String(pageRange.first)).replace("{last}", String(pageRange.last)));
    } else {
      new import_obsidian10.Notice(t2("extractingText"));
    }
    let text = await ocrExtractText(app, endpoint, model, path2, pageRange);
    if (text === null) {
      new import_obsidian10.Notice(t2("extractTextError"));
      return;
    } else {
      text = convertLatexForObsidian(text);
    }
    const pdfFileName = path2.split("/").pop() || "";
    const separator = pageRange ? `<!-- OCR pages ${pageRange.first}-${pageRange.last} -->` : "<!-- OCR all pages -->";
    await storage.saveOcrTextFile(literature.id, pdfFileName, text, {
      mode,
      separator: mode === "append" ? separator : void 0
    });
    new import_obsidian10.Notice(t2("textExtracted"));
    this.callbacks.onLiteratureAction?.("refreshDetail", literature);
  }
  /**
   * Open the OCR text file for a literature entry in a new tab.
   */
  async handleOpenOcrText(literature) {
    const { app, storage, t: t2 } = this.context;
    try {
      const ocrPath = storage.paths.ocrTextFile(literature.id);
      const file = app.vault.getAbstractFileByPath(ocrPath);
      if (file) {
        const leaf = app.workspace.getLeaf("tab");
        await leaf.openFile(file);
      } else {
        new import_obsidian10.Notice(t2("openOcrTextFailed"));
      }
    } catch (e) {
      console.error("Failed to open OCR text:", e);
      new import_obsidian10.Notice(t2("openOcrTextFailed"));
    }
  }
  /**
   * Show a dialog to let the user specify a page range for OCR extraction.
   * null result means "extract all pages".
   */
  showPageRangeDialog(path2, literature) {
    const { t: t2, app } = this.context;
    new PageRangeModal(
      app,
      t2("pageRangePrompt"),
      (pageRange) => {
        if (pageRange === null) {
          this.handleExtractText(path2, literature);
        } else {
          this.handleExtractText(path2, literature, pageRange);
        }
      },
      () => {
      }
    ).open();
  }
  /**
   * Handle AI analysis of an OCR text section: dispatch to the action handler.
   */
  handleAiAnalyzeSection(path2, literature, sectionId) {
    const pdfFileName = path2.split("/").pop() || "";
    this.callbacks.onLiteratureAction?.("aiAnalyzeSection", literature, { sectionId, pdfFileName });
  }
};
var PdfAddModeModal = class extends import_obsidian10.Modal {
  constructor(app, titleText, onSubmit) {
    super(app);
    this.titleText = titleText;
    this.onSubmit = onSubmit;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.titleText });
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "copyFile")).setCta().onClick(() => {
      this.close();
      this.onSubmit("copy");
    });
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "moveFile")).onClick(() => {
      this.close();
      this.onSubmit("move");
    });
  }
};
var RenameModal = class extends import_obsidian10.Modal {
  constructor(app, currentName, titleText, onSubmit) {
    super(app);
    this.currentName = currentName;
    this.titleText = titleText;
    this.onSubmit = onSubmit;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.titleText });
    const nameInput = new import_obsidian10.TextComponent(contentEl).setPlaceholder(this.currentName).setValue(this.currentName);
    nameInput.inputEl.addClass("literature-modal-input");
    nameInput.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.handleSubmit(nameInput);
      }
    });
    nameInput.inputEl.focus();
    nameInput.inputEl.select();
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "cancel")).onClick(() => this.close());
    const submitBtn = new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "rename")).setCta().onClick(() => this.handleSubmit(nameInput));
  }
  handleSubmit(nameInput) {
    const name = nameInput.getValue().trim();
    if (!name) return;
    this.close();
    this.onSubmit(name);
  }
};
var OcrModeModal = class extends import_obsidian10.Modal {
  constructor(app, promptText, hintText, onSubmit, onCancel) {
    super(app);
    this.promptText = promptText;
    this.hintText = hintText;
    this.onSubmit = onSubmit;
    this.onCancel = onCancel;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.promptText });
    const hint = contentEl.createEl("p", { cls: "literature-pubmed-tip" });
    hint.textContent = this.hintText;
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "cancel")).onClick(() => {
      this.close();
      this.onCancel();
    });
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "ocrModeOverwrite")).onClick(() => {
      this.close();
      this.onSubmit("overwrite");
    });
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "ocrModeAppend")).setCta().onClick(() => {
      this.close();
      this.onSubmit("append");
    });
  }
};
var PageRangeModal = class extends import_obsidian10.Modal {
  constructor(app, promptText, onSubmit, onCancel) {
    super(app);
    this.promptText = promptText;
    this.onSubmit = onSubmit;
    this.onCancel = onCancel;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.promptText });
    const rangeInput = new import_obsidian10.TextComponent(contentEl).setPlaceholder(t(this.app, "pageRangePlaceholder"));
    rangeInput.inputEl.addClass("literature-modal-input");
    rangeInput.inputEl.focus();
    const hint = contentEl.createEl("p", { cls: "literature-pubmed-tip" });
    hint.textContent = t(this.app, "pageRangeHint");
    rangeInput.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.handleSubmit(rangeInput);
      }
    });
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "cancel")).onClick(() => {
      this.close();
      this.onCancel();
    });
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "extractAllText")).onClick(() => {
      this.close();
      this.onSubmit(null);
    });
    new import_obsidian10.ButtonComponent(buttonContainer).setButtonText(t(this.app, "confirm")).setCta().onClick(() => this.handleSubmit(rangeInput));
  }
  handleSubmit(rangeInput) {
    const raw = rangeInput.getValue().trim();
    if (!raw) {
      this.close();
      this.onSubmit(null);
      return;
    }
    const match = raw.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (match) {
      const first = parseInt(match[1], 10);
      const last = parseInt(match[2], 10);
      if (first > 0 && last >= first) {
        this.close();
        this.onSubmit({ first, last });
        return;
      }
    }
    const singleMatch = raw.match(/^(\d+)$/);
    if (singleMatch) {
      const page = parseInt(singleMatch[1], 10);
      if (page > 0) {
        this.close();
        this.onSubmit({ first: page, last: page });
        return;
      }
    }
    new import_obsidian10.Notice(t(this.app, "pageRangeInvalid"));
  }
};

// src/view/LiteratureDetails.ts
var import_obsidian11 = require("obsidian");
var MIN_DETAIL_FONT_SIZE = 10;
var MAX_DETAIL_FONT_SIZE = 24;
var WHEEL_PIXELS_PER_FONT_STEP = 100;
var FONT_SIZE_SAVE_DELAY_MS = 150;
var LiteratureDetails = class extends BaseComponent {
  constructor(context, container, callbacks) {
    super(context, container);
    this.abstractExpanded = false;
    this.fontSizeDebounceTimer = null;
    /**
     * Sub-pixel wheel remainder. Trackpads fire many tiny deltas while a
     * classic wheel fires one large notch; accumulating lets both advance
     * the font in whole 1px steps instead of clamping to min/max.
     */
    this.fontSizeAccumulator = null;
    /**
     * Handler refs for the container-level listeners. `render()` runs on every
     * selection while `this.container` survives across renders, so the old
     * handler must be removed before a new one is added — otherwise handlers
     * accumulate and each wheel notch applies N font steps at once.
     */
    this.wheelHandler = null;
    this.contextmenuHandler = null;
    this.callbacks = callbacks;
    const actionContext = {
      app: context.app,
      storage: context.storage,
      settings: context.settings,
      t: context.t
    };
    this.actionHandler = new LiteratureActions(actionContext);
  }
  render(literature, detailFontSize, query, selectedGroup, selectedKeyword) {
    const { t: t2, storage } = this.context;
    this.container.style.fontSize = `${detailFontSize}px`;
    if (this.fontSizeAccumulator !== null && Math.round(this.fontSizeAccumulator) !== detailFontSize) {
      this.fontSizeAccumulator = null;
    }
    this.abstractExpanded = false;
    if (!literature) {
      this.container.innerHTML = `<div class="literature-empty-detail"><p>${t2("selectLiterature")}</p></div>`;
      this.bindContainerEvents(null);
      return;
    }
    const highlightKeywords = this.buildHighlightKeywords(query, literature, storage, selectedGroup, selectedKeyword);
    const displayGroups = storage.getDisplayGroups(literature);
    const publicationLabel = t2("detailPublication");
    const abstractLabel = t2("detailAbstract");
    const keywordsLabel = t2("detailKeywords");
    const groupsLabel = t2("groupTitle");
    const institutionLabel = t2("detailInstitution");
    const fundLabel = t2("fund");
    const urlLabel = t2("url");
    const noAbstract = t2("noAbstract");
    const noKeywords = t2("noKeywords");
    const hl = (text) => this.highlightKeywords(text, highlightKeywords);
    const citation = this.actionHandler.generateCitation(literature);
    const escapedCitation = citation ? this.escapeHtml(citation) : "";
    this.container.innerHTML = `
            <div class="literature-detail-content">
                <h2 class="literature-detail-title">${hl(literature.title)}</h2>
                <div class="literature-section">
                    <div class="literature-section-title">${publicationLabel}</div>
                    <div>${hl((literature.authors || []).join("; "))}</div>
                    <div>
                        ${hl(String(literature.year || ""))} \xB7 ${hl(literature.journal || "")}
                        ${literature.volume ? `\xB7 ${hl(literature.volume || "")}` : ""}
                        ${literature.issue ? `(${hl(literature.issue || "")})` : ""}
                        ${literature.pages ? `: ${hl(literature.pages || "")}` : ""}
                    </div>
                    ${literature.doi ? `<div>DOI: <span class="literature-link" data-doi="${literature.doi}" style="cursor: pointer; color: var(--interactive-accent); text-decoration: underline;">${literature.doi}</span></div>` : ""}
                    ${literature.url ? `<div>${urlLabel}: <span class="literature-link" data-url="${this.escapeHtml(literature.url)}" title="${this.escapeHtml(literature.url)}">${this.escapeHtml(literature.url)}</span></div>` : ""}
                </div>
                <div class="literature-section">
                    <div class="literature-section-title">${abstractLabel}</div>
                    <div class="literature-abstract" id="literature-abstract-content">${hl(literature.abstract || noAbstract)}</div>
                </div>
                ${literature.institution ? `
                <div class="literature-section">
                    <div class="literature-section-title">${institutionLabel}</div>
                    <div>${hl(literature.institution)}</div>
                </div>
                ` : ""}
                ${literature.fund ? `
                <div class="literature-section">
                    <div class="literature-section-title">${fundLabel}</div>
                    <div>${hl(literature.fund)}</div>
                </div>
                ` : ""}
                ${citation ? `
                <div class="literature-section">
                    <div class="literature-section-title">${t2("citation")}</div>
                    <div class="literature-citekey">${literature.id}</div>
                    <div class="literature-citation">${escapedCitation}</div>
                    <div class="literature-citation-copy">
                        <button class="literature-btn literature-btn-secondary literature-citation-copy-btn" data-citation="${this.escapeHtml(citation)}">${t2("copy")}</button>
                    </div>
                </div>
                ` : ""}
                ${literature.keywords.length > 0 ? `
                <div class="literature-section">
                    <div class="literature-section-title">${keywordsLabel}</div>
                    <div class="literature-keywords">${hl((literature.keywords || []).join(", ") || noKeywords)}</div>
                </div>
                ` : ""}
                ${displayGroups.length > 0 ? `
                <div class="literature-section">
                    <div class="literature-section-title">${groupsLabel}</div>
                    <div>
                        ${displayGroups.map((dg) => `
                            <span class="literature-group-tag">${dg.displayName}</span>
                        `).join("")}
                    </div>
                </div>
                ` : ""}
            </div>
        `;
    this.container.scrollTop = 0;
    this.bindEvents(literature);
  }
  /**
   * Collect keywords to highlight from the search query + selected group
   * (and its parent group if it's a sub-group) + selected keyword.
   * Does NOT include keywords from other groups the entry may belong to.
   */
  buildHighlightKeywords(query, literature, storage, selectedGroup, selectedKeyword) {
    const keywords = [];
    if (query?.trim()) {
      const node = parseQuery(query);
      if (node) {
        for (const kw of extractAllKeywords(node)) {
          keywords.push(kw);
        }
      } else {
        keywords.push(query.trim());
      }
    }
    if (selectedGroup) {
      const allGroups = storage.getGroups();
      const group = allGroups.find((g) => g.id === selectedGroup);
      if (group) {
        const kwList = [...group.keywords];
        if (group.parentId) {
          const parent = allGroups.find((g) => g.id === group.parentId);
          if (parent) {
            kwList.unshift(...parent.keywords);
          }
        }
        for (const kw of kwList) {
          for (const term of this.getHighlightTerms(kw)) {
            keywords.push(term);
          }
        }
      }
    }
    if (selectedKeyword) {
      keywords.push(selectedKeyword);
    }
    const unique = [...new Set(keywords.map((k) => isRegexKeyword(k) ? k : k.toLowerCase()))];
    unique.sort((a, b) => b.length - a.length);
    return unique;
  }
  /**
   * Extract highlighting terms from a group keyword expression.
   *
   * For simple phrases without operators ("forest management", "receptor"),
   * keep the entire string as one phrase so multi-word terms are highlighted
   * as a whole rather than split into individual words.
   *
   * For expressions with boolean operators or parentheses
   * ("receptor or TIR1", "auxin and (plant or crop)"), extract individual
   * leaf keywords via the AST so that each meaningful term gets highlighted
   * independently rather than being joined into implausible multi-word phrases.
   */
  getHighlightTerms(kw) {
    if (/\b(and|or)\b/i.test(kw) || kw.includes("(") || kw.includes(")")) {
      const node = parseQuery(kw);
      if (node) return extractAllKeywords(node);
      return [kw];
    }
    return [kw.replace(/^["']|["']$/g, "")];
  }
  /**
   * Wrap all occurrences of the given keywords in the text with <mark> tags.
   * Uses the longest-match-first strategy for overlapping keywords.
   */
  highlightKeywords(text, keywords) {
    if (!text) return "";
    if (keywords.length === 0) return this.escapeHtml(text);
    const ranges = findKeywordRanges(text, keywords);
    if (ranges.length === 0) return this.escapeHtml(text);
    let result = "";
    let lastEnd = 0;
    for (const range of ranges) {
      result += this.escapeHtml(text.slice(lastEnd, range.start));
      result += "<mark>" + this.escapeHtml(text.slice(range.start, range.end)) + "</mark>";
      lastEnd = range.end;
    }
    result += this.escapeHtml(text.slice(lastEnd));
    return result;
  }
  bindEvents(literature) {
    const { t: t2, app } = this.context;
    const doiLink = this.container.querySelector(".literature-link[data-doi]");
    doiLink?.addEventListener("click", (e) => {
      e.preventDefault();
      const doi = e.target.dataset.doi;
      if (doi) {
        window.open(`https://doi.org/${doi}`, "_blank");
      }
    });
    const urlLink = this.container.querySelector(".literature-link[data-url]");
    urlLink?.addEventListener("click", (e) => {
      e.preventDefault();
      const url = e.target.dataset.url;
      if (url) {
        window.open(/^https?:\/\//i.test(url) ? url : `https://${url}`, "_blank");
      }
    });
    const abstractToggle = this.container.querySelector("#literature-abstract-toggle");
    abstractToggle?.addEventListener("click", () => {
      this.abstractExpanded = !this.abstractExpanded;
      const content = this.container.querySelector("#literature-abstract-content");
      const toggle = this.container.querySelector("#literature-abstract-toggle");
      const span = toggle?.querySelector("span");
      const svg = toggle?.querySelector("svg");
      if (content) {
        content.classList.toggle("expanded", this.abstractExpanded);
        content.classList.toggle("collapsed", !this.abstractExpanded);
      }
      if (toggle) toggle.classList.toggle("expanded", this.abstractExpanded);
      if (span) span.textContent = this.abstractExpanded ? t2("collapse") : t2("expand");
      if (svg) {
        svg.innerHTML = this.abstractExpanded ? '<path d="M5 15l7-7 7 7" stroke-linecap="round" stroke-linejoin="round"/>' : '<path d="M19 9l-7 7-7-7" stroke-linecap="round" stroke-linejoin="round"/>';
      }
    });
    this.bindContainerEvents(literature);
    const copyBtn = this.container.querySelector(".literature-citation-copy-btn");
    copyBtn?.addEventListener("click", async () => {
      const citation = copyBtn.dataset.citation;
      if (citation) {
        await navigator.clipboard.writeText(citation);
        new import_obsidian11.Notice(t2("copied"));
      }
    });
  }
  /** Font size currently applied to the container (px). */
  getRenderedFontSize() {
    const parsed = parseFloat(this.container.style.fontSize);
    return Number.isFinite(parsed) ? parsed : DEFAULT_PLUGIN_SETTINGS.detailFontSize;
  }
  /**
   * Bind the listeners that live on the persistent container element.
   * Always remove the previous handler first (see the field docs above);
   * `literature` is captured so no handler acts on a stale entry.
   */
  bindContainerEvents(literature) {
    if (this.wheelHandler) {
      this.container.removeEventListener("wheel", this.wheelHandler);
    }
    if (this.contextmenuHandler) {
      this.container.removeEventListener("contextmenu", this.contextmenuHandler);
    }
    this.wheelHandler = (e) => this.handleWheel(e, literature);
    this.contextmenuHandler = (e) => {
      e.preventDefault();
      if (literature) {
        this.showContextMenu(e, literature);
      }
    };
    this.container.addEventListener("wheel", this.wheelHandler, { passive: false });
    this.container.addEventListener("contextmenu", this.contextmenuHandler);
  }
  /**
   * Ctrl/Cmd + wheel adjusts the detail font size instead of scrolling.
   * Deltas are normalized to pixels and accumulated in a fractional buffer,
   * so a trackpad glide and a discrete mouse notch both step smoothly by
   * 1px per notch instead of jumping straight between the min/max.
   */
  handleWheel(e, literature) {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!literature) return;
    const pxPerUnit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    const deltaPx = e.deltaY * pxPerUnit;
    const base = this.fontSizeAccumulator ?? this.getRenderedFontSize();
    const target = Math.max(
      MIN_DETAIL_FONT_SIZE,
      Math.min(MAX_DETAIL_FONT_SIZE, base - deltaPx / WHEEL_PIXELS_PER_FONT_STEP)
    );
    this.fontSizeAccumulator = target;
    const newSize = Math.round(target);
    if (newSize === this.getRenderedFontSize()) return;
    this.container.style.fontSize = `${newSize}px`;
    this.callbacks.onLiteratureAction?.("adjustFontSize", literature, { size: newSize, persist: false });
    if (this.fontSizeDebounceTimer !== null) {
      clearTimeout(this.fontSizeDebounceTimer);
    }
    this.fontSizeDebounceTimer = window.setTimeout(() => {
      this.fontSizeDebounceTimer = null;
      this.callbacks.onLiteratureAction?.("adjustFontSize", literature, { size: newSize, persist: true });
    }, FONT_SIZE_SAVE_DELAY_MS);
  }
  showContextMenu(e, lit) {
    const { t: t2, app } = this.context;
    const menu = new import_obsidian11.Menu();
    const selectedText = window.getSelection()?.toString().trim();
    if (selectedText) {
      const sdcvPlugin = app.plugins.plugins["sdcv-query"];
      if (sdcvPlugin && typeof sdcvPlugin.queryAndShow === "function") {
        menu.addItem((item) => {
          item.setTitle(t2("dictionaryLookup")).setIcon("search").onClick(() => {
            sdcvPlugin.queryAndShow(selectedText);
          });
        });
      }
    } else {
      menu.addItem((item) => {
        item.setTitle(t2("edit")).setIcon("pencil").onClick(() => this.actionHandler.editLiterature(lit));
      });
      menu.addItem((item) => {
        item.setTitle(t2("literatureNotes")).setIcon("file-text");
        this.actionHandler.attachNoteSubmenu(item, lit, this.container);
      });
      menu.addItem((item) => {
        item.setTitle(t2("dataFolder")).setIcon("folder-open").onClick(() => this.actionHandler.openDataFolder(lit));
      });
      menu.addItem((item) => {
        item.setTitle(t2("aiAnalyze")).setIcon("sparkles").onClick(() => this.actionHandler.aiAnalyzeLiterature(lit));
      });
      menu.addSeparator();
      menu.addItem((item) => {
        item.setTitle(t2("delete")).setIcon("trash-2").setWarning(true).onClick(async () => {
          this.callbacks.onLiteratureAction?.("delete", lit);
        });
      });
    }
    menu.showAtPosition({ x: e.clientX, y: e.clientY });
  }
  escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }
  onDestroy() {
    if (this.fontSizeDebounceTimer !== null) {
      clearTimeout(this.fontSizeDebounceTimer);
      this.fontSizeDebounceTimer = null;
    }
    if (this.wheelHandler) {
      this.container.removeEventListener("wheel", this.wheelHandler);
      this.wheelHandler = null;
    }
    if (this.contextmenuHandler) {
      this.container.removeEventListener("contextmenu", this.contextmenuHandler);
      this.contextmenuHandler = null;
    }
  }
};

// src/modal/PubMedModal.ts
var import_obsidian12 = require("obsidian");
var ESEARCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi";
var EFETCH_URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi";
var HISTORY_STORAGE_KEY = "literature-pubmed-search-history";
var MAX_HISTORY = 50;
function loadSearchHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.slice(-MAX_HISTORY) : [];
  } catch {
    return [];
  }
}
function saveSearchHistory(history) {
  try {
    const trimmed = history.slice(-MAX_HISTORY);
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
  }
}
function addToHistory(history, query) {
  const trimmed = query.trim();
  if (!trimmed) return history;
  const filtered = history.filter((h) => h !== trimmed);
  const updated = [...filtered, trimmed];
  return updated.slice(-MAX_HISTORY);
}
var PubMedModal = class extends import_obsidian12.Modal {
  constructor(app, storage, onImport, apiKey = "") {
    super(app);
    this.searchResults = [];
    this.selectedIds = /* @__PURE__ */ new Set();
    this.isSearching = false;
    this.isImporting = false;
    // Search history navigation
    this.history = [];
    this.historyIndex = -1;
    this.draftValue = "";
    this.storage = storage;
    this.onImport = onImport;
    this.apiKey = apiKey;
    this.t = (key) => t(this.app, key);
    this.history = loadSearchHistory();
  }
  /** Append api_key parameter to URL when configured */
  _url(base, params) {
    const url = `${base}?${params}`;
    if (this.apiKey) {
      return `${url}&api_key=${encodeURIComponent(this.apiKey)}`;
    }
    return url;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("literature-modal-content");
    contentEl.createEl("h2", { text: this.t("pubmedSearch"), cls: "literature-modal-title" });
    const searchArea = contentEl.createDiv("literature-pubmed-search-area");
    this.searchInput = new import_obsidian12.TextComponent(searchArea).setPlaceholder(this.t("pubmedSearchPlaceholder"));
    this.searchInput.inputEl.addClass("literature-search");
    this.searchBtn = new import_obsidian12.ButtonComponent(searchArea).setButtonText(this.t("pubmedSearchBtn")).setCta().onClick(() => this.handleSearch());
    this.searchInput.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.handleSearch();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this._navigateHistory(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        this._navigateHistory(1);
      }
    });
    this.resultsContainer = contentEl.createDiv("literature-pubmed-results");
    const actions = contentEl.createDiv("literature-pubmed-actions");
    this.selectAllBtn = actions.createEl("button", {
      cls: "literature-btn"
    });
    this.selectAllBtn.textContent = this.t("pubmedSelectAll");
    this.selectAllBtn.addEventListener("click", () => this.toggleSelectAll());
    this.selectAllBtn.disabled = true;
    this.importBtn = actions.createEl("button", {
      cls: "literature-btn"
    });
    this.importBtn.textContent = this.t("pubmedImportSelected").replace("{n}", "0");
    this.importBtn.addEventListener("click", () => this.handleImport());
    this.importBtn.disabled = true;
    const tip = contentEl.createEl("p", { cls: "literature-pubmed-tip" });
    tip.textContent = this.t("pubmedSearchPrompt");
  }
  // ── Helpers ────────────────────────────────────────────────
  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  _progressText(start, end, total) {
    return this.t("pubmedFetchProgress").replace("{start}", String(start)).replace("{end}", String(end)).replace("{total}", String(total));
  }
  // ── Search history navigation ──────────────────────────────
  _navigateHistory(direction) {
    if (this.history.length === 0) return;
    if (this.historyIndex === -1) {
      this.draftValue = this.searchInput.getValue();
    }
    if (direction === -1) {
      if (this.historyIndex === -1) {
        this.historyIndex = this.history.length - 1;
      } else if (this.historyIndex > 0) {
        this.historyIndex--;
      } else {
        this.historyIndex = -1;
        this.searchInput.setValue(this.draftValue);
        const inputEl2 = this.searchInput.inputEl;
        inputEl2.setSelectionRange(inputEl2.value.length, inputEl2.value.length);
        return;
      }
    } else {
      if (this.historyIndex === -1 || this.historyIndex >= this.history.length - 1) {
        this.historyIndex = -1;
        this.searchInput.setValue(this.draftValue);
        const inputEl2 = this.searchInput.inputEl;
        inputEl2.setSelectionRange(inputEl2.value.length, inputEl2.value.length);
        return;
      }
      this.historyIndex++;
    }
    this.searchInput.setValue(this.history[this.historyIndex]);
    const inputEl = this.searchInput.inputEl;
    inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
  }
  // ── Search with usehistory + batch efetch ─────────────────
  async handleSearch() {
    const query = this.searchInput.getValue().trim();
    if (!query) return;
    if (this.isSearching) return;
    this.isSearching = true;
    this.searchBtn.setDisabled(true);
    this.searchBtn.setButtonText(this.t("pubmedSearching"));
    this.resultsContainer.empty();
    const statusEl = this.resultsContainer.createDiv("literature-pubmed-status");
    statusEl.textContent = this.t("pubmedSearching");
    this.selectedIds.clear();
    this.selectAllBtn.disabled = true;
    this.importBtn.disabled = true;
    this.importBtn.textContent = this.t("pubmedImportSelected").replace("{n}", "0");
    try {
      const searchUrl = this._url(
        ESEARCH_URL,
        `db=pubmed&term=${encodeURIComponent(query)}&usehistory=y&retmode=json`
      );
      const searchResp = await (0, import_obsidian12.requestUrl)({ url: searchUrl, method: "GET" });
      const searchJson = typeof searchResp.json === "function" ? searchResp.json : JSON.parse(searchResp.text);
      const history = PubMedParser.parseSearchResponseWithHistory(searchJson);
      this.resultsContainer.empty();
      if (history.count === 0) {
        const empty = this.resultsContainer.createEl("p", { cls: "literature-pubmed-empty" });
        empty.textContent = this.t("pubmedNoResults");
        return;
      }
      if (history.count > 3e3) {
        const empty = this.resultsContainer.createEl("p", { cls: "literature-pubmed-empty" });
        empty.textContent = this.t("pubmedTooManyResults").replace("{n}", String(history.count));
        new import_obsidian12.Notice(this.t("pubmedTooManyResults").replace("{n}", String(history.count)));
        return;
      }
      if (!history.webEnv || !history.queryKey) {
        console.error("[PubMed] No webEnv/queryKey in esearch response");
        const empty = this.resultsContainer.createEl("p", { cls: "literature-pubmed-empty" });
        empty.textContent = this.t("pubmedSearchError");
        return;
      }
      const allResults = [];
      const BATCH = 1e3;
      let retstart = 0;
      while (retstart < history.count) {
        const end = Math.min(retstart + BATCH, history.count);
        statusEl.textContent = this._progressText(retstart + 1, end, history.count);
        const efetchUrl = this._url(
          EFETCH_URL,
          `db=pubmed&WebEnv=${encodeURIComponent(history.webEnv)}&query_key=${history.queryKey}&retstart=${retstart}&retmax=${BATCH}&rettype=medline&retmode=text`
        );
        const resp = await (0, import_obsidian12.requestUrl)({ url: efetchUrl, method: "GET" });
        const batch = MedlineParser.parse(resp.text);
        allResults.push(...batch);
        retstart += BATCH;
        if (retstart < history.count) {
          await this._sleep(5e3);
        }
      }
      if (allResults.length === 0) {
        const empty = this.resultsContainer.createEl("p", { cls: "literature-pubmed-empty" });
        empty.textContent = this.t("pubmedNoResults");
        return;
      }
      const validResults = allResults.filter(PubMedParser.isValidResult);
      const filtered = allResults.length - validResults.length;
      if (validResults.length === 0) {
        const empty = this.resultsContainer.createEl("p", { cls: "literature-pubmed-empty" });
        empty.textContent = this.t("pubmedNoResults");
        return;
      }
      if (filtered > 0) {
        new import_obsidian12.Notice(this.t("pubmedFiltered").replace("{n}", String(filtered)));
      }
      this.searchResults = validResults;
      this.history = addToHistory(this.history, query);
      saveSearchHistory(this.history);
      this.historyIndex = -1;
      this.draftValue = "";
      this.renderResults();
    } catch (e) {
      console.error("[PubMed] Search / fetch failed:", e);
      new import_obsidian12.Notice(this.t("pubmedFetchError"));
      this.resultsContainer.empty();
      const empty = this.resultsContainer.createEl("p", { cls: "literature-pubmed-empty" });
      empty.textContent = this.t("pubmedFetchError");
    } finally {
      this.isSearching = false;
      this.searchBtn.setDisabled(false);
      this.searchBtn.setButtonText(this.t("pubmedSearchBtn"));
      this.updateActionButtons();
    }
  }
  // ── Render results ──────────────────────────────────────────
  renderResults() {
    this.resultsContainer.empty();
    for (const result of this.searchResults) {
      const entry = this.resultsContainer.createDiv("literature-pubmed-result");
      const isSelected = this.selectedIds.has(result.pmid);
      const checkbox = entry.createEl("input", { attr: { type: "checkbox" } });
      checkbox.addClass("literature-pubmed-checkbox");
      checkbox.checked = isSelected;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) {
          this.selectedIds.add(result.pmid);
        } else {
          this.selectedIds.delete(result.pmid);
        }
        entry.classList.toggle("selected", checkbox.checked);
        this.updateActionButtons();
      });
      const contentDiv = entry.createDiv("literature-pubmed-result-content");
      const titleEl = contentDiv.createDiv("literature-pubmed-result-title");
      titleEl.textContent = result.title;
      const authorStr = result.authors.length > 0 ? result.authors.slice(0, 3).join(", ") + (result.authors.length > 3 ? " et al." : "") : "";
      const parts = [];
      if (authorStr) parts.push(authorStr);
      if (result.year) parts.push(String(result.year));
      if (result.journal) parts.push(result.journal);
      const metaEl = contentDiv.createDiv("literature-pubmed-result-meta");
      metaEl.textContent = parts.join(" \xB7 ");
      const idLine = [];
      if (result.pmid) idLine.push(`PMID: ${result.pmid}`);
      if (result.doi) idLine.push(`DOI: ${result.doi}`);
      if (idLine.length > 0) {
        const idEl = contentDiv.createDiv("literature-pubmed-result-id");
        idEl.textContent = idLine.join("  \xB7  ");
      }
      entry.addEventListener("click", (e) => {
        if (e.target.tagName === "INPUT") return;
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event("change"));
      });
    }
    this.updateActionButtons();
  }
  // ── Import ──────────────────────────────────────────────────
  async handleImport() {
    if (this.selectedIds.size === 0 || this.isImporting) return;
    this.isImporting = true;
    this.importBtn.textContent = this.t("pubmedImporting");
    this.importBtn.disabled = true;
    this.selectAllBtn.disabled = true;
    try {
      const selectedResults = this.searchResults.filter((r) => this.selectedIds.has(r.pmid));
      if (selectedResults.length === 0) {
        new import_obsidian12.Notice(this.t("pubmedImportError"));
        return;
      }
      this.storage.refreshAllEntryMeta();
      let imported = 0;
      let skipped = 0;
      const allIds = new Set(this.storage.allEntryMeta.map((m) => m.id));
      await this.storage.withPdfRebuildBatch(async () => {
        for (const result of selectedResults) {
          try {
            const pmid = result.pmid || "";
            if (pmid && this.storage.findByPmid(pmid)) {
              skipped++;
              continue;
            }
            const doi = result.doi || "";
            if (!pmid && doi && this.storage.findByDoi(doi)) {
              skipped++;
              continue;
            }
            const generatedId = generateId(result.authors, result.year, result.doi, result.pmid, result.pages);
            if (allIds.has(generatedId)) {
              skipped++;
              continue;
            }
            await this.storage.addLiterature(PubMedParser.toLiteratureInput(result));
            imported++;
          } catch (e) {
            console.error("[PubMed] Failed to import:", e);
          }
        }
      });
      if (imported > 0) {
        const msgSuffix = skipped > 0 ? ` (${this.t("pubmedSkipped").replace("{n}", String(skipped))})` : "";
        new import_obsidian12.Notice(this.t("pubmedImported").replace("{n}", String(imported)) + msgSuffix);
        this.onImport();
        this.close();
      } else {
        new import_obsidian12.Notice(skipped > 0 ? this.t("pubmedAllDuplicate").replace("{n}", String(skipped)) : this.t("pubmedImportError"));
      }
    } catch (e) {
      console.error("[PubMed] Import failed:", e);
      new import_obsidian12.Notice(this.t("pubmedImportError"));
    } finally {
      this.isImporting = false;
      this.updateActionButtons();
    }
  }
  // ── Select all toggle ───────────────────────────────────────
  toggleSelectAll() {
    const allSelected = this.selectedIds.size === this.searchResults.length;
    if (allSelected) {
      this.selectedIds.clear();
    } else {
      this.selectedIds = new Set(this.searchResults.map((r) => r.pmid));
    }
    const checkboxes = this.resultsContainer.querySelectorAll(".literature-pubmed-checkbox");
    checkboxes.forEach((cb, i) => {
      cb.checked = this.selectedIds.has(this.searchResults[i]?.pmid);
      const row = cb.closest(".literature-pubmed-result");
      if (row) row.classList.toggle("selected", cb.checked);
    });
    this.updateActionButtons();
  }
  updateActionButtons() {
    const count = this.selectedIds.size;
    this.selectAllBtn.disabled = this.searchResults.length === 0;
    this.selectAllBtn.textContent = count === this.searchResults.length && this.searchResults.length > 0 ? this.t("pubmedDeselectAll") : this.t("pubmedSelectAll");
    this.importBtn.disabled = count === 0 || this.isImporting;
    this.importBtn.textContent = this.t("pubmedImportSelected").replace("{n}", String(count));
  }
};

// src/settings/SettingsModal.ts
var import_obsidian18 = require("obsidian");

// src/modal/GroupModal.ts
var import_obsidian15 = require("obsidian");

// src/modal/GroupActions.ts
var import_obsidian14 = require("obsidian");

// src/modal/GroupInputModal.ts
var import_obsidian13 = require("obsidian");
var NO_PARENT = "__none__";
var GroupInputModal = class extends import_obsidian13.Modal {
  constructor(app, storage, onSubmit, options = {}) {
    super(app);
    this.storage = storage;
    this.onSubmit = onSubmit;
    this.t = (key) => t(this.app, key);
    this.options = options;
  }
  onOpen() {
    const { contentEl } = this;
    const group = this.options.group;
    contentEl.empty();
    contentEl.createEl("h2", { text: group ? this.t("editGroup") : this.t("addGroup") });
    const nameInput = new import_obsidian13.TextComponent(contentEl).setPlaceholder(this.t("groupName")).setValue(group?.name || "");
    nameInput.inputEl.addClass("literature-modal-input");
    const keywordsInput = new import_obsidian13.TextComponent(contentEl).setPlaceholder(this.t("keywordsPrompt")).setValue(group?.keywords.join(", ") || "");
    keywordsInput.inputEl.addClass("literature-modal-input");
    const parentOptions = { [NO_PARENT]: this.t("noParentGroup") };
    for (const g of this.storage.getGroups()) {
      if (g.parentId) continue;
      if (group && g.id === group.id) continue;
      parentOptions[g.id] = g.name;
    }
    const parentLabel = contentEl.createEl("label", { text: this.t("parentGroup") });
    parentLabel.addClass("literature-modal-label");
    const parentInput = new import_obsidian13.DropdownComponent(contentEl).addOptions(parentOptions).setValue(group?.parentId || this.options.defaultParentId || NO_PARENT);
    parentInput.selectEl.addClass("literature-modal-input");
    if (group && this.storage.getChildren(group.id).length > 0) {
      parentInput.selectEl.disabled = true;
    }
    const buttonContainer = contentEl.createDiv("modal-button-container");
    const cancelBtn = new import_obsidian13.ButtonComponent(buttonContainer).setButtonText(this.t("cancel")).onClick(() => this.close());
    const submitBtn = new import_obsidian13.ButtonComponent(buttonContainer).setButtonText(this.t("confirm")).setCta().onClick(() => this.handleSubmit(nameInput, keywordsInput, parentInput));
    nameInput.onChange(() => this.validateForm(nameInput, submitBtn));
    keywordsInput.onChange(() => this.validateForm(nameInput, submitBtn));
    this.validateForm(nameInput, submitBtn);
  }
  validateForm(nameInput, submitBtn) {
    if (!nameInput || !submitBtn) return;
    const name = nameInput.getValue().trim();
    submitBtn.setDisabled(!name);
  }
  handleSubmit(nameInput, keywordsInput, parentInput) {
    const name = nameInput.getValue().trim();
    if (!name) {
      new import_obsidian13.Notice(this.t("groupNameEmpty"));
      return;
    }
    const rawParent = parentInput.getValue();
    const parentId = rawParent && rawParent !== NO_PARENT ? rawParent : void 0;
    if (parentId && !parentInput.selectEl.disabled && this.options.group && this.storage.getChildren(this.options.group.id).length > 0) {
      new import_obsidian13.Notice(this.t("groupHasChildren"));
      return;
    }
    this.close();
    void Promise.resolve(this.onSubmit({
      name,
      keywords: splitGroupKeywords(keywordsInput.getValue()),
      parentId
    })).catch((e) => console.error("Failed to save group:", e));
  }
};

// src/modal/GroupActions.ts
var GROUP_COLORS = ["#FF6B6B", "#4ECDC4", "#45B7D1", "#96CEB4", "#FFEAA7", "#DDA0DD", "#98D8C8"];
function pickGroupColor(storage) {
  return GROUP_COLORS[storage.getGroups().length % GROUP_COLORS.length];
}
function createGroup(storage, result) {
  const group = {
    id: storage.generateUniqueGroupId(result.name),
    name: result.name,
    keywords: result.keywords,
    color: pickGroupColor(storage),
    parentId: result.parentId
  };
  storage.addGroup(group);
  return group;
}
function applyGroupEdit(storage, group, result) {
  group.name = result.name;
  group.keywords = result.keywords;
  if (result.parentId) {
    group.parentId = result.parentId;
  } else {
    delete group.parentId;
  }
}
function openGroupEditor(app, storage, options, onChanged) {
  new GroupInputModal(app, storage, async (result) => {
    if (options.group) {
      applyGroupEdit(storage, options.group, result);
    } else {
      createGroup(storage, result);
    }
    await storage.saveGroups();
    onChanged();
  }, options).open();
}
function confirmDeleteGroup(app, storage, group, onChanged) {
  const t2 = (key) => t(app, key);
  new ConfirmModal(app, t2("deleteGroupConfirm").replace("{name}", group.name), async () => {
    try {
      storage.removeGroup(group.id);
      await storage.saveGroups();
      new import_obsidian14.Notice(t2("groupDeleted").replace("{name}", group.name));
      onChanged();
    } catch (e) {
      console.error("Failed to delete group:", e);
    }
  }).open();
}

// src/modal/GroupModal.ts
var GroupModal = class extends import_obsidian15.Modal {
  constructor(app, storage, onSave) {
    super(app);
    this.storage = storage;
    this.onSave = onSave;
    this.t = (key) => t(this.app, key);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("literature-group-modal");
    contentEl.createEl("h2", { text: this.t("groupTitle") });
    const groupList = contentEl.createDiv("literature-group-list");
    this.renderGroupList(groupList);
    const buttonContainer = contentEl.createDiv("modal-button-container");
    new import_obsidian15.ButtonComponent(buttonContainer).setButtonText(this.t("cancel")).onClick(() => this.close());
    new import_obsidian15.ButtonComponent(buttonContainer).setButtonText(this.t("addGroup")).setCta().onClick(() => this.addGroup());
  }
  renderGroupList(container) {
    container.innerHTML = "";
    const allGroups = this.storage.getGroups();
    for (const group of allGroups.filter((g) => !g.parentId)) {
      this.renderGroupItem(container, group, allGroups);
    }
  }
  renderGroupItem(container, group, allGroups, isChild = false) {
    const item = container.createDiv("literature-group-item" + (isChild ? " literature-sub-group" : ""));
    const colorBox = document.createElement("span");
    colorBox.className = "literature-color-box";
    colorBox.style.backgroundColor = group.color;
    const info = document.createElement("div");
    info.className = "literature-group-info";
    const nameEl = document.createElement("div");
    nameEl.className = "literature-group-name";
    nameEl.textContent = group.name;
    const keywordsEl = document.createElement("div");
    keywordsEl.className = "literature-group-keywords";
    keywordsEl.textContent = group.keywords.join(", ");
    info.appendChild(nameEl);
    info.appendChild(keywordsEl);
    const deleteBtn = document.createElement("button");
    deleteBtn.className = "literature-btn literature-btn-small literature-btn-danger";
    deleteBtn.textContent = this.t("delete");
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.deleteGroup(group);
    });
    item.appendChild(colorBox);
    item.appendChild(info);
    item.appendChild(deleteBtn);
    item.addEventListener("click", () => this.editGroup(group));
    container.appendChild(item);
    for (const child of allGroups.filter((g) => g.parentId === group.id)) {
      this.renderGroupItem(container, child, allGroups, true);
    }
  }
  /** Re-render this modal's list and notify the host. */
  refresh() {
    this.onSave();
    this.onOpen();
  }
  addGroup() {
    openGroupEditor(this.app, this.storage, {}, () => this.refresh());
  }
  editGroup(group) {
    openGroupEditor(this.app, this.storage, { group }, () => this.refresh());
  }
  deleteGroup(group) {
    confirmDeleteGroup(this.app, this.storage, group, () => this.refresh());
  }
};

// src/modal/TemplateEditModal.ts
var import_obsidian16 = require("obsidian");
var TemplateEditModal = class extends import_obsidian16.Modal {
  constructor(app, content, onSubmit) {
    super(app);
    this.content = content;
    this.onSubmit = onSubmit;
    this.t = (key) => t(this.app, key);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.t("editTemplate") });
    const textArea = new import_obsidian16.TextAreaComponent(contentEl).setValue(this.content).setPlaceholder(this.t("templateContent"));
    textArea.inputEl.style.width = "100%";
    textArea.inputEl.style.height = "300px";
    textArea.inputEl.style.resize = "vertical";
    const buttonContainer = contentEl.createDiv("modal-button-container");
    const cancelBtn = new import_obsidian16.ButtonComponent(buttonContainer).setButtonText(this.t("cancel")).onClick(() => this.close());
    const submitBtn = new import_obsidian16.ButtonComponent(buttonContainer).setButtonText(this.t("confirm")).setCta().onClick(() => this.handleSubmit(textArea));
  }
  handleSubmit(textArea) {
    const content = textArea.getValue();
    if (content === null) return;
    this.close();
    this.onSubmit(content);
  }
};

// src/modal/TemplateNameModal.ts
var import_obsidian17 = require("obsidian");
var TemplateNameModal = class extends import_obsidian17.Modal {
  constructor(app, existingNames, onSubmit) {
    super(app);
    this.existingNames = existingNames;
    this.onSubmit = onSubmit;
    this.t = (key) => t(this.app, key);
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.t("addTemplate") });
    const nameInput = new import_obsidian17.TextComponent(contentEl).setPlaceholder(this.t("templateName"));
    const buttonContainer = contentEl.createDiv("modal-button-container");
    const cancelBtn = new import_obsidian17.ButtonComponent(buttonContainer).setButtonText(this.t("cancel")).onClick(() => this.close());
    const submitBtn = new import_obsidian17.ButtonComponent(buttonContainer).setButtonText(this.t("confirm")).setCta().onClick(() => this.handleSubmit(nameInput));
    nameInput.onChange(() => this.validateForm(nameInput, submitBtn));
    this.validateForm(nameInput, submitBtn);
  }
  validateForm(nameInput, submitBtn) {
    const name = nameInput.getValue().trim();
    submitBtn.setDisabled(!name);
  }
  handleSubmit(nameInput) {
    const name = nameInput.getValue().trim();
    if (!name) return;
    if (this.existingNames.includes(name)) {
      new import_obsidian17.Notice(this.t("templateNameExists"));
      return;
    }
    this.close();
    this.onSubmit(name);
  }
};

// src/settings/SettingsModal.ts
var SettingsModal = class extends import_obsidian18.Modal {
  constructor(app, plugin, onGroupChanged) {
    super(app);
    this.plugin = plugin;
    this.onGroupChanged = onGroupChanged;
  }
  onOpen() {
    this.renderSettings();
  }
  renderSettings() {
    const { contentEl } = this;
    contentEl.empty();
    this.modalEl.addClass("literature-settings-modal");
    const plugin = this.plugin;
    const t2 = (key) => t(this.app, key);
    contentEl.createEl("h2", { text: t2("settings") });
    contentEl.createEl("h3", { text: t2("fontSizeDesc").replace("\uFF0810-24px\uFF09", "").replace("(10-24px)", "") + " " + t2("settings") });
    new import_obsidian18.Setting(contentEl).setName(t2("listFontSize")).setDesc(t2("fontSizeDesc")).addSlider((slider) => slider.setLimits(10, 24, 1).setValue(plugin.settings.listFontSize).setDynamicTooltip().onChange(async (value) => {
      plugin.settings.listFontSize = value;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("detailFontSize")).setDesc(t2("fontSizeDesc")).addSlider((slider) => slider.setLimits(10, 24, 1).setValue(plugin.settings.detailFontSize).setDynamicTooltip().onChange(async (value) => {
      plugin.settings.detailFontSize = value;
      await plugin.saveSettings();
    }));
    contentEl.createEl("h3", { text: t2("searchSettings") });
    new import_obsidian18.Setting(contentEl).setName(t2("rgPath")).setDesc(t2("rgPathDesc")).addText((text) => text.setPlaceholder("/usr/bin/rg").setValue(plugin.settings.rgPath || "").onChange(async (value) => {
      plugin.settings.rgPath = value.trim();
      await plugin.saveSettings();
      plugin.storage.setRgPath(value.trim());
    }));
    contentEl.createEl("h3", { text: t2("noteTemplates") });
    const templates = plugin.settings.templates || [];
    if (templates.length > 0) {
      const templateList = contentEl.createDiv("literature-settings-template-list");
      templates.sort((a, b) => a.name.localeCompare(b.name)).forEach((template) => {
        const item = templateList.createDiv("literature-settings-template-item");
        const nameEl = item.createDiv("literature-settings-template-name");
        nameEl.textContent = template.name;
        if (template.isDefault) {
          const defaultBadge = nameEl.createSpan("literature-settings-template-default");
          defaultBadge.textContent = t2("default");
        }
        const actions = item.createDiv("literature-settings-template-actions");
        if (!template.isDefault) {
          const setDefaultBtn = actions.createEl("button", {
            cls: "literature-settings-template-btn literature-settings-template-btn-primary",
            text: t2("setAsDefault")
          });
          setDefaultBtn.addEventListener("click", async () => {
            (plugin.settings.templates || []).forEach((t3) => {
              t3.isDefault = false;
            });
            template.isDefault = true;
            await plugin.saveSettings();
            contentEl.empty();
            this.renderSettings();
            new import_obsidian18.Notice(t2("defaultTemplateSet"));
          });
        }
        const editBtn = actions.createEl("button", {
          cls: "literature-settings-template-btn",
          text: t2("edit")
        });
        editBtn.addEventListener("click", () => {
          new TemplateEditModal(this.app, template.content, async (newContent) => {
            template.content = newContent;
            await plugin.saveSettings();
            new import_obsidian18.Notice(t2("templateSaved"));
          }).open();
        });
        const deleteBtn = actions.createEl("button", {
          cls: "literature-settings-template-btn literature-settings-template-btn-danger",
          text: t2("delete")
        });
        deleteBtn.addEventListener("click", async () => {
          if (confirm(t2("deleteTemplateConfirm"))) {
            plugin.settings.templates = templates.filter((t3) => t3.id !== template.id);
            if (template.isDefault && plugin.settings.templates.length > 0) {
              plugin.settings.templates[0].isDefault = true;
            }
            await plugin.saveSettings();
            contentEl.empty();
            this.renderSettings();
            new import_obsidian18.Notice(t2("templateDeleted"));
          }
        });
      });
    } else {
      contentEl.createEl("p", { text: t2("noTemplates"), cls: "literature-settings-no-templates" });
    }
    new import_obsidian18.Setting(contentEl).setName("").setDesc(t2("addTemplateDesc")).addButton((btn) => btn.setButtonText(t2("addTemplate")).setCta().onClick(() => {
      const existingNames = (plugin.settings.templates || []).map((t3) => t3.name);
      new TemplateNameModal(this.app, existingNames, async (name) => {
        const defaultContent = `---
---

## Literature
- Title: {{title}}
- Authors: {{authors}}
- Year: {{year}}
- Journal: {{journal}}
- DOI: {{doi}}

## Summary

## Notes

## Key Points

## Questions
`;
        const newTemplate = {
          id: name.toLowerCase().replace(/\s+/g, "-"),
          name,
          content: defaultContent,
          isDefault: (plugin.settings.templates || []).length === 0
        };
        plugin.settings.templates = [...plugin.settings.templates || [], newTemplate];
        await plugin.saveSettings();
        contentEl.empty();
        this.renderSettings();
      }).open();
    }));
    contentEl.createEl("h3", { text: t2("ollamaSettings") });
    new import_obsidian18.Setting(contentEl).setName(t2("ollamaEndpoint")).setDesc(t2("ollamaEndpointDesc")).addText((text) => text.setPlaceholder("http://localhost:11434").setValue(plugin.settings.ollamaEndpoint || "http://localhost:11434").onChange(async (value) => {
      plugin.settings.ollamaEndpoint = value.trim();
      await plugin.saveSettings();
    }));
    let dropdownComp = null;
    const modelSetting = new import_obsidian18.Setting(contentEl).setName(t2("ollamaModel")).setDesc(t2("ollamaModelDesc")).addDropdown((dropdown) => {
      dropdownComp = dropdown;
      const models = plugin.settings.ollamaAvailableModels || [];
      if (models.length > 0) {
        for (const m of models) {
          dropdown.addOption(m, m);
        }
      } else {
        dropdown.addOption("", t2("ollamaNoModels"));
      }
      dropdown.setValue(plugin.settings.ollamaModel || "");
      dropdown.onChange(async (value) => {
        plugin.settings.ollamaModel = value;
        await plugin.saveSettings();
      });
    });
    modelSetting.addButton((btn) => btn.setButtonText(t2("ollamaRefreshModels")).setCta().onClick(async () => {
      btn.setDisabled(true);
      btn.setButtonText(t2("ollamaRefreshing"));
      const models = await fetchOllamaModels(plugin.settings.ollamaEndpoint);
      plugin.settings.ollamaAvailableModels = models;
      await plugin.saveSettings();
      if (dropdownComp) {
        dropdownComp.selectEl.empty();
        if (models.length > 0) {
          for (const m of models) {
            dropdownComp.addOption(m, m);
          }
          if (!models.includes(plugin.settings.ollamaModel)) {
            plugin.settings.ollamaModel = models[0];
            await plugin.saveSettings();
          }
          dropdownComp.setValue(plugin.settings.ollamaModel);
        } else {
          dropdownComp.addOption("", t2("ollamaNoModels"));
          dropdownComp.setValue("");
          new import_obsidian18.Notice(t2("ollamaNoModels"));
        }
      }
      btn.setDisabled(false);
      btn.setButtonText(t2("ollamaRefreshModels"));
      new import_obsidian18.Notice(t2("ollamaModelsFound").replace("{n}", String(models.length)));
    }));
    contentEl.createEl("h3", { text: t2("ocrModel") });
    let ocrDropdownComp = null;
    const ocrModelSetting = new import_obsidian18.Setting(contentEl).setName(t2("ocrModel")).setDesc(t2("ocrModelDesc")).addDropdown((dropdown) => {
      ocrDropdownComp = dropdown;
      const models = plugin.settings.ollamaAvailableModels || [];
      if (models.length > 0) {
        for (const m of models) {
          dropdown.addOption(m, m);
        }
      } else {
        dropdown.addOption("", t2("ollamaNoModels"));
      }
      dropdown.setValue(plugin.settings.ocrModel || "");
      dropdown.onChange(async (value) => {
        plugin.settings.ocrModel = value;
        await plugin.saveSettings();
      });
    });
    ocrModelSetting.addButton((btn) => btn.setButtonText(t2("ollamaRefreshModels")).setCta().onClick(async () => {
      btn.setDisabled(true);
      btn.setButtonText(t2("ollamaRefreshing"));
      const models = await fetchOllamaModels(plugin.settings.ollamaEndpoint);
      plugin.settings.ollamaAvailableModels = models;
      await plugin.saveSettings();
      if (ocrDropdownComp) {
        ocrDropdownComp.selectEl.empty();
        if (models.length > 0) {
          for (const m of models) {
            ocrDropdownComp.addOption(m, m);
          }
          if (!models.includes(plugin.settings.ocrModel)) {
            plugin.settings.ocrModel = "";
            await plugin.saveSettings();
          }
          ocrDropdownComp.setValue(plugin.settings.ocrModel);
        } else {
          ocrDropdownComp.addOption("", t2("ollamaNoModels"));
          ocrDropdownComp.setValue("");
          new import_obsidian18.Notice(t2("ollamaNoModels"));
        }
      }
      btn.setDisabled(false);
      btn.setButtonText(t2("ollamaRefreshModels"));
      new import_obsidian18.Notice(t2("ollamaModelsFound").replace("{n}", String(models.length)));
    }));
    contentEl.createEl("h3", { text: t2("citationSettings") });
    contentEl.createEl("h4", { text: t2("citationInlineFormat") });
    new import_obsidian18.Setting(contentEl).setName(t2("citeOneAuthor")).setDesc(t2("citeOneAuthorDesc")).addText((text) => text.setPlaceholder("({author}, {year})").setValue(plugin.settings.citeOneAuthor || "({author}, {year})").onChange(async (v) => {
      plugin.settings.citeOneAuthor = v;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("citeTwoAuthors")).setDesc(t2("citeTwoAuthorsDesc")).addText((text) => text.setPlaceholder("({author1} & {author2}, {year})").setValue(plugin.settings.citeTwoAuthors || "({author1} & {author2}, {year})").onChange(async (v) => {
      plugin.settings.citeTwoAuthors = v;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("citeManyAuthors")).setDesc(t2("citeManyAuthorsDesc")).addText((text) => text.setPlaceholder("({author1} et al., {year})").setValue(plugin.settings.citeManyAuthors || "({author1} et al., {year})").onChange(async (v) => {
      plugin.settings.citeManyAuthors = v;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("authorFormat")).addDropdown((dd) => {
      dd.addOption("apa", t2("authorFormatApa"));
      dd.addOption("last-only", t2("authorFormatLastOnly"));
      dd.addOption("full-first", t2("authorFormatFull"));
      dd.setValue(plugin.settings.authorFormat || "apa");
      dd.onChange(async (v) => {
        plugin.settings.authorFormat = v;
        await plugin.saveSettings();
      });
    });
    new import_obsidian18.Setting(contentEl).setName(t2("etAlToken")).addText((text) => text.setPlaceholder("et al.").setValue(plugin.settings.etAlToken || "et al.").onChange(async (v) => {
      plugin.settings.etAlToken = v;
      await plugin.saveSettings();
    }));
    contentEl.createEl("h4", { text: t2("biblioSettings") });
    new import_obsidian18.Setting(contentEl).setName(t2("biblioPreset")).addDropdown((dd) => {
      dd.addOption("custom", t2("biblioPresetCustom"));
      dd.addOption("apa", t2("biblioPresetAPA"));
      dd.addOption("mla", t2("biblioPresetMLA"));
      dd.addOption("gb7714", t2("biblioPresetGB7714"));
      dd.addOption("vancouver", t2("biblioPresetVancouver"));
      dd.setValue(plugin.settings.biblioPreset || "apa");
      dd.onChange(async (v) => {
        plugin.settings.biblioPreset = v;
        await plugin.saveSettings();
      });
    });
    new import_obsidian18.Setting(contentEl).setName(t2("biblioTemplate")).setDesc(t2("biblioTemplateDesc")).setClass("literature-setting-full-width").addText((text) => text.setPlaceholder("{author} ({year}). {title}. ...").setValue(plugin.settings.biblioTemplate || "").onChange(async (v) => {
      plugin.settings.biblioTemplate = v;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("biblioSort")).addDropdown((dd) => {
      dd.addOption("order", t2("biblioSortOrder"));
      dd.addOption("author", t2("biblioSortAuthor"));
      dd.addOption("year-asc", t2("biblioSortYearAsc"));
      dd.addOption("year-desc", t2("biblioSortYearDesc"));
      dd.setValue(plugin.settings.biblioSort || "order");
      dd.onChange(async (v) => {
        plugin.settings.biblioSort = v;
        await plugin.saveSettings();
      });
    });
    new import_obsidian18.Setting(contentEl).setName(t2("biblioNumbering")).addDropdown((dd) => {
      dd.addOption("none", t2("biblioNumberingNone"));
      dd.addOption("vancouver", t2("biblioNumberingVancouver"));
      dd.addOption("numeric", t2("biblioNumberingNumeric"));
      dd.addOption("citekey", t2("biblioNumberingCitekey"));
      dd.setValue(plugin.settings.biblioNumbering || "none");
      dd.onChange(async (v) => {
        plugin.settings.biblioNumbering = v;
        await plugin.saveSettings();
      });
    });
    new import_obsidian18.Setting(contentEl).setName(t2("biblioAuthorSep")).addText((text) => text.setPlaceholder(", ").setValue(plugin.settings.biblioAuthorSeparator || ", ").onChange(async (v) => {
      plugin.settings.biblioAuthorSeparator = v;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("biblioLastAuthorConn")).addText((text) => text.setPlaceholder(", & ").setValue(plugin.settings.biblioLastAuthorConnector || ", & ").onChange(async (v) => {
      plugin.settings.biblioLastAuthorConnector = v;
      await plugin.saveSettings();
    }));
    new import_obsidian18.Setting(contentEl).setName(t2("biblioMaxAuthors")).addSlider((slider) => slider.setLimits(1, 15, 1).setValue(plugin.settings.biblioMaxAuthors || 6).setDynamicTooltip().onChange(async (v) => {
      plugin.settings.biblioMaxAuthors = v;
      await plugin.saveSettings();
    }));
    contentEl.createEl("h3", { text: t2("groupTitle") });
    new import_obsidian18.Setting(contentEl).setName(t2("groupTitle")).addButton((btn) => btn.setButtonText(t2("manageGroups")).setCta().onClick(() => {
      new GroupModal(this.app, plugin.storage, () => this.onGroupChanged?.()).open();
    }));
    contentEl.createEl("h3", { text: t2("promptsTitle") });
    const renderPrompts = async () => {
      const prompts = await loadOllamaPrompts(this.app);
      const list = contentEl.createDiv("literature-settings-template-list");
      for (const prompt of prompts) {
        const item = list.createDiv("literature-settings-template-item");
        const nameEl = item.createDiv("literature-settings-template-name");
        nameEl.textContent = prompt.name;
        const actions = item.createDiv("literature-settings-template-actions");
        const editBtn = actions.createEl("button", {
          cls: "literature-settings-template-btn",
          text: t2("editPrompt")
        });
        editBtn.addEventListener("click", () => {
          new TemplateEditModal(this.app, prompt.content, async (newContent) => {
            prompt.content = newContent;
            await saveOllamaPrompts(this.app, prompts);
            new import_obsidian18.Notice(t2("templateSaved"));
          }).open();
        });
        const resetBtn = actions.createEl("button", {
          cls: "literature-settings-template-btn literature-settings-template-btn-danger",
          text: t2("resetPrompt")
        });
        resetBtn.addEventListener("click", async () => {
          if (!confirm(t2("resetPromptConfirm"))) return;
          const def = DEFAULT_OLLAMA_PROMPTS.find((p) => p.id === prompt.id);
          if (!def) return;
          prompt.content = def.content;
          await saveOllamaPrompts(this.app, prompts);
          new import_obsidian18.Notice(t2("templateSaved"));
        });
      }
    };
    void renderPrompts();
  }
  onClose() {
    const { contentEl } = this;
    contentEl.empty();
  }
};

// src/view/LiteratureView.ts
var _LiteratureView = class _LiteratureView extends import_obsidian19.ItemView {
  constructor(leaf, app, storage, settings) {
    super(leaf);
    this.searchQuery = "";
    /** Search scope of the toolbar dropdown (session-only, defaults to all fields). */
    this.searchScope = "all";
    /**
     * Group / keyword selection mirrors. The shared store is the source of
     * truth (the docked sidebar view owns the picking UI); these fields are
     * written only by the subscription below and read everywhere else.
     */
    this.selectedGroup = null;
    this.selectedKeyword = null;
    /**
     * Id of the row that should receive focus after a delete (snapshotted
     * from the displayed table BEFORE the async delete). The next render's
     * detail-sync looks it up in the rebuilt list by id, so it survives
     * concurrent rebuilds that happen during the delete's awaits.
     */
    this.pendingFocusId = null;
    /**
     * When set, the next render unconditionally focuses the first row —
     * used by group switches so no previous selection (or a selection made
     * by a concurrent render during the switch's awaits) survives.
     */
    this.forceFirstRowOnNextRender = false;
    this.allLiterature = [];
    this.currentLiterature = null;
    this.selectedIds = /* @__PURE__ */ new Set();
    this.tableHeight = 40;
    this.miscPanelWidth = 200;
    this.detailFontSize = 14;
    this.listFontSize = 14;
    this.showRightPanel = true;
    this.toolbar = null;
    this.table = null;
    this.detailLeft = null;
    this.detail = null;
    /** Unsubscribes from the shared group / keyword selection (see onOpen). */
    this.unsubscribeSelection = null;
    /**
     * Attachment status shown in the current table render. Rendered
     * immediately (possibly stale); the background matcher refreshes it and
     * updates only the changed rows via LiteratureTable.updateAttachmentCell.
     */
    this.attachmentStatus = null;
    /** Guards concurrent background matches — only the newest result is applied. */
    this.attachmentMatchToken = 0;
    /** Guards the background group-index build against re-entry. */
    this.groupIndexBuilding = false;
    this.onFileModified = null;
    this._sortClickHandler = null;
    /**
     * Entry ids this view wrote itself (star clicks) → timestamp. The vault
     * 'modify' event a write produces is then ignored, because the storage
     * entry and the row already show the new value: re-rendering here would
     * flash the loading skeleton on every click.
     */
    this.selfWrites = /* @__PURE__ */ new Map();
    /**
     * Entries of the currently selected group: the pseudo "New / Modified"
     * group or a real group (effective keywords). Returns [] for a missing
     * group. Caller must check selectedGroup first.
     */
    /** Monotonic token for renderLiteratureList; stale async renders bail out. */
    this.listRenderSeq = 0;
    this.app = app;
    this.storage = storage;
    this.settings = settings;
    this.t = (key) => t(this.app, key);
    const actionContext = {
      app: this.app,
      storage: this.storage,
      settings: this.settings,
      t: this.t
    };
    this.actionHandler = new LiteratureActions(actionContext);
    this.loadLayout();
    storage.onPdfIndexUpdated(() => {
      if (this.table && this.allLiterature.length > 0) {
        void this.matchAttachments(this.attachmentMatchToken, this.allLiterature);
      }
      if (this.detail && this.currentLiterature) {
        void this.detail.render(this.currentLiterature, this.showRightPanel);
      }
    });
  }
  getViewType() {
    return "literature-view";
  }
  getDisplayText() {
    return this.app.vault.getName() + "/" + this.t("pluginName");
  }
  async onOpen() {
    const snapshot = literatureSelection.getSnapshot();
    this.selectedGroup = snapshot.group;
    this.selectedKeyword = snapshot.keyword;
    this.dropInvalidGroupSelection();
    await this.render();
    this.registerDomEvent(this.containerEl.ownerDocument, "keydown", (e) => this.handleKeyDown(e));
    this.unsubscribeSelection = literatureSelection.subscribe((snapshot2, change) => this.onSelectionChanged(snapshot2, change));
  }
  onSettingsChanged() {
    const oldDetail = this.detailFontSize;
    const oldList = this.listFontSize;
    this.detailFontSize = this.settings.detailFontSize || 14;
    this.listFontSize = this.settings.listFontSize || 14;
    if (this.detailFontSize !== oldDetail || this.listFontSize !== oldList) {
      this.renderLiteratureList();
    }
  }
  async onClose() {
    this.unsubscribeSelection?.();
    this.unsubscribeSelection = null;
    if (this.onFileModified) {
      this.app.vault.off("modify", this.onFileModified);
    }
    const thead = this.containerEl?.querySelector("thead");
    if (thead && this._sortClickHandler) {
      thead.removeEventListener("click", this._sortClickHandler);
    }
    await layoutSettings.mergeFromSettings(this.settings);
  }
  loadLayout() {
    delete this.settings.sidebarCollapsed;
    this.tableHeight = this.settings.tableHeight || 40;
    this.miscPanelWidth = this.settings.miscPanelWidth || 200;
    this.detailFontSize = this.settings.detailFontSize || 14;
    this.listFontSize = this.settings.listFontSize || 14;
    this.showRightPanel = this.settings.showRightPanel ?? true;
  }
  async saveLayout(key, value) {
    this.settings[key] = value;
    if (key === "detailFontSize") {
      this.detailFontSize = value;
    } else if (key === "listFontSize") {
      this.listFontSize = value;
    } else if (key === "tableHeight") {
      this.tableHeight = value;
    } else if (key === "miscPanelWidth") {
      this.miscPanelWidth = value;
    } else if (key === "showRightPanel") {
      this.showRightPanel = value;
    }
    if (key === "detailFontSize" || key === "listFontSize") {
      await settingsFile.save(this.settings);
    } else {
      await layoutSettings.set(key, value);
    }
  }
  async render() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.innerHTML = `
            <div class="literature-view">
                <div class="literature-toolbar" id="toolbar-container"></div>
                <div class="literature-content">
                    <div class="literature-main">
                        <div class="literature-table-container" id="table-container"></div>
                        <div class="literature-splitter" id="table-splitter"></div>
                        <div class="literature-detail" id="detail-container">
                            <div class="literature-detail-split">
                                <div class="literature-detail-left" id="detail-left-container"></div>
                                <div class="literature-detail-splitter" id="detail-splitter"></div>
                                <div class="literature-detail-right" id="detail-right-container"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    const context = {
      app: this.app,
      storage: this.storage,
      settings: this.settings,
      t: this.t
    };
    const toolbarContainer = containerEl.querySelector("#toolbar-container");
    const tableContainer = containerEl.querySelector("#table-container");
    const detailLeftContainer = containerEl.querySelector("#detail-left-container");
    const detailRightContainer = containerEl.querySelector("#detail-right-container");
    this.toolbar = new LiteratureToolbar(context, toolbarContainer, {
      onSearch: (query) => this.handleSearch(query),
      onSearchExecute: () => this.executeSearch(),
      onSearchScopeChange: (scope) => this.handleSearchScopeChange(scope),
      onOpenSettings: () => this.openSettingsModal(),
      onImport: async () => {
        await this.refreshAfterEntryChange();
      },
      onNew: async () => {
        await this.refreshAfterEntryChange();
      },
      onPubMedQuery: () => {
        new PubMedModal(this.app, this.storage, () => {
          this.refreshAfterEntryChange();
        }, this.settings.pubmedApiKey || "").open();
      }
    });
    this.toolbar.render();
    this.table = new LiteratureTable(context, tableContainer, {
      onLiteratureSelect: (lit) => this.handleLiteratureSelect(lit),
      onSelectionChange: (ids) => this.selectedIds = ids,
      onLiteratureAction: (action, lit, extra) => this.handleLiteratureAction(action, lit, extra),
      onColumnWidthsChange: (columnWidths) => this.saveLayout("columnWidths", columnWidths)
    });
    this.detailLeft = new LiteratureDetails(context, detailLeftContainer, {
      onLiteratureAction: (action, lit, extra) => this.handleLiteratureAction(action, lit, extra)
    });
    this.detail = new LiteratureMisc(context, detailRightContainer, {
      onLiteratureAction: (action, lit, extra) => this.handleLiteratureAction(action, lit, extra)
    });
    this.bindTableSplitter();
    this.bindDetailSplitter();
    this.bindFileModifiedListener();
    await this.renderLiteratureList();
  }
  bindTableSplitter() {
    const splitter = this.containerEl.querySelector("#table-splitter");
    const tableContainer = this.containerEl.querySelector("#table-container");
    const main = this.containerEl.querySelector(".literature-main");
    let isDragging = false;
    splitter?.addEventListener("mousedown", (e) => {
      isDragging = true;
      e.preventDefault();
      const onMouseMove = (e2) => {
        if (!isDragging) return;
        const rect = main.getBoundingClientRect();
        const y = e2.clientY - rect.top;
        const height = rect.height;
        const splitterHeight = 6;
        let tableHeight = y - splitterHeight / 2;
        tableHeight = Math.max(100, Math.min(height - 100, tableHeight));
        tableContainer.style.height = `${tableHeight}px`;
      };
      const onMouseUp = () => {
        isDragging = false;
        const tc = tableContainer;
        const m = main;
        if (tc && m) {
          const percentage = tc.offsetHeight / m.offsetHeight * 100;
          this.tableHeight = Math.round(percentage);
          this.saveLayout("tableHeight", this.tableHeight).catch(console.error);
        }
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      };
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    });
  }
  bindDetailSplitter() {
    const splitter = this.containerEl.querySelector("#detail-splitter");
    const left = this.containerEl.querySelector("#detail-left-container");
    const right = this.containerEl.querySelector("#detail-right-container");
    const split = this.containerEl.querySelector(".literature-detail-split");
    if (!splitter || !left || !right || !split) return;
    let isDragging = false;
    let startX = 0;
    let startRightWidth = 0;
    let containerWidth = 0;
    const MIN_WIDTH = 150;
    const applyInitialLayout = () => {
      if (split.offsetWidth > 0) {
        containerWidth = split.offsetWidth;
        const rightWidth = Math.min(this.miscPanelWidth, containerWidth - MIN_WIDTH - 6);
        right.style.flex = `0 0 ${rightWidth}px`;
        right.style.minWidth = `${MIN_WIDTH}px`;
        left.style.flex = "1 1 auto";
        left.style.minWidth = `${MIN_WIDTH}px`;
        left.style.width = "";
      }
    };
    applyInitialLayout();
    const resizeObserver = new ResizeObserver(() => {
      if (!isDragging && split.offsetWidth > 0) {
        containerWidth = split.offsetWidth;
        const currentRightWidth = right.getBoundingClientRect().width;
        const maxRight = containerWidth - MIN_WIDTH - 6;
        if (currentRightWidth > maxRight) {
          right.style.flex = `0 0 ${maxRight}px`;
        }
      }
    });
    resizeObserver.observe(split);
    splitter.addEventListener("mousedown", (e) => {
      isDragging = true;
      e.preventDefault();
      startX = e.clientX;
      startRightWidth = right.getBoundingClientRect().width;
      containerWidth = split.getBoundingClientRect().width;
      document.body.style.cursor = "ew-resize";
      document.body.style.userSelect = "none";
      const onMouseMove = (ev) => {
        if (!isDragging) return;
        const deltaX = startX - ev.clientX;
        let newRightWidth = startRightWidth + deltaX;
        newRightWidth = Math.max(MIN_WIDTH, Math.min(containerWidth - MIN_WIDTH - 6, newRightWidth));
        right.style.flex = `0 0 ${newRightWidth}px`;
      };
      const onMouseUp = () => {
        if (!isDragging) return;
        isDragging = false;
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        const finalRightWidth = Math.round(right.getBoundingClientRect().width);
        this.miscPanelWidth = finalRightWidth;
        this.saveLayout("miscPanelWidth", finalRightWidth).catch(console.error);
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      };
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    });
  }
  bindFileModifiedListener() {
    if (this.onFileModified) {
      this.app.vault.off("modify", this.onFileModified);
    }
    this.onFileModified = async (file) => {
      if (!file.path?.endsWith(".md")) return;
      if (!file.path.startsWith(this.storage.paths.entries + "/")) return;
      const id = file.name?.replace(/\.md$/, "");
      if (id && this.isRecentSelfWrite(id)) return;
      await this.storage.handleEntryModified(file);
      this.renderLiteratureList();
      if (id && this.currentLiterature?.id === id) {
        const updated = this.storage.getLiteratureById(id);
        if (updated) {
          this.currentLiterature = updated;
          this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
          this.detail?.render(this.currentLiterature, this.showRightPanel);
        }
      }
    };
    this.app.vault.on("modify", this.onFileModified);
  }
  /** Remember a write this view is about to make to an entry file. */
  markSelfWrite(id) {
    const now = Date.now();
    for (const [key, at] of this.selfWrites) {
      if (now - at > _LiteratureView.SELF_WRITE_WINDOW_MS) this.selfWrites.delete(key);
    }
    this.selfWrites.set(id, now);
  }
  /**
   * True while the given entry was written by this view moments ago.
   * Stale markers (a watcher event that never arrived) are dropped so a
   * later external edit of the same file still refreshes the list.
   */
  isRecentSelfWrite(id) {
    const at = this.selfWrites.get(id);
    if (at === void 0) return false;
    if (Date.now() - at < _LiteratureView.SELF_WRITE_WINDOW_MS) return true;
    this.selfWrites.delete(id);
    return false;
  }
  /**
   * Document-level key handling for the panel.
   *
   * Obsidian listens for Escape on `window` and — unless the event has
   * already been default-prevented — activates the most recently used
   * "navigation" leaf. That is how a static ItemView hands focus back to the
   * last note/PDF tab, and why Escape inside this panel used to jump to
   * another tab. A document listener runs before the window listener
   * (document bubbles before window), so claiming the key here keeps Escape
   * inside the panel.
   */
  handleKeyDown(e) {
    if (!this.ownsKeyboardEvent(e)) return;
    if (e.key === "Escape") {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (this.hasOpenOverlay()) return;
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "a") {
      if (this.hasOpenOverlay() || this.isTextEntryTarget(e.target)) return;
      e.preventDefault();
      this.toggleSelectAll();
    }
  }
  /**
   * Whether a document-level key press was aimed at this panel. Focus inside
   * the panel is the primary signal; when nothing is focused (e.g. the user
   * clicked the detail text) the active tab decides. Without this guard the
   * keys would also be hijacked from a note editor or another tab.
   */
  ownsKeyboardEvent(e) {
    const doc = this.containerEl.ownerDocument;
    const active = doc.activeElement;
    if (active && this.containerEl.contains(active)) return true;
    const nothingFocused = !active || active === doc.body || active === doc.documentElement;
    if (!nothingFocused) return false;
    return this.app.workspace.getActiveViewOfType(_LiteratureView) === this;
  }
  /** True while a modal, prompt, suggestion or context menu is on top. */
  hasOpenOverlay() {
    return !!this.containerEl.ownerDocument.querySelector(".modal-container, .prompt, .suggestion-container, .menu");
  }
  /** Text entry targets keep their native keyboard behaviour. */
  isTextEntryTarget(el) {
    if (!el) return false;
    return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
  }
  toggleSelectAll() {
    const ids = this.actionHandler.selectAllInGroup(this.selectedGroup, this.allLiterature, this.storage.getGroups());
    const allSelected = ids.length > 0 && ids.every((id) => this.selectedIds.has(id));
    if (allSelected) {
      this.selectedIds.clear();
    } else {
      this.selectedIds = new Set(ids);
    }
    this.table?.updateSelection(this.selectedIds);
  }
  handleSearch(query) {
    this.searchQuery = query;
  }
  async executeSearch() {
    await this.renderLiteratureList();
  }
  /**
   * Scope dropdown changed. Scope is session-only (not persisted). When a
   * query is already active, re-run it under the new scope immediately.
   */
  async handleSearchScopeChange(scope) {
    this.searchScope = scope;
    if (this.searchQuery?.trim()) {
      await this.renderLiteratureList();
    }
  }
  /** Open the toolbar settings modal (⚙️). */
  openSettingsModal() {
    const plugin = this.app.plugins?.plugins?.["obsidian-literature"];
    if (!plugin) {
      new import_obsidian19.Notice(this.t("pluginNotFound"));
      return;
    }
    new SettingsModal(this.app, plugin, () => literatureSelection.notifyGroupsChanged()).open();
  }
  /**
   * Re-render after entries were added (import / new / PubMed). The storage
   * layer maintains group/search caches incrementally per entry, so the
   * first render already reflects the change — no full group-index rebuild
   * (rg per group) and no full search re-run is needed here.
   */
  async refreshAfterEntryChange() {
    await this.renderLiteratureList();
  }
  /** Query used for detail highlighting. */
  getHighlightQuery() {
    return this.searchQuery;
  }
  /**
   * Group / keyword picked in the docked sidebar (or inherited from another
   * tab): mirror it into this view and re-render.
   */
  onSelectionChanged(snapshot, change) {
    if (change.entriesChanged && !change.groupChanged && !change.keywordChanged && !change.groupsChanged) {
      return;
    }
    this.selectedGroup = snapshot.group;
    this.selectedKeyword = snapshot.keyword;
    if (change.groupChanged) {
      this.forceFirstRowOnNextRender = true;
      this.currentLiterature = null;
      this.pendingFocusId = null;
      this.table?.setCurrentLiterature(null);
    }
    this.refreshGroups();
  }
  /**
   * Shared refresh after any group change (create / edit / delete), from the
   * sidebar, the manage dialog or the settings tab.
   */
  refreshGroups() {
    this.dropInvalidGroupSelection();
    if (this.storage.isGroupIndexStale() && this.groupIndexBuilding) {
      void this.storage.ensureGroupIndexReady().then(() => {
        if (this.containerEl?.isConnected) void this.renderLiteratureList();
      });
    }
    void this.renderLiteratureList();
  }
  /**
   * Deleting a group also deletes its sub-groups, so the selection can be
   * gone even when it no longer matches the deleted group itself. Validating
   * against the group list covers every entry point instead.
   */
  dropInvalidGroupSelection() {
    if (this.selectedGroup === null) return;
    if (this.selectedGroup === NEW_MODIFIED_GROUP_ID) return;
    if (this.storage.getGroups().some((g) => g.id === this.selectedGroup)) return;
    this.selectedGroup = null;
    this.selectedKeyword = null;
    literatureSelection.setGroup(null);
  }
  handleLiteratureSelect(lit) {
    this.currentLiterature = lit;
    this.table?.updateSelection(this.selectedIds);
    this.table?.setCurrentLiterature(lit);
    this.detailLeft?.render(lit, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
    this.detail?.render(lit, this.showRightPanel);
  }
  /**
   * Delete one entry and point the panel at its neighbour.
   *
   * The adjacent displayed row is snapshotted BEFORE the async delete: the
   * view list can be rebuilt by concurrent renders during the confirm modal
   * or the storage operations, so reading it afterwards may miss the deleted
   * row entirely. Returns true when the entry was actually removed (the
   * caller decides whether to re-render).
   *
   * Shared by the detail-panel delete and the row context menu, which differ
   * only in whether the deleted id is pruned from the multi-selection.
   */
  async deleteEntryAndRefocus(lit) {
    const adjSnapshot = this.table?.getAdjacentEntry(/* @__PURE__ */ new Set([lit.id])) ?? null;
    const deleted = await this.actionHandler.deleteCurrentLiterature(lit);
    if (!deleted) return false;
    if (adjSnapshot) {
      this.currentLiterature = adjSnapshot;
      this.pendingFocusId = adjSnapshot.id;
      this.table?.setCurrentLiterature(adjSnapshot);
    }
    return true;
  }
  async handleLiteratureAction(action, lit, extra) {
    switch (action) {
      case "adjustFontSize":
        if (extra && typeof extra.size === "number") {
          this.detailFontSize = extra.size;
          if (extra.persist) {
            await this.saveLayout("detailFontSize", extra.size);
          }
        }
        break;
      case "openNote":
        await this.actionHandler.openNote(lit, extra?.path);
        break;
      case "openNoteMenu":
        await this.actionHandler.openNoteMenu(lit, extra);
        break;
      case "openDataFolder":
        await this.actionHandler.openDataFolder(lit);
        break;
      case "edit":
        await this.actionHandler.editLiterature(lit);
        break;
      case "setRank":
        if (typeof extra === "number") {
          this.markSelfWrite(lit.id);
          await this.storage.setRank(lit.id, extra);
        }
        break;
      case "delete":
        if (await this.deleteEntryAndRefocus(lit)) {
          this.renderLiteratureList();
        }
        break;
      case "deleteThis":
        if (await this.deleteEntryAndRefocus(lit)) {
          this.selectedIds.delete(lit.id);
          this.renderLiteratureList();
        }
        break;
      case "refreshDetail":
        this.detailLeft?.render(lit, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
        this.detail?.render(lit, this.showRightPanel);
        break;
      case "selectAll":
        this.toggleSelectAll();
        break;
      case "batchDelete":
        const batchDelIds = new Set(this.selectedIds);
        const adjBatchSnapshot = this.table?.getAdjacentEntry(batchDelIds) ?? null;
        const batchDeleted = await this.actionHandler.batchDelete(this.selectedIds);
        if (batchDeleted) {
          this.selectedIds.clear();
          if (adjBatchSnapshot) {
            this.currentLiterature = adjBatchSnapshot;
            this.pendingFocusId = adjBatchSnapshot.id;
            this.table?.setCurrentLiterature(adjBatchSnapshot);
          }
          this.renderLiteratureList();
        }
        break;
      case "deleteSelection": {
        const ids = this.selectedIds.size > 0 ? new Set(this.selectedIds) : this.currentLiterature ? /* @__PURE__ */ new Set([this.currentLiterature.id]) : /* @__PURE__ */ new Set();
        if (ids.size === 0) break;
        const adjKeySnapshot = this.table?.getAdjacentEntry(ids) ?? null;
        const keyDeleted = await this.actionHandler.deleteSelection(ids);
        if (keyDeleted) {
          this.selectedIds.clear();
          if (adjKeySnapshot) {
            this.currentLiterature = adjKeySnapshot;
            this.pendingFocusId = adjKeySnapshot.id;
            this.table?.setCurrentLiterature(adjKeySnapshot);
          }
          await this.renderLiteratureList();
        }
        this.table?.focusPanel();
        break;
      }
      case "batchGenerateGraph":
        await this.actionHandler.batchGenerateGraph(this.selectedIds);
        break;
      case "batchExportPdfs":
        await this.actionHandler.batchExportPdfs(new Set(this.selectedIds));
        break;
      case "exportToVault":
        await this.actionHandler.exportToVault(new Set(this.selectedIds));
        break;
      case "aiAnalyzeSection":
        if (extra?.sectionId && extra?.pdfFileName) {
          await this.actionHandler.aiAnalyzeSection(lit, extra.sectionId, extra.pdfFileName);
        }
        break;
    }
  }
  /**
   * Background attachment matching: query the storage (O(n) index lookups),
   * then update only the rows whose attachment status changed. A stale
   * token (a newer render happened meanwhile) discards the result.
   */
  async matchAttachments(token, entries) {
    let map;
    try {
      map = await this.storage.getAttachmentMap(entries);
    } catch (e) {
      console.error("Failed to match attachments:", e);
      return;
    }
    if (token !== this.attachmentMatchToken || !this.table) return;
    const prev = this.attachmentStatus;
    this.attachmentStatus = map;
    for (const lit of entries) {
      const cur = map.get(lit.id);
      const old = prev?.get(lit.id);
      if (!old || old.note !== cur?.note || old.pdf !== cur?.pdf || old.data !== cur?.data || old.ocr !== cur?.ocr) {
        this.table.updateAttachmentCell(lit.id, cur ?? { note: false, pdf: false, data: false, ocr: false });
      }
    }
    this.table.refreshAttachmentFilter();
  }
  async getSelectedGroupEntries() {
    if (this.selectedGroup === NEW_MODIFIED_GROUP_ID) {
      return this.storage.getSessionModifiedEntries();
    }
    const group = this.selectedGroup ? this.storage.getEffectiveGroup(this.selectedGroup) : null;
    return group ? this.storage.searchGroupEntries(group) : [];
  }
  async renderLiteratureList() {
    const containerEl = this.containerEl;
    const tbody = containerEl.querySelector("#literature-table-body");
    const renderSeq = ++this.listRenderSeq;
    const tableWrapper = containerEl.querySelector(".literature-table-wrapper");
    const preservedScrollTop = tableWrapper?.scrollTop ?? 0;
    if (tbody) {
      tbody.innerHTML = `
                <tr class="literature-loading-row">
                    <td colspan="7">
                        <div style="padding: 20px;">
                            <div class="literature-skeleton" style="height: 20px; width: 30%; margin-bottom: 8px;"></div>
                            <div class="literature-skeleton" style="height: 16px; width: 50%; margin-bottom: 8px;"></div>
                            <div class="literature-skeleton" style="height: 16px; width: 70%;"></div>
                        </div>
                    </td>
                </tr>
            `;
    }
    if (this.storage.isGroupIndexStale() && !this.groupIndexBuilding) {
      this.groupIndexBuilding = true;
      void this.storage.ensureGroupIndexReady().finally(() => {
        this.groupIndexBuilding = false;
      }).then(() => {
        if (this.containerEl?.isConnected) {
          void this.renderLiteratureList();
        }
      });
    }
    let literature = [];
    let totalCount;
    let matchedCount = 0;
    let groupCount = 0;
    const hasQuery = this.searchQuery?.trim().length > 0;
    const scope = this.searchScope;
    const isNoteScope = scope === "notes" || scope === "fulltext";
    const hasGroup = this.selectedGroup !== null;
    if (!hasQuery) {
      if (!this.selectedGroup) {
        await this.storage.loadLatestEntries(200);
        literature = [...this.storage.literature];
      } else {
        literature = await this.getSelectedGroupEntries();
        groupCount = literature.length;
        matchedCount = groupCount;
      }
      await this.storage.ensureEntryMeta();
      totalCount = this.storage.getTotalCount();
    } else if (isNoteScope) {
      const kind = scope === "notes" ? "notes" : "ocr";
      await this.storage.ensureEntryMeta();
      totalCount = this.storage.getTotalCount();
      let results = await this.storage.searchNoteFiles(this.searchQuery, kind);
      if (this.selectedGroup) {
        const groupEntries = await this.getSelectedGroupEntries();
        groupCount = groupEntries.length;
        const groupIds = new Set(groupEntries.map((e) => e.id));
        results = results.filter((e) => groupIds.has(e.id));
      }
      matchedCount = results.length;
      literature = results;
    } else if (!this.selectedGroup) {
      literature = await this.storage.searchLiterature(this.searchQuery, scope);
      matchedCount = literature.length;
      await this.storage.ensureEntryMeta();
      totalCount = this.storage.getTotalCount();
    } else {
      const groupEntries = await this.getSelectedGroupEntries();
      totalCount = this.storage.getTotalCount();
      groupCount = groupEntries.length;
      const queryNode = parseQuery(this.searchQuery);
      literature = queryNode ? groupEntries.filter((l) => evaluateScopedQuery(queryNode, l, scope)) : groupEntries;
      matchedCount = literature.length;
    }
    if (renderSeq !== this.listRenderSeq) return;
    this.allLiterature = literature;
    literatureSelection.setEntries(this.allLiterature);
    if (!isNoteScope && this.selectedKeyword) {
      const filtered = [];
      for (const l of this.allLiterature) {
        if ((l.keywords || []).includes(this.selectedKeyword)) {
          filtered.push(l);
        }
      }
      this.allLiterature = filtered;
    }
    if (this.table && this.allLiterature.length > 0) {
      LiteratureTable.applySortTo(this.allLiterature, this.table.getSortConfig(), this.storage);
    }
    if (this.allLiterature.length === 0) {
      this.pendingFocusId = null;
      this.forceFirstRowOnNextRender = false;
      if (this.currentLiterature !== null) {
        this.currentLiterature = null;
        this.detailLeft?.render(null, this.detailFontSize);
        this.detail?.render(null, this.showRightPanel);
      }
    } else if (this.forceFirstRowOnNextRender) {
      this.forceFirstRowOnNextRender = false;
      this.pendingFocusId = null;
      this.currentLiterature = this.allLiterature[0];
      this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
      this.detail?.render(this.currentLiterature, this.showRightPanel);
    } else {
      const stillInList = this.currentLiterature && this.allLiterature.some((l) => l.id === this.currentLiterature.id);
      if (!stillInList) {
        const pendingTarget = this.pendingFocusId ? this.allLiterature.find((l) => l.id === this.pendingFocusId) ?? null : null;
        if (pendingTarget) {
          this.currentLiterature = pendingTarget;
        } else {
          this.currentLiterature = this.allLiterature[0];
        }
      }
      this.pendingFocusId = null;
      this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
      this.detail?.render(this.currentLiterature, this.showRightPanel);
    }
    if (this.allLiterature.length === 0) {
      if (tbody) {
        const emptyKey = isNoteScope ? scope === "notes" ? "noMatchNotes" : "noMatchOcr" : "noMatchLiterature";
        tbody.innerHTML = `<tr><td colspan="7" class="literature-empty">${this.t(emptyKey)}</td></tr>`;
      }
      const pagination2 = containerEl.querySelector("#literature-pagination");
      if (pagination2) {
        const hasQuery2 = this.searchQuery?.trim().length > 0;
        const hasGroup2 = this.selectedGroup !== null;
        if (isNoteScope) {
          const noteKey = scope === "notes" ? "paginationNoteQuery" : "paginationOcrQuery";
          const groupNoteKey = scope === "notes" ? "paginationGroupNoteQuery" : "paginationGroupOcrQuery";
          const key = hasGroup2 ? groupNoteKey : noteKey;
          const html = this.t(key).replace("{total}", String(totalCount)).replace("{count}", String(groupCount)).replace("{matched}", String(matchedCount));
          pagination2.innerHTML = `<div class="literature-pagination-info">${html}</div>`;
        } else if (hasQuery2 && hasGroup2) {
          pagination2.innerHTML = `<div class="literature-pagination-info">${this.t("paginationGroupQuery").replace("{count}", String(groupCount)).replace("{matched}", String(matchedCount))}</div>`;
        } else if (hasGroup2) {
          pagination2.innerHTML = `<div class="literature-pagination-info">${this.t("paginationGroup").replace("{count}", String(groupCount))}</div>`;
        } else if (hasQuery2) {
          pagination2.innerHTML = `<div class="literature-pagination-info">${this.t("paginationQuery").replace("{total}", String(totalCount)).replace("{matched}", String(matchedCount))}</div>`;
        } else {
          pagination2.innerHTML = totalCount > 0 ? `<div class="literature-pagination-info">${this.t("paginationTotal").replace("{n}", String(totalCount))}</div>` : "";
        }
      }
      return;
    }
    const token = ++this.attachmentMatchToken;
    this.table?.render(this.allLiterature, this.currentLiterature, this.selectedIds, this.listFontSize, this.tableHeight, this.attachmentStatus ?? void 0, preservedScrollTop);
    void this.matchAttachments(token, this.allLiterature);
    const pagination = containerEl.querySelector("#literature-pagination");
    if (pagination) {
      const shownCount = this.allLiterature.length;
      const hasQuery2 = this.searchQuery?.trim().length > 0;
      const hasGroup2 = this.selectedGroup !== null;
      if (isNoteScope) {
        const noteKey = scope === "notes" ? "paginationNoteQuery" : "paginationOcrQuery";
        const groupNoteKey = scope === "notes" ? "paginationGroupNoteQuery" : "paginationGroupOcrQuery";
        const key = hasGroup2 ? groupNoteKey : noteKey;
        const html = this.t(key).replace("{total}", String(totalCount)).replace("{count}", String(groupCount)).replace("{matched}", String(matchedCount));
        pagination.innerHTML = `<div class="literature-pagination-info">${html}</div>`;
      } else if (hasQuery2 && hasGroup2) {
        pagination.innerHTML = `<div class="literature-pagination-info">${this.t("paginationGroupQuery").replace("{count}", String(groupCount)).replace("{matched}", String(matchedCount))}</div>`;
      } else if (hasGroup2) {
        pagination.innerHTML = `<div class="literature-pagination-info">${this.t("paginationGroup").replace("{count}", String(groupCount))}</div>`;
      } else if (hasQuery2) {
        pagination.innerHTML = `<div class="literature-pagination-info">${this.t("paginationQuery").replace("{total}", String(totalCount)).replace("{matched}", String(matchedCount))}</div>`;
      } else {
        pagination.innerHTML = `<div class="literature-pagination-info">${this.t("paginationLatest").replace("{total}", String(totalCount)).replace("{shown}", String(shownCount))}</div>`;
      }
    }
    if (this.allLiterature.length > 0 && !this.currentLiterature) {
      this.currentLiterature = this.allLiterature[0];
      this.table?.setCurrentLiterature(this.currentLiterature);
      this.detailLeft?.render(this.currentLiterature, this.detailFontSize, this.getHighlightQuery(), this.selectedGroup, this.selectedKeyword);
      this.detail?.render(this.currentLiterature, this.showRightPanel);
    }
  }
};
_LiteratureView.SELF_WRITE_WINDOW_MS = 2e3;
var LiteratureView = _LiteratureView;

// src/view/LiteratureSidebarView.ts
var import_obsidian21 = require("obsidian");

// src/view/LiteratureSidebar.ts
var import_obsidian20 = require("obsidian");
var LiteratureSidebar = class extends BaseComponent {
  constructor(context, container, callbacks) {
    super(context, container);
    this.expandState = /* @__PURE__ */ new Set();
    this.currentSelectedGroup = null;
    this.callbacks = callbacks;
  }
  async render(selectedGroup, selectedKeyword, entries) {
    const { t: t2 } = this.context;
    const groupTitle = t2("groupTitle");
    const keywordTitle = t2("detailKeywords");
    this.container.className = "literature-sidebar";
    this.container.innerHTML = `
            <div class="literature-section">
                <div class="literature-section-title">${groupTitle}</div>
                <div class="literature-group-list" id="literature-group-list"></div>
            </div>
            <hr/>
            <div class="literature-section">
                <div class="literature-section-title">${keywordTitle}</div>
                <div class="literature-keyword-list" id="literature-keyword-list"></div>
            </div>
        `;
    this.renderGroups(selectedGroup);
    await this.renderKeywords(selectedKeyword, entries);
  }
  renderGroups(selectedGroup) {
    this.currentSelectedGroup = selectedGroup;
    const { t: t2, storage } = this.context;
    const groupList = this.container.querySelector("#literature-group-list");
    if (!groupList) return;
    groupList.innerHTML = "";
    const allItem = document.createElement("div");
    allItem.className = "literature-group-item" + (selectedGroup === null ? " active" : "");
    const label = document.createElement("span");
    label.className = "literature-group-label";
    label.textContent = t2("allLiterature");
    allItem.appendChild(label);
    allItem.addEventListener("click", () => {
      this.callbacks.onGroupSelect?.(null);
    });
    allItem.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const menu = new import_obsidian20.Menu();
      menu.addItem((menuItem) => menuItem.setTitle(t2("manageGroups")).setIcon("settings").onClick(() => this.callbacks.onManageGroups?.()));
      menu.showAtPosition({ x: e.clientX, y: e.clientY });
    });
    groupList.appendChild(allItem);
    const modifiedItem = document.createElement("div");
    modifiedItem.className = "literature-group-item" + (selectedGroup === NEW_MODIFIED_GROUP_ID ? " active" : "");
    const modifiedDot = document.createElement("span");
    modifiedDot.className = "literature-group-dot";
    modifiedDot.style.backgroundColor = "#F59E0B";
    modifiedItem.appendChild(modifiedDot);
    const modifiedLabel = document.createElement("span");
    modifiedLabel.className = "literature-group-label";
    modifiedLabel.textContent = t2("newModifiedLiterature");
    modifiedItem.appendChild(modifiedLabel);
    modifiedItem.addEventListener("click", () => {
      this.callbacks.onGroupSelect?.(NEW_MODIFIED_GROUP_ID);
    });
    modifiedItem.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const menu = new import_obsidian20.Menu();
      menu.addItem((menuItem) => menuItem.setTitle(t2("manageGroups")).setIcon("settings").onClick(() => this.callbacks.onManageGroups?.()));
      menu.showAtPosition({ x: e.clientX, y: e.clientY });
    });
    groupList.appendChild(modifiedItem);
    const allGroups = storage.getGroups();
    const topGroups = allGroups.filter((g) => !g.parentId);
    for (const group of topGroups) {
      this.renderGroupItem(groupList, group, selectedGroup, allGroups);
    }
  }
  renderGroupItem(container, group, selectedGroup, allGroups, isChild = false) {
    const { t: t2 } = this.context;
    const isExpanded = this.expandState.has(group.id);
    const children = allGroups.filter((g) => g.parentId === group.id);
    const hasChildren = children.length > 0;
    const item = document.createElement("div");
    item.className = "literature-group-item" + (selectedGroup === group.id ? " active" : "") + (isChild ? " literature-sub-group" : "");
    const dot = document.createElement("span");
    dot.className = "literature-group-dot";
    dot.style.backgroundColor = group.color;
    item.appendChild(dot);
    const label = document.createElement("span");
    label.className = "literature-group-label";
    label.textContent = group.name;
    item.appendChild(label);
    if (hasChildren) {
      const arrow = document.createElement("span");
      arrow.className = "literature-group-arrow" + (isExpanded ? " expanded" : " collapsed");
      arrow.textContent = isExpanded ? "\u25BC" : "\u25B6";
      arrow.style.color = group.color;
      arrow.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleExpand(group.id);
      });
      item.appendChild(arrow);
    }
    item.addEventListener("click", (e) => {
      if (e.target.classList.contains("literature-group-arrow")) return;
      if (selectedGroup !== group.id) {
        this.callbacks.onGroupSelect?.(group.id);
      }
    });
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const menu = new import_obsidian20.Menu();
      if (!isChild) {
        menu.addItem((menuItem) => menuItem.setTitle(t2("addSubGroup")).setIcon("plus").onClick(() => this.callbacks.onAddSubGroup?.(group)));
      }
      menu.addItem((menuItem) => menuItem.setTitle(t2("editGroup")).setIcon("pencil").onClick(() => this.callbacks.onEditGroup?.(group)));
      menu.addItem((menuItem) => menuItem.setTitle(t2("deleteGroup")).setIcon("trash").setWarning(true).onClick(() => this.callbacks.onDeleteGroup?.(group)));
      menu.showAtPosition({ x: e.clientX, y: e.clientY });
    });
    container.appendChild(item);
    if (hasChildren && isExpanded) {
      for (const child of children) {
        this.renderGroupItem(container, child, selectedGroup, allGroups, true);
      }
    }
  }
  /** Toggle expand/collapse for a group and re-render the group list */
  toggleExpand(groupId) {
    if (this.expandState.has(groupId)) {
      this.expandState.delete(groupId);
    } else {
      this.expandState.add(groupId);
    }
    const groupList = this.container.querySelector("#literature-group-list");
    if (!groupList) return;
    this.renderGroups(this.currentSelectedGroup);
  }
  async renderKeywords(selectedKeyword, entries) {
    const { t: t2, storage } = this.context;
    const keywordList = this.container.querySelector("#literature-keyword-list");
    if (!keywordList) return;
    keywordList.innerHTML = "";
    const topKeywords = await storage.getTopKeywords(10, entries);
    const allItem = document.createElement("div");
    allItem.className = "literature-keyword-item" + (selectedKeyword === null ? " active" : "");
    allItem.textContent = t2("allKeywords");
    allItem.setAttribute("data-keyword", "");
    allItem.addEventListener("click", () => {
      this.callbacks.onKeywordSelect?.(null);
    });
    keywordList.appendChild(allItem);
    for (const { keyword, count } of topKeywords) {
      const item = document.createElement("div");
      item.className = "literature-keyword-item" + (selectedKeyword === keyword ? " active" : "");
      const label = document.createElement("span");
      label.className = "literature-keyword-label";
      label.textContent = keyword;
      item.appendChild(label);
      const countSpan = document.createElement("span");
      countSpan.className = "literature-keyword-count";
      countSpan.textContent = String(count);
      item.appendChild(countSpan);
      item.setAttribute("data-keyword", keyword);
      item.addEventListener("click", () => {
        this.callbacks.onKeywordSelect?.(selectedKeyword === keyword ? null : keyword);
      });
      keywordList.appendChild(item);
    }
  }
  /**
   * Update the active keyword highlight without re-rendering the keyword list.
   * Call this after a keyword click to visually mark the selected keyword as active.
   */
  setActiveKeyword(keyword) {
    const keywordList = this.container.querySelector("#literature-keyword-list");
    if (!keywordList) return;
    const items = Array.from(keywordList.querySelectorAll(".literature-keyword-item"));
    for (const item of items) {
      const keywordName = item.getAttribute("data-keyword");
      if (keywordName === "" || keywordName === null) {
        item.className = "literature-keyword-item" + (keyword === null ? " active" : "");
      } else {
        item.className = "literature-keyword-item" + (keywordName === keyword ? " active" : "");
      }
    }
  }
};

// src/view/LiteratureSidebarView.ts
var LITERATURE_SIDEBAR_VIEW_TYPE = "literature-sidebar-view";
var LiteratureSidebarView = class extends import_obsidian21.ItemView {
  constructor(leaf, storage, settings) {
    super(leaf);
    this.storage = storage;
    this.settings = settings;
    this.sidebar = null;
    this.unsubscribe = null;
    /**
     * Serialises keyword renders. `renderKeywords()` clears the list, awaits
     * `getTopKeywords()`, then appends — two overlapping renders would append
     * the list twice.
     */
    this.keywordRenderChain = Promise.resolve();
  }
  getViewType() {
    return LITERATURE_SIDEBAR_VIEW_TYPE;
  }
  getIcon() {
    return "library";
  }
  getDisplayText() {
    return t(this.app, "pluginName");
  }
  async onOpen() {
    const t2 = (key) => t(this.app, key);
    const context = {
      app: this.app,
      storage: this.storage,
      settings: this.settings,
      t: t2
    };
    this.containerEl.addClass("literature-sidebar-view");
    this.containerEl.empty();
    const root = this.containerEl.createDiv();
    this.sidebar = new LiteratureSidebar(context, root, {
      onGroupSelect: (groupId) => literatureSelection.setGroup(groupId),
      onKeywordSelect: (keyword) => literatureSelection.setKeyword(keyword),
      onAddSubGroup: (parentGroup) => openGroupEditor(this.app, this.storage, { defaultParentId: parentGroup.id }, () => this.handleGroupsChanged()),
      onEditGroup: (group) => openGroupEditor(this.app, this.storage, { group }, () => this.handleGroupsChanged()),
      onDeleteGroup: (group) => confirmDeleteGroup(this.app, this.storage, group, () => this.handleGroupsChanged()),
      onManageGroups: () => new GroupModal(this.app, this.storage, () => this.handleGroupsChanged()).open()
    });
    this.unsubscribe = literatureSelection.subscribe((snapshot2, change) => this.onSelectionChanged(snapshot2, change));
    const snapshot = literatureSelection.getSnapshot();
    await this.sidebar.render(snapshot.group, snapshot.keyword, this.keywordSource(snapshot.entries));
  }
  async onClose() {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.sidebar = null;
  }
  onSelectionChanged(snapshot, change) {
    if (change.groupChanged || change.groupsChanged) {
      this.sidebar?.renderGroups(snapshot.group);
    } else if (change.keywordChanged) {
      this.sidebar?.setActiveKeyword(snapshot.keyword);
    }
    if (change.groupChanged || change.groupsChanged || change.entriesChanged) {
      this.refreshKeywords(snapshot);
    }
  }
  /**
   * Group create / rename / delete, from this sidebar or from the settings
   * dialog. Broadcasting is enough: this view re-renders its tree, and every
   * literature tab drops an invalid selection and re-renders.
   */
  handleGroupsChanged() {
    const group = literatureSelection.getSnapshot().group;
    if (group !== null && group !== NEW_MODIFIED_GROUP_ID && !this.storage.getGroups().some((g) => g.id === group)) {
      literatureSelection.setGroup(null);
      return;
    }
    literatureSelection.notifyGroupsChanged();
  }
  refreshKeywords(snapshot) {
    const source = this.keywordSource(snapshot.entries);
    this.keywordRenderChain = this.keywordRenderChain.then(() => this.sidebar?.renderKeywords(snapshot.keyword, source)).then(() => void 0).catch((e) => console.error("Failed to render sidebar keywords:", e));
  }
  /**
   * Keyword panel source: the list a literature tab currently shows, or the
   * loaded entries when no tab is open — otherwise the panel would stay
   * empty. An empty array means "the current selection has no entries" and is
   * kept as such (no fallback).
   */
  keywordSource(entries) {
    if (entries !== null) return entries;
    return this.storage.literature.length > 0 ? this.storage.literature : void 0;
  }
};

// src/settings/pluginSettings.ts
var import_obsidian22 = require("obsidian");
var LiteratureSettingsTab = class extends import_obsidian22.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.t = (key) => t(this.app, key);
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: this.t("pluginName") + " " + this.t("settings") });
    containerEl.createEl("h3", { text: this.t("pubmedApiKeySetting") });
    new import_obsidian22.Setting(containerEl).setName(this.t("pubmedApiKeySetting")).setDesc(this.t("pubmedApiKeyDesc") + " https://www.ncbi.nlm.nih.gov/account/settings/").addText((text) => text.setPlaceholder("your-api-key").setValue(this.plugin.settings.pubmedApiKey || "").onChange(async (value) => {
      this.plugin.settings.pubmedApiKey = value.trim();
      await this.plugin.saveSettings();
    }));
    containerEl.createEl("p", {
      text: this.t("openSettingsDesc"),
      cls: "literature-settings-no-templates"
    });
  }
};

// src/utils/dataview.ts
function registerDataviewIntegration(app, storage) {
  const dataview = app.plugins.plugins.dataview;
  if (!dataview) {
    return;
  }
  dataview.api.registerFromType("literature", async (params) => {
    const allLiterature = storage.getAllLiterature();
    return allLiterature.map((entry) => ({
      ...entry,
      type: "literature",
      file: {
        path: storage.paths.entryFile(entry.year, entry.id),
        name: entry.title
      }
    }));
  });
  dataview.api.registerField("literature", (file) => {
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

// src/utils/CitationSuggest.ts
var import_obsidian23 = require("obsidian");

// src/utils/citation.ts
function formatAuthorList(authors, format, separator, lastConnector, maxAuthors, etAlToken) {
  if (authors.length === 0) return "Unknown";
  const formatted = authors.slice(0, maxAuthors).map((a) => formatAuthorName(a, format));
  if (authors.length > maxAuthors) {
    return formatted.join(separator) + " " + etAlToken;
  }
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return formatted.join(lastConnector);
  const allButLast = formatted.slice(0, -1).join(separator);
  return allButLast + lastConnector + formatted[formatted.length - 1];
}
function formatAuthorName(name, format) {
  const parts = name.split(",").map((s) => s.trim());
  let lastName, firstName;
  if (parts.length >= 2) {
    lastName = parts[0];
    firstName = parts.slice(1).join(" ");
  } else {
    const spaceParts = name.trim().split(/\s+/);
    lastName = spaceParts.pop() || "";
    firstName = spaceParts.join(" ");
  }
  switch (format) {
    case "apa": {
      const initials = firstName.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + ".").join(" ");
      return `${lastName}, ${initials}`;
    }
    case "last-only":
      return lastName;
    case "full-first":
      return `${firstName} ${lastName}`;
    default:
      return `${lastName}, ${firstName}`;
  }
}
function formatInlineCitation(entry, config) {
  const count = entry.authors.length;
  let template;
  if (count === 0) {
    template = config.citeOneAuthor;
  } else if (count === 1) {
    template = config.citeOneAuthor;
  } else if (count === 2) {
    template = config.citeTwoAuthors;
  } else {
    template = config.citeManyAuthors;
  }
  const allAuthors = formatAuthorList(entry.authors, config.authorFormat, ", ", config.biblioLastAuthorConnector, config.biblioMaxAuthors, config.etAlToken);
  const firstAuthor = entry.authors.length > 0 ? formatAuthorName(entry.authors[0], config.authorFormat === "full-first" ? "full-first" : "last-only") : "Unknown";
  const secondAuthor = entry.authors.length >= 2 ? formatAuthorName(entry.authors[1], config.authorFormat === "full-first" ? "full-first" : "last-only") : "";
  let result = template.replace("{author1}", firstAuthor).replace("{author2}", secondAuthor).replace("{author}", allAuthors).replace("{year}", entry.year?.toString() || "n.d.");
  return result;
}
var BIBLIO_PRESETS = {
  apa: `{author} ({year}). {title}. {journal}, {volume}({issue}), {pages}. https://doi.org/{doi}`,
  mla: `{author}. "{title}." {journal}, vol. {volume}, no. {issue}, {year}, pp. {pages}.`,
  gb7714: `{author} [{year}]. {title}[J]. {journal}, {volume}({issue}): {pages}.`,
  vancouver: `{author}. {title}. {journal}. {year};{volume}({issue}):{pages}.`
};
function getEffectiveBiblioTemplate(config) {
  if (config.biblioPreset !== "custom" && BIBLIO_PRESETS[config.biblioPreset]) {
    return BIBLIO_PRESETS[config.biblioPreset];
  }
  return config.biblioTemplate;
}
function renderBiblioTemplate(template, entry, formattedAuthors) {
  let result = template.replace(/{author}/g, formattedAuthors).replace(/{year}/g, entry.year?.toString() || "n.d.").replace(/{title}/g, entry.title).replace(/{journal}/g, entry.journal).replace(/{volume}/g, entry.volume).replace(/{issue}/g, entry.issue).replace(/{pages}/g, entry.pages).replace(/{doi}/g, entry.doi || "").replace(/{pmid}/g, entry.pmid || "").replace(/{citekey}/g, entry.id);
  result = result.replace(/\s*\(\)\s*/g, "").replace(/\(\s*\)/g, "").replace(/,(\s*\.)/g, "$1").replace(/:(\s*\.)/g, ".").replace(/(\w)\.\./g, "$1.").replace(/,?\s*https?:\/\/doi\.org\/?\s*\.?$/g, ".").replace(/\s{2,}/g, " ").replace(/\s+\./g, ".").replace(/,\s*$/, "").trim();
  if (!result.endsWith(".")) result += ".";
  return result;
}
var CITEKEY_RE = /\[@(\d{4}-[^\]]+)\]/g;
function parseCiteKeys(text) {
  const keys = /* @__PURE__ */ new Set();
  let match;
  while ((match = CITEKEY_RE.exec(text)) !== null) {
    const inner = match[1];
    const parts = inner.split(";").map((s) => s.trim()).filter(Boolean);
    for (const p of parts) {
      if (p) keys.add(p);
    }
  }
  return Array.from(keys);
}
var FENCE_SCAN_RE = /\[@(\d{4}-[^\]]*)\]/g;
function scanCitationFences(content) {
  const fences = [];
  FENCE_SCAN_RE.lastIndex = 0;
  let match;
  while ((match = FENCE_SCAN_RE.exec(content)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    const innerStart = start + 2;
    const keys = [];
    let offset = 0;
    for (const part of match[1].split(";")) {
      const trimmed = part.trim();
      if (trimmed) {
        const lead = part.length - part.trimStart().length;
        const keyStart = innerStart + offset + lead;
        keys.push({ key: trimmed, start: keyStart, end: keyStart + trimmed.length });
      }
      offset += part.length + 1;
    }
    fences.push({ start, end, keys });
  }
  return fences;
}
function fenceEndAfterCaret(content, pos) {
  const fence = scanCitationFences(content).find((f) => pos > f.start && pos < f.end);
  return fence ? fence.end : null;
}
function dedupeKeys(keys) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const key of keys) {
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}
var formatFence = (keys) => `[@${keys.join("; ")}]`;
var caretAfter = (fenceStart, keys, count) => fenceStart + 2 + keys.slice(0, count).join("; ").length;
function computeCitationInsert(content, from, to, keys) {
  const newKeys = dedupeKeys(keys);
  if (newKeys.length === 0) return null;
  const bare = formatFence(newKeys);
  if (from !== to) {
    return { from, to: from, text: bare, cursor: from + bare.length };
  }
  const pos = Math.max(0, Math.min(from, content.length));
  const fences = scanCitationFences(content);
  const inside = fences.find((f) => pos > f.start && pos < f.end);
  if (inside) {
    const oldKeys = inside.keys.map((k) => k.key);
    let at = 0;
    inside.keys.forEach((k, i) => {
      if (k.start < pos) at = i + 1;
    });
    const merged = dedupeKeys([...oldKeys.slice(0, at), ...newKeys, ...oldKeys.slice(at)]);
    const head = dedupeKeys([...oldKeys.slice(0, at), ...newKeys]).length;
    return {
      from: inside.start,
      to: inside.end,
      text: formatFence(merged),
      cursor: caretAfter(inside.start, merged, head)
    };
  }
  const prefix = /\[@([^\]\n]*)$/.exec(content.slice(0, pos));
  if (prefix) {
    let start = pos - prefix[0].length;
    const typed = prefix[1].split(";");
    typed.pop();
    let merged = dedupeKeys([...typed.map((s) => s.trim()), ...newKeys]);
    const before = [...fences].filter((f) => f.end <= start).pop();
    if (before && /^[ \t]*$/.test(content.slice(before.end, start))) {
      merged = dedupeKeys([...before.keys.map((k) => k.key), ...merged]);
      start = before.start;
    }
    return {
      from: start,
      to: pos,
      text: formatFence(merged),
      cursor: caretAfter(start, merged, merged.length)
    };
  }
  let lineStart = pos;
  while (lineStart > 0 && /[ \t]/.test(content[lineStart - 1])) lineStart--;
  const prevFence = fences.find((f) => f.end === lineStart);
  let lineEnd = pos;
  while (lineEnd < content.length && /[ \t]/.test(content[lineEnd])) lineEnd++;
  const nextFence = fences.find((f) => f.start === lineEnd);
  if (prevFence && nextFence) {
    const prevKeys = prevFence.keys.map((k) => k.key);
    const merged = dedupeKeys([...prevKeys, ...newKeys, ...nextFence.keys.map((k) => k.key)]);
    const head = dedupeKeys([...prevKeys, ...newKeys]).length;
    return {
      from: prevFence.start,
      to: nextFence.end,
      text: formatFence(merged),
      cursor: caretAfter(prevFence.start, merged, head)
    };
  }
  if (prevFence) {
    const merged = dedupeKeys([...prevFence.keys.map((k) => k.key), ...newKeys]);
    return {
      from: prevFence.start,
      to: prevFence.end,
      text: formatFence(merged),
      cursor: caretAfter(prevFence.start, merged, merged.length)
    };
  }
  if (nextFence) {
    const merged = dedupeKeys([...newKeys, ...nextFence.keys.map((k) => k.key)]);
    return {
      from: nextFence.start,
      to: nextFence.end,
      text: formatFence(merged),
      cursor: caretAfter(nextFence.start, merged, newKeys.length)
    };
  }
  return { from: pos, to: pos, text: bare, cursor: pos + bare.length };
}
function sortEntries(entries, sort, citeOrder) {
  const map = new Map(entries.map((e) => [e.id, e]));
  switch (sort) {
    case "order":
      return citeOrder.map((id) => map.get(id)).filter((e) => !!e);
    case "author":
      return [...entries].sort((a, b) => {
        const aName = a.authors[0]?.toLowerCase() || "";
        const bName = b.authors[0]?.toLowerCase() || "";
        return aName.localeCompare(bName);
      });
    case "year-asc":
      return [...entries].sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
    case "year-desc":
      return [...entries].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    default:
      return entries;
  }
}
var BIBLIO_BLOCK_RE = /<!-- refs: auto -->[\s\S]*?<!-- refs: end -->/;
var BIBLIO_BLOCK_WITH_BLANKS_RE = /\n*<!-- refs: auto -->[\s\S]*?<!-- refs: end -->[ \t]*\n*/;
function generateBiblioBlock(sortedEntries, config, numbering, missingKeys = [], missingLabel = "") {
  const template = getEffectiveBiblioTemplate(config);
  const lines = ["<!-- refs: auto -->", "", "## References", ""];
  sortedEntries.forEach((entry, i) => {
    const authors = formatAuthorList(
      entry.authors,
      config.authorFormat,
      config.biblioAuthorSeparator,
      config.biblioLastAuthorConnector,
      config.biblioMaxAuthors,
      config.etAlToken
    );
    let entryText = renderBiblioTemplate(template, entry, authors);
    switch (numbering) {
      case "none":
        entryText = "  " + entryText;
        break;
      case "vancouver":
        entryText = `[${i + 1}] ${entryText}`;
        break;
      case "numeric":
        entryText = `${i + 1}. ${entryText}`;
        break;
      case "citekey":
        entryText = `[${entry.id}] ${entryText}`;
        break;
    }
    lines.push("");
    lines.push(entryText);
  });
  for (const key of missingKeys) {
    lines.push("");
    lines.push(missingLabel ? `[${key}] ${missingLabel}` : `[${key}]`);
  }
  lines.push("", "<!-- refs: end -->");
  return lines.join("\n");
}
function findBiblioBlock(content) {
  const match = BIBLIO_BLOCK_RE.exec(content);
  if (!match || match.index === void 0) return null;
  return { from: match.index, to: match.index + match[0].length };
}
function planBiblioUpdate(content, block) {
  const existing = findBiblioBlock(content);
  if (existing) {
    if (block !== null) return { from: existing.from, to: existing.to, text: block };
    const del = BIBLIO_BLOCK_WITH_BLANKS_RE.exec(content);
    if (!del || del.index === void 0) {
      return { from: existing.from, to: existing.to, text: "" };
    }
    const from = del.index;
    const to = from + del[0].length;
    const before = content.slice(0, from);
    const after = content.slice(to);
    const text = before.trimEnd() && after.trimStart() ? "\n\n" : "";
    return { from, to, text };
  }
  if (block === null) return { from: content.length, to: content.length, text: "" };
  const lead = content.endsWith("\n") ? "\n" : "\n\n";
  return { from: content.length, to: content.length, text: lead + block };
}
function replaceCitationsInText(text, entryMap, config) {
  const CITE_BLOCK_RE = /\[@([^\]]+)\]/g;
  return text.replace(CITE_BLOCK_RE, (_match, inner) => {
    const keys = inner.split(";").map((s) => s.trim()).filter(Boolean);
    if (keys.length === 1) {
      const entry = entryMap.get(keys[0]);
      return entry ? formatInlineCitation(entry, config) : `[${keys[0]}]`;
    }
    const left = config.bracketLeft;
    const right = config.bracketRight;
    const bodies = keys.map((k) => {
      const entry = entryMap.get(k);
      if (!entry) return `[${k}]`;
      const formatted = formatInlineCitation(entry, config);
      const wrapped = formatted.length >= left.length + right.length && formatted.startsWith(left) && formatted.endsWith(right);
      return wrapped ? formatted.slice(left.length, formatted.length - right.length) : formatted;
    });
    return `${left}${bodies.join("; ")}${right}`;
  });
}

// src/utils/CitationSuggest.ts
var CitationSuggest = class extends import_obsidian23.EditorSuggest {
  constructor(app, storage) {
    super(app);
    this.storage = storage;
    this.limit = 10;
  }
  onTrigger(cursor, editor, file) {
    const lineText = editor.getLine(cursor.line);
    const ch = cursor.ch;
    const textBefore = lineText.substring(0, ch);
    const match = /\[@([^\]]*)$/.exec(textBefore);
    if (!match) return null;
    const inner = match[1];
    const query = inner.slice(inner.lastIndexOf(";") + 1).trim();
    return {
      start: { line: cursor.line, ch: ch - match[0].length },
      end: { line: cursor.line, ch },
      query
    };
  }
  async getSuggestions(context) {
    const query = (context.query || "").toLowerCase().trim();
    const all = this.storage.literature || [];
    if (!query) return all.slice(0, 10);
    return all.filter((entry) => {
      const text = `${entry.id} ${entry.title} ${entry.authors.join(" ")} ${entry.year}`.toLowerCase();
      return text.includes(query);
    }).slice(0, 10);
  }
  renderSuggestion(entry, el) {
    el.createDiv({
      cls: "citation-suggest-item",
      attr: { style: "display: flex; flex-direction: column; gap: 2px; padding: 4px 8px;" }
    });
    const titleEl = el.createDiv({ cls: "citation-suggest-title", attr: { style: "font-weight: 600; font-size: 14px;" } });
    titleEl.textContent = entry.title;
    const metaEl = el.createDiv({ cls: "citation-suggest-meta", attr: { style: "font-size: 12px; color: var(--text-muted);" } });
    metaEl.textContent = `${entry.authors[0] || "Unknown"} (${entry.year || "n.d."}) \u2014 ${entry.id}`;
  }
  selectSuggestion(entry, evt) {
    if (!this.context) return;
    const editor = this.context.editor;
    const { start, end } = this.context;
    const content = editor.getValue();
    const startOffset = editor.posToOffset(start);
    const endOffset = editor.posToOffset(end);
    const plan = computeCitationInsert(content, endOffset, endOffset, [entry.id]);
    if (plan && plan.from <= startOffset && plan.to >= endOffset) {
      editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));
      editor.setCursor(editor.offsetToPos(plan.cursor));
    } else {
      const text = `[@${entry.id}]`;
      editor.replaceRange(text, start, end);
      editor.setCursor(editor.offsetToPos(startOffset + text.length));
    }
    this.close();
  }
};

// src/main.ts
var LiteraturePlugin = class extends import_obsidian24.Plugin {
  constructor() {
    super(...arguments);
    this.settings = {
      ...DEFAULT_PLUGIN_SETTINGS,
      ...DEFAULT_LAYOUT_SETTINGS,
      ...DEFAULT_CITATION_SETTINGS
    };
    this._progressListener = null;
    /** Set while unload is running, so layout changes are not acted on. */
    this.unloading = false;
    /** Pending "did the last literature tab just close?" check. */
    this.sidebarCloseTimer = null;
    /**
     * What the sidebars looked like before a literature tab took the focus,
     * or null while no literature tab holds it. See enterLiteratureFocusMode().
     */
    this.focusMode = null;
  }
  async onload() {
    this.storage = new LiteratureStorage(this.app, this.settings);
    await this.storage.init();
    this.registerEditorSuggest(
      new CitationSuggest(this.app, this.storage)
    );
    layoutSettings.init(this.app, this.storage.getViewsFilePath());
    settingsFile.init(this.app, this.storage.getSettingsFilePath());
    await layoutSettings.load();
    await this.loadSettings();
    this.registerView(
      "literature-view",
      (leaf) => new LiteratureView(leaf, this.app, this.storage, this.settings)
    );
    this.registerView(
      LITERATURE_SIDEBAR_VIEW_TYPE,
      (leaf) => new LiteratureSidebarView(leaf, this.storage, this.settings)
    );
    this.watchPanelLifecycle();
    const openCmd = (id, key) => this.addCommand({ id, name: t(this.app, key), callback: () => this.openLiteratureView() });
    openCmd("open-literature", "openLiterature");
    this.addCommand({
      id: "insert-citation",
      name: t(this.app, "insertCitation"),
      hotkeys: [{ modifiers: ["Ctrl", "Shift"], key: "k" }],
      editorCallback: (editor, _view) => {
        const litView = this.app.workspace.getLeavesOfType("literature-view")[0]?.view;
        const selectedIds = litView?.selectedIds;
        const currentLit = litView?.currentLiterature;
        let citeKeys = null;
        if (selectedIds && selectedIds.size > 0) {
          citeKeys = Array.from(selectedIds);
        } else if (currentLit) {
          citeKeys = [currentLit.id];
        }
        const content = editor.getValue();
        const from = editor.posToOffset(editor.getCursor("from"));
        const to = editor.posToOffset(editor.getCursor("to"));
        if (citeKeys && citeKeys.length > 0) {
          const plan = computeCitationInsert(content, from, to, citeKeys);
          if (!plan) return;
          if (plan.text !== content.slice(plan.from, plan.to)) {
            editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));
          }
          editor.setCursor(editor.offsetToPos(plan.cursor));
        } else {
          let at = from;
          if (from === to) {
            const fenceEnd = fenceEndAfterCaret(content, from);
            if (fenceEnd !== null) at = fenceEnd;
          }
          editor.replaceRange("[@", editor.offsetToPos(at));
          editor.setCursor(editor.offsetToPos(at + 2));
        }
        editor.focus();
      }
    });
    this.addCommand({
      id: "refresh-bibliography",
      name: t(this.app, "refreshBibliography"),
      hotkeys: [{ modifiers: ["Ctrl", "Shift"], key: "b" }],
      editorCallback: async (editor, _view) => {
        const content = editor.getValue();
        if (parseCiteKeys(content).length === 0 && !findBiblioBlock(content)) {
          new import_obsidian24.Notice(t(this.app, "biblioNoKeys"));
          return;
        }
        await this.refreshBiblioBlock(editor, { notify: true });
        new import_obsidian24.Notice(t(this.app, "biblioRefreshed"));
      }
    });
    this.addCommand({
      id: "export-formatted",
      name: t(this.app, "exportFormatted"),
      hotkeys: [{ modifiers: ["Ctrl", "Shift"], key: "e" }],
      editorCallback: async (editor, view) => {
        const content = editor.getValue();
        const keys = parseCiteKeys(content);
        const entryMap = /* @__PURE__ */ new Map();
        const { entries, missing } = await this.resolveCitedEntries(keys);
        for (const entry of entries) {
          entryMap.set(entry.id, entry);
        }
        let output = replaceCitationsInText(content, entryMap, this.settings);
        const newBlock = entries.length > 0 || missing.length > 0 ? generateBiblioBlock(
          sortEntries(entries, this.settings.biblioSort, keys),
          this.settings,
          this.settings.biblioNumbering,
          missing,
          t(this.app, "biblioEntryMissing")
        ) : null;
        const plan = planBiblioUpdate(output, newBlock);
        output = output.slice(0, plan.from) + plan.text + output.slice(plan.to);
        output = output.replace(/<!-- refs: auto -->\n*/g, "").replace(/\n*<!-- refs: end -->/g, "");
        const noteFile = view.file;
        const baseName2 = noteFile?.name.replace(/\.md$/, "") || "export";
        const exportPath = `${baseName2}-formatted.md`;
        if (await this.app.vault.adapter.exists(exportPath)) {
          const confirmed = await new Promise((resolve) => {
            const modal = new ConfirmModal(
              this.app,
              t(this.app, "fileExists").replace("{name}", exportPath),
              () => resolve(true),
              () => resolve(false)
            );
            modal.open();
          });
          if (!confirmed) return;
          await this.app.vault.adapter.write(exportPath, output);
        } else {
          await this.app.vault.create(exportPath, output);
        }
        new import_obsidian24.Notice(t(this.app, "exportComplete") + exportPath);
        const exportedFile = this.app.vault.getAbstractFileByPath(exportPath);
        if (exportedFile) {
          await this.app.workspace.getLeaf("tab").openFile(exportedFile);
        }
      }
    });
    this.addSettingTab(new LiteratureSettingsTab(this.app, this));
    const statusBarEl = this.addStatusBarItem();
    statusBarEl.addClass("literature-progress-bar");
    statusBarEl.style.display = "none";
    const statusLabel = statusBarEl.createSpan({ cls: "literature-progress-label" });
    const statusTrack = statusBarEl.createDiv({ cls: "literature-progress-track" });
    const statusFill = statusTrack.createDiv({ cls: "literature-progress-fill" });
    const onProgress = (p) => {
      if (p.running && p.total > 0) {
        const pct = Math.round(p.current / p.total * 100);
        statusLabel.textContent = `${p.label}: ${p.current}/${p.total}`;
        statusFill.style.width = `${pct}%`;
        statusBarEl.style.display = "flex";
      } else {
        statusBarEl.style.display = "none";
      }
    };
    addProgressListener(onProgress);
    this._progressListener = onProgress;
    this.addRibbonIcon("library", t(this.app, "openLiterature"), () => {
      this.openLiteratureView();
    });
    this.registerEvent(this.app.metadataCache.on("dataview:api-ready", () => {
      registerDataviewIntegration(this.app, this.storage);
    }));
    setTimeout(() => {
      registerDataviewIntegration(this.app, this.storage);
    }, 1e3);
    const literaturePrefix = this.storage.paths.root + "/";
    const onVaultFileChanged = (path2) => {
      if (!path2.startsWith(literaturePrefix)) return;
      this.storage.onVaultFileChanged(path2);
    };
    this.registerEvent(this.app.vault.on("create", (file) => onVaultFileChanged(file.path)));
    this.registerEvent(this.app.vault.on("modify", (file) => onVaultFileChanged(file.path)));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
      onVaultFileChanged(file.path);
      onVaultFileChanged(oldPath);
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => onVaultFileChanged(file.path)));
    let refreshTimeout = null;
    let lastKeysSignature = "";
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        lastKeysSignature = "";
      })
    );
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        const activeView = this.app.workspace.getActiveViewOfType(import_obsidian24.MarkdownView);
        if (!activeView || activeView.file?.path !== file.path) return;
        if (refreshTimeout) clearTimeout(refreshTimeout);
        refreshTimeout = window.setTimeout(async () => {
          refreshTimeout = null;
          try {
            const editor = activeView.editor;
            if (!editor || activeView.file?.path !== file.path) return;
            const content = editor.getValue();
            const keys = parseCiteKeys(content);
            const signature = [...keys].sort().join(",");
            const hasBlock = findBiblioBlock(content) !== null;
            if (signature === lastKeysSignature && hasBlock === keys.length > 0) return;
            lastKeysSignature = signature;
            await this.refreshBiblioBlock(editor);
          } catch (e) {
            console.error("Auto-refresh bibliography failed:", e);
          }
        }, 2e3);
      })
    );
  }
  async loadSettings() {
    const layout = layoutSettings.getAll();
    Object.assign(this.settings, layout);
    const fileResult = await settingsFile.load();
    Object.assign(this.settings, fileResult.settings);
    const saved = await this.loadData();
    if (!fileResult.exists && saved && typeof saved === "object") {
      const migrated = {};
      let hasValue = false;
      for (const key of SETTINGS_KEYS) {
        if (saved[key] !== void 0) {
          migrated[key] = saved[key];
          hasValue = true;
        }
      }
      if (hasValue) {
        await settingsFile.save(Object.assign({}, this.settings, migrated));
        Object.assign(this.settings, migrated);
        await this.saveData({
          pubmedApiKey: saved && typeof saved.pubmedApiKey === "string" ? saved.pubmedApiKey : ""
        });
      }
    }
    if (saved && typeof saved.pubmedApiKey === "string") {
      this.settings.pubmedApiKey = saved.pubmedApiKey;
    }
    Object.assign(this.settings, layout);
  }
  async saveSettings() {
    await layoutSettings.mergeFromSettings(this.settings);
    await settingsFile.save(this.settings);
    await this.saveData({ pubmedApiKey: this.settings.pubmedApiKey || "" });
    if (this.storage) {
      this.storage.settings = this.settings;
      await this.storage.ensureDirectories();
    }
    this.notifyViews();
  }
  notifyViews() {
    this.app.workspace.getLeavesOfType("literature-view").forEach((leaf) => {
      const view = leaf.view;
      if (view && typeof view.onSettingsChanged === "function") {
        view.onSettingsChanged();
      }
    });
  }
  /**
   * Open the literature panel: the main tab plus this window's left sidebar.
   * They are a unit — the sidebar only has something to show while a tab is
   * open — so both entry points (ribbon, command) open both, and closing the
   * last tab closes the sidebar again (see scheduleSidebarCloseCheck).
   */
  openLiteratureView() {
    this.enterLiteratureFocusMode();
    this.openLiteratureSidebar();
    const existing = this.app.workspace.getLeavesOfType("literature-view")[0];
    if (existing) {
      this.app.workspace.revealLeaf(existing);
      return;
    }
    const leaf = this.app.workspace.getLeaf("tab");
    leaf.setViewState({ type: "literature-view" });
    this.app.workspace.revealLeaf(leaf);
  }
  /**
   * Show the group tree / keyword panel in this window's left sidebar, next
   * to Files / Search / Bookmarks.
   */
  openLiteratureSidebar() {
    const existing = this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE)[0];
    if (existing) {
      this.app.workspace.revealLeaf(existing);
      return;
    }
    const leaf = this.app.workspace.getLeftLeaf(false) ?? this.app.workspace.getLeftLeaf(true);
    if (!leaf) return;
    void leaf.setViewState({ type: LITERATURE_SIDEBAR_VIEW_TYPE, active: true });
  }
  /**
   * Focusing a literature tab takes the left sidebar for the panel and gets
   * the right sidebar out of the way; this snapshots what to put back, once
   * per stay in that mode. Must run *before* openLiteratureSidebar(), or the
   * snapshot records our own sidebar as the view to restore.
   */
  enterLiteratureFocusMode() {
    if (this.focusMode) return;
    const { workspace } = this.app;
    this.focusMode = {
      leftLeaf: workspace.getMostRecentLeaf(workspace.leftSplit),
      leftCollapsed: workspace.leftSplit.collapsed,
      rightCollapsed: workspace.rightSplit.collapsed
    };
    if (!this.focusMode.rightCollapsed) workspace.rightSplit.collapse();
  }
  /**
   * Hand the sidebars back the way enterLiteratureFocusMode() found them: the
   * left sidebar tab that was active again (or its collapsed state), and the
   * right sidebar only if it was open before we closed it.
   */
  exitLiteratureFocusMode() {
    const memory = this.focusMode;
    if (!memory) return;
    this.focusMode = null;
    const { workspace } = this.app;
    if (memory.leftCollapsed) {
      workspace.leftSplit.collapse();
    } else if (this.sidebarLeafIsRestorable(memory.leftLeaf)) {
      workspace.setActiveLeaf(memory.leftLeaf, { focus: false });
    } else {
      this.revealFileExplorer(workspace.leftSplit);
    }
    if (!memory.rightCollapsed) workspace.rightSplit.expand();
  }
  /**
   * Whether a remembered left sidebar leaf is still a tab of this window's
   * left sidebar. Closing a sidebar tab while the panel was focused, or
   * moving the leaf to a pop-out window, must not be restored.
   */
  sidebarLeafIsRestorable(leaf) {
    if (!leaf) return false;
    const type = leaf.view?.getViewType();
    if (!type || type === LITERATURE_SIDEBAR_VIEW_TYPE) return false;
    return leaf.getRoot() === this.app.workspace.leftSplit && this.app.workspace.getLeavesOfType(type).includes(leaf);
  }
  /**
   * A literature tab taking the focus switches the left sidebar to the panel
   * and closes the right sidebar; focusing any other file gives the sidebars
   * back. Leaves inside a sidebar are ignored: clicking the panel's own
   * sidebar is not "another file" and must not undo the switch — its tab
   * header instead brings the literature tab forward (watchSidebarTabHeader).
   */
  onActiveLeafChange(leaf) {
    if (this.unloading || !leaf) return;
    const { workspace } = this.app;
    const root = leaf.getRoot();
    if (root === workspace.leftSplit || root === workspace.rightSplit) return;
    if (leaf.view?.getViewType() === "literature-view") {
      this.enterLiteratureFocusMode();
      this.openLiteratureSidebar();
      return;
    }
    this.exitLiteratureFocusMode();
  }
  /**
   * Clicking the panel's own tab header — the library icon next to Files /
   * Search / Bookmarks — brings the literature tab back to the front: that
   * icon is the panel's navigator, so it doubles as "show me the list".
   *
   * The click is read from the DOM because the workspace only reports the
   * resulting leaf activation, not which part of the sidebar was clicked.
   * Reacting to that activation instead would pull the focus — and with it
   * arrow-key navigation — out of the group tree on every group click.
   */
  watchSidebarTabHeader() {
    this.registerDomEvent(document, "click", (evt) => {
      if (this.unloading) return;
      const target = evt.target;
      const header = target?.closest?.(".workspace-tab-header");
      if (!header || !this.isLiteratureSidebarTabHeader(header)) return;
      window.setTimeout(() => this.focusLiteratureTabFromSidebar(), 0);
    }, { capture: true });
  }
  /**
   * Whether a tab header element belongs to the panel's sidebar view.
   * Obsidian tags every view tab header with the view type it holds (its own
   * stylesheet keys off the same attribute), and keeps the element on the
   * leaf as `tabHeaderEl` — matched as well, since that is what the runtime
   * uses even though it is not part of the published typings.
   */
  isLiteratureSidebarTabHeader(header) {
    if (header.getAttribute("data-type") === LITERATURE_SIDEBAR_VIEW_TYPE) return true;
    const el = this.getSidebarLeaf()?.tabHeaderEl;
    return !!el && (el === header || el.contains(header));
  }
  /**
   * Bring the literature tab to the front, the way Obsidian's own tab click
   * does. `revealLeaf()` would only select the tab within its group without
   * making it the active leaf, so the panel could stay in the background.
   */
  focusLiteratureTabFromSidebar() {
    if (this.unloading) return;
    const { workspace } = this.app;
    const sidebarLeaf = this.getSidebarLeaf();
    const root = sidebarLeaf?.getRoot();
    if (!sidebarLeaf || root !== workspace.leftSplit && root !== workspace.rightSplit) return;
    const leaf = workspace.getLeavesOfType("literature-view")[0];
    if (!leaf) {
      this.openLiteratureView();
      return;
    }
    workspace.setActiveLeaf(leaf, { focus: true });
  }
  getSidebarLeaf() {
    return this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE)[0] ?? null;
  }
  /**
   * Keep the panel in sync for the rest of the session: focusing a literature
   * tab takes over the sidebars, focusing any other file hands them back, and
   * whenever the layout changes without a literature tab left, the sidebar
   * goes too.
   *
   * Wired only once the layout is ready — restoring a workspace must not be
   * mistaken for the user closing the tab, and during restore the leaves can
   * still be deferred.
   */
  watchPanelLifecycle() {
    this.app.workspace.onLayoutReady(() => {
      if (this.unloading) return;
      this.scheduleSidebarCloseCheck();
      if (this.app.workspace.getActiveViewOfType(LiteratureView)) {
        this.enterLiteratureFocusMode();
        this.openLiteratureSidebar();
      }
      this.registerEvent(this.app.workspace.on("layout-change", () => this.scheduleSidebarCloseCheck()));
      this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => this.onActiveLeafChange(leaf)));
      this.watchSidebarTabHeader();
    });
  }
  /**
   * Close the sidebar once the last literature tab is gone, and hand the left
   * sidebar back to the file explorer. Without this the sidebar would sit next
   * to Files / Search with nothing to show (it publishes the list of the tab
   * that just closed).
   *
   * Deciding is deferred: a leaf that is being moved to another split or
   * window is briefly missing from the layout, and a workspace being torn
   * down must not trigger a detach.
   */
  scheduleSidebarCloseCheck() {
    if (this.unloading || this.sidebarCloseTimer !== null) return;
    if (this.app.workspace.getLeavesOfType("literature-view").length > 0) return;
    if (this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE).length === 0) return;
    this.sidebarCloseTimer = window.setTimeout(() => {
      this.sidebarCloseTimer = null;
      if (this.unloading) return;
      if (this.app.workspace.getLeavesOfType("literature-view").length > 0) return;
      const leaves = this.app.workspace.getLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE);
      if (leaves.length === 0) return;
      const sidebarRoot = leaves[0].getRoot();
      leaves.forEach((leaf) => leaf.detach());
      this.exitLiteratureFocusMode();
      this.revealFileExplorer(sidebarRoot);
    }, 100);
  }
  /**
   * Switch the sidebar the literature view was docked in to the core file
   * explorer — an existing explorer tab if there is one, otherwise a new one.
   * Called after the literature sidebar leaf is detached, when that sidebar
   * would otherwise be empty.
   */
  revealFileExplorer(sidebarRoot) {
    const { workspace } = this.app;
    const explorer = workspace.getLeavesOfType("file-explorer").find((leaf2) => leaf2.getRoot() === sidebarRoot);
    if (explorer) {
      void workspace.revealLeaf(explorer);
      return;
    }
    if (sidebarRoot !== workspace.leftSplit) return;
    const leaf = workspace.getLeftLeaf(false) ?? workspace.getLeftLeaf(true);
    if (leaf) void leaf.setViewState({ type: "file-explorer", active: true });
  }
  /**
   * Rebuild the auto-managed bibliography block of `editor` from the cite keys
   * found in the note. When the note cites nothing the stale block is removed.
   * Every cited key is accounted for — unresolvable ones become placeholders.
   */
  async refreshBiblioBlock(editor, opts = {}) {
    const content = editor.getValue();
    const keys = parseCiteKeys(content);
    if (keys.length === 0) {
      if (!findBiblioBlock(content)) return;
      const plan2 = planBiblioUpdate(content, null);
      editor.replaceRange(plan2.text, editor.offsetToPos(plan2.from), editor.offsetToPos(plan2.to));
      return;
    }
    const { entries, missing } = await this.resolveCitedEntries(keys);
    const block = generateBiblioBlock(
      sortEntries(entries, this.settings.biblioSort, keys),
      this.settings,
      this.settings.biblioNumbering,
      missing,
      t(this.app, "biblioEntryMissing")
    );
    const latest = editor.getValue();
    if (parseCiteKeys(latest).join("\0") !== keys.join("\0")) return;
    const plan = planBiblioUpdate(latest, block);
    editor.replaceRange(plan.text, editor.offsetToPos(plan.from), editor.offsetToPos(plan.to));
    if (opts.notify && missing.length > 0) {
      new import_obsidian24.Notice(t(this.app, "biblioMissingKeys").replace("{keys}", missing.join(", ")));
    }
  }
  /**
   * Resolve citekeys to LiteratureEntry objects, loading from disk if needed.
   * Keys with no entry are reported separately instead of being dropped.
   */
  async resolveCitedEntries(keys) {
    await this.storage.ensureEntryMeta();
    const entries = [];
    const missing = [];
    let allFiles = null;
    for (const key of keys) {
      let entry = this.storage.getLiteratureById(key);
      if (!entry) {
        entry = await this.storage.reloadEntry(key) ?? void 0;
      }
      if (!entry) {
        if (!allFiles) allFiles = this.app.vault.getFiles();
        const match = allFiles.find(
          (f) => f.path.endsWith(`/${key}.md`) && f.path.startsWith(this.storage.paths.entries)
        );
        if (match) {
          const md = new LiteratureMarkdown(this.app);
          entry = await md.loadLiterature(match.path) ?? void 0;
        }
      }
      if (entry) entries.push(entry);
      else missing.push(key);
    }
    return { entries, missing };
  }
  async onunload() {
    this.unloading = true;
    if (this.sidebarCloseTimer !== null) {
      window.clearTimeout(this.sidebarCloseTimer);
      this.sidebarCloseTimer = null;
    }
    if (this._progressListener) {
      removeProgressListener(this._progressListener);
      this._progressListener = null;
    }
    await layoutSettings.mergeFromSettings(this.settings);
    this.exitLiteratureFocusMode();
    this.app.workspace.detachLeavesOfType("literature-view");
    this.app.workspace.detachLeavesOfType(LITERATURE_SIDEBAR_VIEW_TYPE);
  }
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  Modal,
  Notice
});
