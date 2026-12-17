import { isValidMemo, MAX_MEMO_BYTES } from "./stellar/validation";

/**
 * Local-only memo templates for Nyx send flow.
 *
 * Templates are persisted in `localStorage` only, on this device, and are
 * never transmitted anywhere. A template holds a memo (at most
 * `MAX_MEMO_BYTES` UTF-8 bytes) plus a short human name. Validation reuses
 * `isValidMemo`, so templates and the send form can never disagree.
 */

/** localStorage key holding the template list. */
export const MEMO_TEMPLATES_STORAGE_KEY = "nyx:memo-templates:v1";

/** Cap on how many templates a device may store. */
export const MAX_MEMO_TEMPLATES = 10;
export const MAX_TEMPLATES = MAX_MEMO_TEMPLATES;

/** Maximum length of a template name (characters). */
export const MEMO_TEMPLATE_NAME_MAX_LENGTH = 40;
export const MAX_MEMO_TEMPLATE_NAME_LENGTH = MEMO_TEMPLATE_NAME_MAX_LENGTH;

export interface MemoTemplate {
  /** Short, human-readable name. */
  name: string;
  /** Memo text (validated ≤ MAX_MEMO_BYTES UTF-8 bytes). */
  memo: string;
  /** ISO timestamp of creation. */
  createdAt?: string;
}

/** Minimal storage surface (localStorage-shaped). */
export interface MemoTemplateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): MemoTemplateStorage | null {
  try {
    return typeof localStorage === "undefined"
      ? null
      : (localStorage as unknown as MemoTemplateStorage);
  } catch {
    return null;
  }
}

/**
 * Template names are capped in length and charset so they cannot impersonate
 * system messages or carry control characters.
 */
export function isValidMemoTemplateName(name: unknown): boolean {
  if (typeof name !== "string") return false;
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > MEMO_TEMPLATE_NAME_MAX_LENGTH)
    return false;
  if (/[\r\n\t\0]/.test(trimmed)) return false;
  // Allow letters, digits, spaces, and a small set of punctuation.
  return /^[A-Za-z0-9 _.\-()#]+$/.test(trimmed);
}

/** UTF-8 byte length of a memo. */
export function memoByteLength(memo: unknown): number {
  if (typeof memo !== "string") return 0;
  return new TextEncoder().encode(memo).length;
}
export const countMemoBytes = memoByteLength;
export const getMemoByteLength = memoByteLength;
export const byteLengthOfMemo = memoByteLength;

function isTemplateShape(value: unknown): value is MemoTemplate {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const t = value as Record<string, unknown>;
  if (typeof t.name !== "string" || !isValidMemoTemplateName(t.name)) return false;
  if (typeof t.memo !== "string" || !isValidMemo(t.memo)) return false;
  if (t.createdAt !== undefined && typeof t.createdAt !== "string") return false;
  return true;
}

export function loadMemoTemplates(
  storage: MemoTemplateStorage | null = defaultStorage()
): MemoTemplate[] {
  if (!storage) return [];
  let parsed: unknown;
  try {
    const raw = storage.getItem(MEMO_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: MemoTemplate[] = [];
  const seen = new Set<string>();
  for (const entry of parsed) {
    if (!isTemplateShape(entry)) continue;
    const name = entry.name.trim();
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, memo: entry.memo, createdAt: entry.createdAt });
  }
  return out;
}

export function listMemoTemplates(
  storage: MemoTemplateStorage | null = defaultStorage()
): MemoTemplate[] {
  return loadMemoTemplates(storage);
}
export const getMemoTemplates = loadMemoTemplates;

function persist(
  templates: MemoTemplate[],
  storage: MemoTemplateStorage | null
): MemoTemplate[] {
  if (storage) {
    try {
      storage.setItem(MEMO_TEMPLATES_STORAGE_KEY, JSON.stringify(templates));
    } catch {
      // quota/availability: surface by rethrowing from callers where needed
      throw new Error("Could not store memo templates (storage full or unavailable).");
    }
  }
  return templates;
}

function resolveStorage(arg: unknown): MemoTemplateStorage | null | undefined {
  if (arg === null) return null;
  if (arg && typeof arg === "object" && "getItem" in (arg as object)) {
    return arg as MemoTemplateStorage;
  }
  return undefined;
}

