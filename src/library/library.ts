import { CATALOG, kindTitle } from "../bpmn/catalog";
import { isComplex, parseSnippet, primaryShape, snippetTexts, type Snippet } from "../bpmn/snippet";

export type Component = {
  id: string;
  name: string;
  /** Optional second line. Without it the card describes itself. */
  note: string;
  snippet: Snippet;
  /** Heading in the grid; only the built-in set has these. */
  section?: string;
  keywords?: string;
};

export type ComponentSet = { id: string; name: string; components: Component[]; builtin: boolean };

export type StoredSet = { id: string; name: string; components: Component[] };

export type Library = {
  version: 2;
  /** The user's own sets. The built-in set is generated, so it exists on every new machine. */
  sets: StoredSet[];
  activeSetId: string;
  /** What the user changed about built-in components. */
  builtin: { names: Record<string, string>; notes: Record<string, string>; hidden: string[] };
};

export const BUILTIN_SET_ID = "builtin";
export const FAVORITES_SET_ID = "favorites";
export const LIBRARY_KEY = "library";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

export const emptyLibrary = (): Library => ({
  version: 2,
  sets: [{ id: FAVORITES_SET_ID, name: "Favorites", components: [] }],
  activeSetId: BUILTIN_SET_ID,
  builtin: { names: {}, notes: {}, hidden: [] },
});

/* ----------------------------------------------------------------- reading */

const parseComponent = (raw: unknown): Component | null => {
  if (!isRecord(raw)) return null;
  const snippet = parseSnippet(raw.snippet);
  if (!snippet) return null;
  return {
    id: text(raw.id) || crypto.randomUUID(),
    name: text(raw.name) || suggestName(snippet),
    note: text(raw.note),
    snippet,
  };
};

const stringMap = (raw: unknown): Record<string, string> =>
  isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string")) : {};

export function parseLibrary(raw: unknown): Library {
  const library = emptyLibrary();
  if (!isRecord(raw)) return library;
  if (Array.isArray(raw.sets)) {
    const seen = new Set<string>([BUILTIN_SET_ID]);
    library.sets = raw.sets.flatMap((set): StoredSet[] => {
      if (!isRecord(set) || !text(set.id) || seen.has(text(set.id))) return [];
      seen.add(text(set.id));
      const components = Array.isArray(set.components) ? set.components.map(parseComponent).filter((c) => c !== null) : [];
      return [{ id: text(set.id), name: text(set.name) || "Untitled set", components }];
    });
  }
  if (isRecord(raw.builtin)) {
    library.builtin = {
      names: stringMap(raw.builtin.names),
      notes: stringMap(raw.builtin.notes),
      hidden: Array.isArray(raw.builtin.hidden) ? raw.builtin.hidden.filter((id): id is string => typeof id === "string") : [],
    };
  }
  const active = text(raw.activeSetId);
  if (library.sets.some((set) => set.id === active)) library.activeSetId = active;
  return library;
}

/** Favorites saved by version 0.1, which kept raw clipboard payloads. */
export function parseLegacyFavorites(raw: unknown): Component[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0))
    .flatMap((favorite) => {
      const snippet = parseSnippet(favorite.payload);
      if (!snippet) return [];
      const name = favorite.displayNameCustom ? text(favorite.displayName) : "";
      const note = favorite.displayContentCustom ? text(favorite.displayContent) : "";
      return [{ id: text(favorite.id) || crypto.randomUUID(), name: name || suggestName(snippet), note, snippet }];
    });
}

/* --------------------------------------------------------------- describing */

export function suggestName(snippet: Snippet): string {
  const first = snippetTexts(snippet)[0];
  const kind = kindTitle(primaryShape(snippet));
  if (first) return first.length > 60 ? `${first.slice(0, 59).trimEnd()}…` : first;
  return isComplex(snippet) ? `${kind} and more` : kind;
}

/** Second line of a card: the user's note, or what is inside. */
export function describe(component: Component): string {
  if (component.note) return component.note;
  if (!isComplex(component.snippet)) {
    const kind = kindTitle(primaryShape(component.snippet));
    const label = snippetTexts(component.snippet)[0];
    if (component.name !== kind) return kind;
    return label && label !== component.name ? label : "";
  }
  return snippetTexts(component.snippet).filter((label) => label !== component.name).slice(0, 6).join(" · ");
}

/* -------------------------------------------------------------------- sets */

const catalogSnippets = new Map<string, Snippet>();
const catalogSnippet = (id: string, build: () => Snippet): Snippet => {
  const cached = catalogSnippets.get(id) ?? build();
  catalogSnippets.set(id, cached);
  return cached;
};

export function builtinSet(library: Library): ComponentSet {
  const { names, notes, hidden } = library.builtin;
  return {
    id: BUILTIN_SET_ID,
    name: "BPMN 2.0",
    builtin: true,
    components: CATALOG.filter((item) => !hidden.includes(item.id)).map((item) => ({
      id: item.id,
      name: names[item.id] || item.name,
      note: notes[item.id] ?? "",
      section: item.section,
      keywords: `${item.keywords} ${item.name}`,
      snippet: catalogSnippet(item.id, item.build),
    })),
  };
}

