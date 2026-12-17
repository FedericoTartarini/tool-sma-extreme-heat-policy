import { describe, expect, it } from "vitest";
import { loadNamedExport, shouldReloadForChunkError } from "@/lib/chunkReload";

function Page() {
  return null;
}

describe("loadNamedExport", () => {
  it("returns the named export as the lazy module", async () => {
    const module = await loadNamedExport(
      () => Promise.resolve({ Page }),
      "Page",
    );
    expect(module.default).toBe(Page);
  });

  it("stays pending when a cancelled download resolves to undefined, so the loader stays up during the reload", async () => {
    const pending = Symbol("pending");
    const result = await Promise.race([
      loadNamedExport(
        () => Promise.resolve(undefined as unknown as { Page: typeof Page }),
        "Page",
      ),
      new Promise((resolve) => setTimeout(() => resolve(pending), 20)),
    ]);
    expect(result).toBe(pending);
  });
});

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("shouldReloadForChunkError", () => {
  it("reloads on the first chunk failure in a tab", () => {
    expect(shouldReloadForChunkError(memoryStorage(), 1_000_000)).toBe(true);
  });

  it("does not reload again within 10 seconds, so a missing chunk cannot loop", () => {
    const storage = memoryStorage();
    expect(shouldReloadForChunkError(storage, 1_000_000)).toBe(true);
    expect(shouldReloadForChunkError(storage, 1_009_999)).toBe(false);
  });

  it("reloads again after a later deploy in the same tab", () => {
    const storage = memoryStorage();
    expect(shouldReloadForChunkError(storage, 1_000_000)).toBe(true);
    expect(shouldReloadForChunkError(storage, 1_010_000)).toBe(true);
  });

  it("never reloads without session storage, because nothing can stop a loop", () => {
    expect(shouldReloadForChunkError(undefined, 1_000_000)).toBe(false);
  });

  it("never reloads when storage throws", () => {
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
    };
    expect(shouldReloadForChunkError(storage, 1_000_000)).toBe(false);
  });
});