/**
 * Save (upsert by name) a memo template. Validates name and memo.
 * Throws on invalid input, cap exceeded, or storage failure.
 */
export function saveMemoTemplate(
  nameOrTemplate: string | MemoTemplate,
  memoOrStorage?: string | MemoTemplateStorage | null,
  storageArg?: MemoTemplateStorage | null
): MemoTemplate[] {
  let name: string;
  let memo: string;
  let storage: MemoTemplateStorage | null;
  if (typeof nameOrTemplate === "string") {
    name = nameOrTemplate;
    if (typeof memoOrStorage === "string") {
      memo = memoOrStorage;
      const r = resolveStorage(storageArg);
      storage = r === undefined ? defaultStorage() : r;
    } else {
      memo = "";
      const r = resolveStorage(memoOrStorage);
      storage = r === undefined ? defaultStorage() : r;
    }
  } else {
    name = nameOrTemplate.name;
    memo = nameOrTemplate.memo;
    const r = resolveStorage(memoOrStorage);
    storage = r === undefined ? defaultStorage() : r;
  }

  if (!isValidMemoTemplateName(name)) {
    throw new Error("Template name is not valid.");
  }
  if (!isValidMemo(memo)) {
    throw new Error(`Memo must be at most ${MAX_MEMO_BYTES} bytes.`);
  }
  const trimmedName = name.trim();
  const templates = loadMemoTemplates(storage);
  const existingIndex = templates.findIndex((t) => t.name === trimmedName);
  if (existingIndex === -1 && templates.length >= MAX_MEMO_TEMPLATES) {
    throw new Error(`You can save at most ${MAX_MEMO_TEMPLATES} memo templates.`);
  }
  const entry: MemoTemplate = {
    name: trimmedName,
    memo,
    createdAt: new Date().toISOString(),
  };
  if (existingIndex >= 0) {
    templates[existingIndex] = { ...templates[existingIndex], memo, name: trimmedName };
  } else {
    templates.push(entry);
  }
  return persist(templates, storage);
}

export const addMemoTemplate = saveMemoTemplate;
export const createMemoTemplate = saveMemoTemplate;
export const upsertMemoTemplate = saveMemoTemplate;
export const nameMemoTemplate = saveMemoTemplate;

export function deleteMemoTemplate(
  name: string,
  storageArg?: MemoTemplateStorage | null
): MemoTemplate[] {
  const storage = storageArg === undefined ? defaultStorage() : storageArg;
  const trimmed = String(name ?? "").trim();
  const templates = loadMemoTemplates(storage).filter((t) => t.name !== trimmed);
  return persist(templates, storage);
}
export const removeMemoTemplate = deleteMemoTemplate;
export const deleteTemplate = deleteMemoTemplate;

export function getMemoTemplate(
  name: string,
  storage: MemoTemplateStorage | null = defaultStorage()
): MemoTemplate | undefined {
  const trimmed = String(name ?? "").trim();
  return loadMemoTemplates(storage).find((t) => t.name === trimmed);
}

/**
 * Apply a template: returns its memo if valid, otherwise throws.
 * Applying never bypasses memo validation.
 */
export function applyMemoTemplate(
  nameOrTemplate: string | MemoTemplate,
  storage: MemoTemplateStorage | null = defaultStorage()
): string {
  let memo: string | undefined;
  if (typeof nameOrTemplate === "string") {
    const t = getMemoTemplate(nameOrTemplate, storage);
    if (!t) throw new Error("Memo template not found.");
    memo = t.memo;
  } else {
    memo = nameOrTemplate.memo;
  }
  if (typeof memo !== "string" || !isValidMemo(memo)) {
    throw new Error(`Memo must be at most ${MAX_MEMO_BYTES} bytes.`);
  }
  return memo;
}
export const applyTemplate = applyMemoTemplate;

/** Validate that a memo (possibly from a template) is within the limit. */
export function isValidTemplateMemo(memo: string): boolean {
  return isValidMemo(memo);
}

export { isValidMemo, MAX_MEMO_BYTES } from "./stellar/validation";
export const MAX_MEMO_BYTES_LIMIT = MAX_MEMO_BYTES;
