const CHUNK_RELOAD_AT_KEY = "chunk-reload-at:v1";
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
 * exist, and a reload fetches the new build.
 */
export function installChunkReloadHandler(target: Window = window): void {
  target.addEventListener("vite:preloadError", (event) => {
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