export const allSets = (library: Library): ComponentSet[] => [
  builtinSet(library),
  ...library.sets.map((set) => ({ ...set, builtin: false })),
];

export const activeSet = (library: Library): ComponentSet => {
  const sets = allSets(library);
  return sets.find((set) => set.id === library.activeSetId) ?? sets[0]!;
};

/* ------------------------------------------------------------------ search */

const fold = (value: string): string => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const searchText = new WeakMap<Component, { name: string; all: string }>();
const searchable = (component: Component): { name: string; all: string } => {
  let entry = searchText.get(component);
  if (!entry) {
    const kinds = component.snippet.shapes.map(kindTitle);
    entry = {
      name: fold(component.name),
      all: fold([component.name, component.note, component.section, component.keywords, ...kinds, ...snippetTexts(component.snippet)].join(" ")),
    };
    searchText.set(component, entry);
  }
  return entry;
};

/** Every word has to match. Matches at the start of the name come first, otherwise order is kept. */
export function search(components: Component[], query: string): Component[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return components;
  const whole = words.join(" ");
  const rank = (component: Component): number => {
    const { name, all } = searchable(component);
    if (!words.every((word) => all.includes(word))) return -1;
    if (name.startsWith(whole)) return 3;
    if (words.every((word) => ` ${name}`.includes(` ${word}`))) return 2;
    return words.every((word) => name.includes(word)) ? 1 : 0;
  };
  return components
    .map((component) => ({ component, score: rank(component) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(({ component }) => component);
}

/* ----------------------------------------------------------------- editing */
/* Pure functions: library in, library out. `store.ts` persists the result. */

const mapSet = (library: Library, setId: string, change: (set: StoredSet) => StoredSet): Library => ({
  ...library,
  sets: library.sets.map((set) => (set.id === setId ? change(set) : set)),
});

export const setActive = (library: Library, activeSetId: string): Library => ({ ...library, activeSetId });

export function createSet(library: Library, name: string, components: Component[] = []): Library {
  const id = crypto.randomUUID();
  const copies = components.map(({ name: title, note, snippet }) => ({ id: crypto.randomUUID(), name: title, note, snippet }));
  return { ...library, sets: [...library.sets, { id, name, components: copies }], activeSetId: id };
}

export const renameSet = (library: Library, setId: string, name: string): Library =>
  mapSet(library, setId, (set) => ({ ...set, name }));

export const deleteSet = (library: Library, setId: string): Library => ({
  ...library,
  sets: library.sets.filter((set) => set.id !== setId),
  activeSetId: library.activeSetId === setId ? BUILTIN_SET_ID : library.activeSetId,
});

export function addComponent(library: Library, setId: string, component: Omit<Component, "id">, after?: string): Library {
  const { name, note, snippet } = component;
  const added: Component = { id: crypto.randomUUID(), name, note, snippet: structuredClone(snippet) };
  return mapSet(library, setId, (set) => {
    const index = after ? set.components.findIndex((c) => c.id === after) + 1 : 0;
    return { ...set, components: set.components.toSpliced(index, 0, added) };
  });
}

export function editComponent(library: Library, setId: string, id: string, change: { name: string; note: string }): Library {
  if (setId !== BUILTIN_SET_ID) {
    return mapSet(library, setId, (set) => ({
      ...set, components: set.components.map((c) => (c.id === id ? { ...c, ...change } : c)),
    }));
  }
  const original = CATALOG.find((item) => item.id === id)?.name;
  const names = { ...library.builtin.names, [id]: change.name };
  const notes = { ...library.builtin.notes, [id]: change.note };
  if (change.name === original) delete names[id];
  if (!change.note) delete notes[id];
  return { ...library, builtin: { ...library.builtin, names, notes } };
}

export function removeComponent(library: Library, setId: string, id: string): Library {
  if (setId === BUILTIN_SET_ID) {
    return { ...library, builtin: { ...library.builtin, hidden: [...new Set([...library.builtin.hidden, id])] } };
  }
  return mapSet(library, setId, (set) => ({ ...set, components: set.components.filter((c) => c.id !== id) }));
}

export function moveComponent(library: Library, setId: string, id: string, offset: number): Library {
  return mapSet(library, setId, (set) => {
    const from = set.components.findIndex((c) => c.id === id);
    const to = Math.max(0, Math.min(set.components.length - 1, from + offset));
    if (from < 0 || from === to) return set;
    return { ...set, components: set.components.toSpliced(from, 1).toSpliced(to, 0, set.components[from]!) };
  });
}

export const resetBuiltin = (library: Library): Library => ({ ...library, builtin: emptyLibrary().builtin });
export const isBuiltinChanged = ({ builtin }: Library): boolean =>
  builtin.hidden.length + Object.keys(builtin.names).length + Object.keys(builtin.notes).length > 0;
