import { expect, test } from "vitest";
import { ACTIONS, migrateShortcuts, shortcutFor, shortcutFromEvent, shortcutProblem } from "../src/shared/shortcuts";

const press = (code: string, key: string, modifiers: Partial<KeyboardEvent> = {}) =>
  ({ code, key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...modifiers }) as KeyboardEvent;

test("reads the physical key, because ⌥ changes the character on a Mac", () => {
  expect(shortcutFromEvent(press("KeyD", "∂", { altKey: true, shiftKey: true }), true)).toBe("Alt+Shift+D");
});

test("⌘ on a Mac equals Ctrl elsewhere", () => {
  expect(shortcutFromEvent(press("KeyK", "k", { metaKey: true }), true)).toBe("Mod+K");
  expect(shortcutFromEvent(press("KeyK", "k", { ctrlKey: true }), false)).toBe("Mod+K");
});

test("holding only modifiers is no shortcut", () => {
  expect(shortcutFromEvent(press("ShiftLeft", "Shift", { shiftKey: true }), true)).toBeNull();
});

test("default shortcuts don't clash", () => {
  for (const { id } of ACTIONS) expect(shortcutProblem(shortcutFor(id, {}), id, {}, true)).toBeNull();
});

test("explains conflicts and shortcuts without a modifier", () => {
  expect(shortcutProblem("Mod+K", "switch-set", {}, true)).toMatch(/Already used/);
  expect(shortcutProblem("K", "switch-set", {}, true)).toMatch(/Add ⌘/);
});

test("own shortcuts of version 0.1 are kept", () => {
  expect(migrateShortcuts({ "save-favorite": { mac: "Command+Shift+K" } }, true)).toEqual({ "save-selection": "Mod+Shift+K" });
});
