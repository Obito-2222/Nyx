import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  MEMO_TEMPLATES_STORAGE_KEY,
  MAX_MEMO_TEMPLATES,
  isValidMemoTemplateName,
  loadMemoTemplates,
  saveMemoTemplate,
  deleteMemoTemplate,
  applyMemoTemplate,
  memoByteLength,
} from "../lib/memo-templates";
import { isValidMemo } from "../lib/stellar/validation";

class FakeStorage {
  readonly map = new Map<string, string>();
  failSetWith: unknown = null;
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    if (this.failSetWith !== null) throw this.failSetWith;
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

let backend: FakeStorage;
beforeEach(() => {
  backend = new FakeStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: backend,
    configurable: true,
    writable: true,
  });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

describe("byte counting", () => {
  it("counts UTF-8 bytes including emoji", () => {
    expect(memoByteLength("")).toBe(0);
    expect(memoByteLength("a".repeat(28))).toBe(28);
    expect(memoByteLength("🌑".repeat(7))).toBe(28);
    expect(isValidMemo("🌑".repeat(7))).toBe(true);
    expect(isValidMemo("🌑".repeat(8))).toBe(false);
  });
});

describe("template name validation", () => {
  it("rejects empty/long/invalid names", () => {
    expect(isValidMemoTemplateName("")).toBe(false);
    expect(isValidMemoTemplateName("a".repeat(41))).toBe(false);
    expect(isValidMemoTemplateName("bad\nname")).toBe(false);
  });
  it("accepts normal names", () => {
    expect(isValidMemoTemplateName("Rent")).toBe(true);
  });
});

describe("CRUD", () => {
  it("saves, loads, applies, deletes", () => {
    saveMemoTemplate("Rent", "rent payment");
    const list = loadMemoTemplates();
    expect(list).toHaveLength(1);
    expect(list[0].memo).toBe("rent payment");
    expect(applyMemoTemplate("Rent")).toBe("rent payment");
    deleteMemoTemplate("Rent");
    expect(loadMemoTemplates()).toHaveLength(0);
  });

  it("upserts duplicate names", () => {
    saveMemoTemplate("Rent", "v1");
    saveMemoTemplate("Rent", "v2");
    const list = loadMemoTemplates();
    expect(list).toHaveLength(1);
    expect(list[0].memo).toBe("v2");
  });

  it("rejects over-limit memo", () => {
    expect(() => saveMemoTemplate("X", "a".repeat(29))).toThrow();
  });

  it("enforces cap", () => {
    for (let i = 0; i < MAX_MEMO_TEMPLATES; i++) {
      saveMemoTemplate(`t${i}`, `m${i}`);
    }
    expect(() => saveMemoTemplate("overflow", "x")).toThrow();
  });
});

describe("corrupted storage", () => {
  it("returns empty list on corrupted data", () => {
    backend.map.set(MEMO_TEMPLATES_STORAGE_KEY, "{bad json");
    expect(loadMemoTemplates()).toEqual([]);
  });
});

describe("quota exhaustion", () => {
  it("throws on quota failure", () => {
    backend.failSetWith = new Error("quota");
    (backend.failSetWith as Error).name = "QuotaExceededError";
    expect(() => saveMemoTemplate("Q", "q")).toThrow();
  });
});
