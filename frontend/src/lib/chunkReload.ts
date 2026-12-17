import { type ComponentType, lazy, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_AT_KEY = "chunk-reload-at:v1";

// Never settles, so a lazy component stays suspended (its loader stays on
// screen) while the page reloads.
const untilReload = new Promise<never>(() => {});

/**
 * Loads one named export as a lazy component's module. When
 * installChunkReloadHandler cancels a failed download, Vite resolves the
 * import to undefined while the page reloads; this then never settles, so
 * the Suspense fallback stays up instead of an error message.
 */
export function loadNamedExport<K extends string, P extends object>(
  load: () => Promise<Record<K, ComponentType<P>> | undefined>,
  name: K,
): Promise<{ default: ComponentType<P> }> {
  return load().then((module) =>
    module ? { default: module[name] } : untilReload,
  );
}

/**
 * React.lazy for a module's named export, guarded by loadNamedExport.
 */
export function lazyNamed<K extends string, P extends object>(
  load: () => Promise<Record<K, ComponentType<P>> | undefined>,
  name: K,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(() => loadNamedExport(load, name));
}
const MIN_RELOAD_INTERVAL_MS = 10_000;

/**
 * Decides whether a failed lazy-chunk download should reload the page, and
 * records the reload time. It allows at most one reload every 10 seconds per
 * tab, so a chunk that is really missing shows the error instead of looping.
 * Without session storage there is no loop guard, so it never reloads.
 */
export function shouldReloadForChunkError(
  storage: Pick<Storage, "getItem" | "setItem"> | undefined,
  now: number,
): boolean {
  if (!storage) {
    return false;
  }

  try {
    const lastReloadAt = Number(storage.getItem(CHUNK_RELOAD_AT_KEY));

    if (lastReloadAt > 0 && now - lastReloadAt < MIN_RELOAD_INTERVAL_MS) {
      return false;
    }

    storage.setItem(CHUNK_RELOAD_AT_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reloads the page once when Vite cannot download a lazy chunk. After a
 * deploy, an open tab still asks for the old chunk names, which no longer
 * exist, and a reload fetches the new build. Offline it never reloads, because
 * that would replace the app with the browser's offline page; the failure then
 * shows as an error message in the app.
 */
export function installChunkReloadHandler(target: Window = window): void {
  target.addEventListener("vite:preloadError", (event) => {
    if (!target.navigator.onLine) {
      return;
    }

    let storage: Storage | undefined;

    try {
      storage = target.sessionStorage;
    } catch {
      storage = undefined;
    }

    if (!shouldReloadForChunkError(storage, Date.now())) {
      return;
    }

    event.preventDefault();
    target.location.reload();
  });
}
