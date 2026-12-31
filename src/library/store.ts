import {
  FAVORITES_SET_ID, LIBRARY_KEY, emptyLibrary, parseLegacyFavorites, parseLibrary, type Component, type Library,
} from "./library";

/** Where version 0.1 left favorites, newest source first. Those keys are never deleted. */
async function readLegacyFavorites(): Promise<Component[]> {
  const data = await browser.storage.local.get(["favorites", "favoritesBackups"]);
  const backups = Array.isArray(data.favoritesBackups) ? data.favoritesBackups : [];
  const mirrors = ["sigtastic.favorites.mirror.v1", "bpkeys.favorites.mirror.v1"].map((key) => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
    } catch {
      return null;
    }
  });
  const sources = [data.favorites, ...[...backups, ...mirrors].map((entry) => (entry as { favorites?: unknown } | null)?.favorites)];
  for (const source of sources) {
    const favorites = parseLegacyFavorites(source);
    if (favorites.length > 0) return favorites;
  }
  return [];
}

export async function loadLibrary(): Promise<Library> {
  const data = await browser.storage.local.get(LIBRARY_KEY);
  if (data[LIBRARY_KEY]) return parseLibrary(data[LIBRARY_KEY]);

  const library = emptyLibrary();
  const favorites = await readLegacyFavorites();
  if (favorites.length > 0) {
    library.sets[0]!.components = favorites;
    library.activeSetId = FAVORITES_SET_ID;
  }
  await saveLibrary(library);
  return library;
}

export const saveLibrary = async (library: Library): Promise<void> => {
  await browser.storage.local.set({ [LIBRARY_KEY]: library });
};

let queue: Promise<unknown> = Promise.resolve();

/** Reads the latest state, applies the change, writes it. One after the other, so quick edits never get lost. */
export function updateLibrary(change: (library: Library) => Library): Promise<Library> {
  const run = queue.then(async () => {
    const next = change(await loadLibrary());
    await saveLibrary(next);
    return next;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function onLibraryChange(listener: (library: Library) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[LIBRARY_KEY]?.newValue) listener(parseLibrary(changes[LIBRARY_KEY].newValue));
  });
}
