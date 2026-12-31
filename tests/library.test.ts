import { expect, test } from "vitest";
import { stencilSnippet } from "../src/bpmn/catalog";
import { toClipboard } from "../src/bpmn/snippet";
import {
  BUILTIN_SET_ID, FAVORITES_SET_ID, activeSet, addComponent, allSets, createSet, deleteSet, editComponent, emptyLibrary, moveComponent,
  parseLegacyFavorites, parseLibrary, removeComponent, resetBuiltin, search,
} from "../src/library/library";
import { createBackup, parseBackup } from "../src/shared/backup";
import { defaultSettings } from "../src/shared/settings";

const task = (name: string) => ({ name, note: "", snippet: stencilSnippet("Task") });
const legacy = [
  { id: "b", name: "x", displayName: "Second", displayNameCustom: true, payload: toClipboard(stencilSnippet("Task")), order: 2 },
  { id: "a", name: "x", displayName: "First", displayNameCustom: true, payload: toClipboard(stencilSnippet("Pool")), order: 1 },
  { id: "broken", payload: null, order: 3 },
];

test("a new machine starts with every built-in component", () => {
  const active = activeSet(parseLibrary(undefined));
  expect(active.id).toBe(BUILTIN_SET_ID);
  expect(active.components.length).toBeGreaterThan(60);
});

test("renaming and hiding built-in components can be undone", () => {
  const id = activeSet(emptyLibrary()).components[0]!.id;
  let library = editComponent(emptyLibrary(), BUILTIN_SET_ID, id, { name: "Aufgabe", note: "" });
  expect(activeSet(library).components[0]!.name).toBe("Aufgabe");
  library = removeComponent(library, BUILTIN_SET_ID, id);
  expect(activeSet(library).components[0]!.id).not.toBe(id);
  expect(activeSet(resetBuiltin(library)).components[0]).toMatchObject({ id, name: "Task" });
});

test("sets: create, add, reorder, delete", () => {
  let library = createSet(emptyLibrary(), "Orders");
  const { id } = activeSet(library);
  library = addComponent(addComponent(library, id, task("A")), id, task("B"));
  const names = () => activeSet(library).components.map((component) => component.name);
  const before = names();
  library = moveComponent(library, id, activeSet(library).components[1]!.id, -1);
  expect(names()).toEqual([...before].reverse());
  library = deleteSet(library, id);
  expect(allSets(library).some((set) => set.id === id)).toBe(false);
  expect(activeSet(library).id).toBe(BUILTIN_SET_ID);
});

test("search finds by several words in any order and ranks names first", () => {
  const { components } = activeSet(emptyLibrary());
  expect(search(components, "task user")[0]!.name).toBe("User Task");
  expect(search(components, "xor")[0]!.name).toBe("Exclusive Gateway");
  expect(search(components, "qqqq")).toEqual([]);
});

test("favorites of version 0.1 come along in their order", () => {
  expect(parseLegacyFavorites(legacy).map(({ name }) => name)).toEqual(["First", "Second"]);
});

test("backups: round trip, version 0.1 files, wrong files", () => {
  const library = addComponent(emptyLibrary(), FAVORITES_SET_ID, task("Mine"));
  const restored = parseBackup(JSON.parse(JSON.stringify(createBackup(defaultSettings(), library))));
  expect(restored.library).toEqual(library);
  const old = parseBackup({ version: 1, favorites: legacy }).library.sets.find((set) => set.id === FAVORITES_SET_ID)!;
  expect(old.components.map(({ name }) => name)).toEqual(["First", "Second"]);
  expect(() => parseBackup({ hello: 1 })).toThrow(/not a Sigtastic backup/);
});
