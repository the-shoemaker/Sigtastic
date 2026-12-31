import {
  FAVORITES_SET_ID, addComponent, emptyLibrary, parseLegacyFavorites, parseLibrary, type Library,
} from "../library/library";
import { parseSettings, type Settings } from "./settings";

export type Backup = { app: "sigtastic"; version: 2; exportedAt: string; settings: Settings; library: Library };

export const createBackup = (settings: Settings, library: Library): Backup => ({
  app: "sigtastic", version: 2, exportedAt: new Date().toISOString(), settings, library,
});

/** Reads current backups and the export files of version 0.1. Throws with a readable message otherwise. */
export function parseBackup(raw: unknown): { settings: Settings; library: Library } {
  const data = raw as Partial<Backup> & { favorites?: unknown };
  if (typeof raw !== "object" || raw === null || (!data.library && !Array.isArray(data.favorites))) {
    throw new Error("This file is not a Sigtastic backup.");
  }
  if (data.library) return { settings: parseSettings(data.settings), library: parseLibrary(data.library) };

  let library = emptyLibrary();
  for (const favorite of parseLegacyFavorites(data.favorites).reverse()) {
    library = addComponent(library, FAVORITES_SET_ID, favorite);
  }
  return { settings: parseSettings(data.settings), library };
}
