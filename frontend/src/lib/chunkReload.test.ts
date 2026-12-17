import { describe, expect, it, vi } from "vitest";
import {
  installChunkReloadHandler,
  loadNamedExport,
  shouldReloadForChunkError,
} from "@/lib/chunkReload";

function fakeWindow({ onLine = true } = {}) {
  const target = new EventTarget();
  const reload = vi.fn();
  const values = new Map<string, string>();
  Object.assign(target, {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    },
    location: { reload },
    navigator: { onLine },
  });
  return { target: target as unknown as Window, reload };
}

function dispatchPreloadError(target: Window) {
  const event = new Event("vite:preloadError", { cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe("installChunkReloadHandler", () => {
  it("cancels the error and reloads on the first chunk failure", () => {
    const { target, reload } = fakeWindow();
    installChunkReloadHandler(target);

    expect(dispatchPreloadError(target).defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload offline, so the app stays on screen", () => {
    const { target, reload } = fakeWindow({ onLine: false });
    installChunkReloadHandler(target);

    expect(dispatchPreloadError(target).defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("lets a second failure right after a reload reach the error screen", () => {
    const { target, reload } = fakeWindow();
    installChunkReloadHandler(target);
    dispatchPreloadError(target);

    expect(dispatchPreloadError(target).defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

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
