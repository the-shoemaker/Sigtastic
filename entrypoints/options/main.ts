import type { Library } from "../../src/library/library";
import { loadLibrary, onLibraryChange, saveLibrary } from "../../src/library/store";
import { createBackup, parseBackup } from "../../src/shared/backup";
import {
  AUTO_SAVE_MINUTES, loadSettings, onSettingsChange, saveSettings, type AutoSaveMinutes, type Settings, type Theme,
} from "../../src/shared/settings";
import {
  ACTIONS, shortcutFor, shortcutFromEvent, shortcutLabels, shortcutProblem, type ActionDefinition, type ActionId,
} from "../../src/shared/shortcuts";
import { h, icon, keycaps, type IconName } from "../../src/ui/dom";
import "./style.css";

let settings: Settings = await loadSettings();
let library: Library = await loadLibrary();
let recording: ActionId | null = null;
let problem: { id: ActionId; text: string } | null = null;
let message: { text: string; error: boolean } | null = null;

const change = (next: Partial<Settings>): void => {
  settings = { ...settings, ...next };
  render();
  void saveSettings(settings);
};

/* --------------------------------------------------------------- shortcuts */

const setShortcut = (id: ActionId, value: string | undefined): void => {
  const { [id]: _previous, ...others } = settings.shortcuts;
  const isDefault = value === ACTIONS.find((action) => action.id === id)!.keys;
  change({ shortcuts: value && !isDefault ? { ...others, [id]: value } : others });
};

const record = (id: ActionId | null): void => {
  recording = id;
  problem = null;
  render();
};

window.addEventListener("keydown", (event) => {
  if (!recording) return;
  event.preventDefault();
  if (event.key === "Escape") return record(null);
  const shortcut = shortcutFromEvent(event);
  if (!shortcut) return;
  const text = shortcutProblem(shortcut, recording, settings.shortcuts);
  if (text) {
    problem = { id: recording, text };
    return render();
  }
  const id = recording;
  recording = null;
  problem = null;
  setShortcut(id, shortcut);
}, true);

const shortcutRow = (action: ActionDefinition): HTMLElement => {
  const active = recording === action.id;
  const changed = settings.shortcuts[action.id] !== undefined;
  const error = problem?.id === action.id ? problem.text : "";
  return h("div.row", {},
    h("div.row-text", {}, h("strong", {}, action.title), h("p", { class: error ? "error" : undefined }, error || action.description)),
    changed && !active ? h("button.plain", { type: "button", onclick: () => setShortcut(action.id, undefined) }, "Reset") : null,
    h("button.shortcut", {
      type: "button", "data-recording": String(active), "aria-label": `Change shortcut for ${action.title}`,
      onclick: () => record(active ? null : action.id),
    }, active ? "Press keys…" : keycaps(shortcutLabels(shortcutFor(action.id, settings.shortcuts)))));
};

/* ------------------------------------------------------------------ backup */

const exportBackup = (): void => {
  const file = new Blob([JSON.stringify(createBackup(settings, library), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  h("a", { href: url, download: `sigtastic-${new Date().toISOString().slice(0, 10)}.json` }).click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const importBackup = async (file: File | undefined): Promise<void> => {
  if (!file) return;
  try {
    const backup = parseBackup(JSON.parse(await file.text()));
    const own = library.sets.reduce((sum, set) => sum + set.components.length, 0);
    if (own > 0 && !confirm(`Replace your ${library.sets.length} sets and ${own} components with this backup?`)) return;
    library = backup.library;
    settings = backup.settings;
    await saveLibrary(library);
    await saveSettings(settings);
    message = { text: "Backup restored.", error: false };
  } catch (error) {
    message = { text: error instanceof SyntaxError ? "This file is not a Sigtastic backup." : (error as Error).message, error: true };
  }
  render();
};

/* ------------------------------------------------------------------- pages */

const group = (title: string, ...children: (HTMLElement | null)[]): HTMLElement =>
  h("section", {}, title ? h("h2", {}, title) : null, h("div.group", {}, ...children));

const choice = <T extends string>(options: Record<T, string>, value: T, pick: (value: T) => void): HTMLElement =>
  h("div.segments", { role: "radiogroup" }, ...(Object.entries(options) as [T, string][]).map(([key, label]) =>
    h("button", { type: "button", role: "radio", "aria-checked": String(key === value), onclick: () => pick(key) }, label)));

const toggle = (label: string, on: boolean, set: (on: boolean) => void): HTMLElement =>
  h("button.switch", { type: "button", role: "switch", "aria-checked": String(on), "aria-label": label, onclick: () => set(!on) });

const row = (title: string, description: string, ...controls: (HTMLElement | null)[]): HTMLElement =>
  h("div.row", {}, h("div.row-text", {}, h("strong", {}, title), h("p", {}, description)), ...controls);

const count = (amount: number, word: string): string => `${amount} ${word}${amount === 1 ? "" : "s"}`;

type Page = { id: string; title: string; icon: IconName; intro: string; content: () => HTMLElement[] };

const PAGES: Page[] = [
  {
    id: "shortcuts", title: "Shortcuts", icon: "keyboard", intro: "Click a shortcut to change it.",
    content: () => [
      group("Everywhere in the editor", ...ACTIONS.filter((action) => action.scope === "global").map(shortcutRow)),
      group("While the panel is open", ...ACTIONS.filter((action) => action.scope === "panel").map(shortcutRow)),
    ],
  },
  {
    id: "general", title: "General", icon: "settings", intro: "Saving and how things look.",
    content: () => [
      group("Auto-save",
        row("Save automatically", "For diagrams you have saved once yourself.",
          toggle("Save automatically", settings.autoSave > 0, (on) => change({ autoSave: on ? 5 : 0 }))),
        settings.autoSave > 0 ? row("Save after", "Each save adds a version to the history.",
          choice(Object.fromEntries(AUTO_SAVE_MINUTES.map((minutes) => [String(minutes), `${minutes} min`])), String(settings.autoSave),
            (minutes) => change({ autoSave: Number(minutes) as AutoSaveMinutes }))) : null),
      group("Appearance",
        row("Theme", "Dark, light or whatever your computer uses.",
          choice<Theme>({ dark: "Dark", light: "Light", system: "System" }, settings.theme, (theme) => change({ theme }))),
        row("Blur the diagram", "Softens the diagram while the panel is open.", toggle("Blur the diagram", settings.blur, (blur) => change({ blur })))),
    ],
  },
  {
    id: "sets", title: "Sets", icon: "star", intro: "Sets are created and edited in the panel. Here you can take them to another computer.",
    content: () => {
      const file = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: () => void importBackup(file.files?.[0]) });
      return [
        group("Your sets", ...library.sets.map((set) => row(set.name, count(set.components.length, "component")))),
        group("Backup",
          row("Export", "Saves your sets and settings in one file.", h("button.button", { type: "button", onclick: exportBackup }, "Export")),
          row("Import", "Replaces your sets and settings with those from a file.", h("button.button", { type: "button", onclick: () => file.click() }, "Choose file…"), file),
          message ? h("p", { class: message.error ? "message error" : "message", role: "status" }, message.text) : null),
      ];
    },
  },
];

const currentPage = (): Page => PAGES.find(({ id }) => id === location.hash.slice(1)) ?? PAGES[0]!;

function render(): void {
  document.body.dataset.theme = settings.theme;
  const page = currentPage();
  document.querySelector("#sidebar")!.replaceChildren(
    h("div.brand", {}, h("span.logo", { "aria-hidden": "true" }), "Sigtastic"),
    h("nav", {}, ...PAGES.map(({ id, title, icon: name }) =>
      h("a", { href: `#${id}`, "aria-current": id === page.id ? "page" : undefined }, icon(name), title))),
  );
  document.querySelector("#page")!.replaceChildren(h("h1", {}, page.title), h("p.intro", {}, page.intro), ...page.content(),
    h("p.version", {}, `Sigtastic ${browser.runtime.getManifest().version}`));
  if (recording) document.querySelector<HTMLElement>('[data-recording="true"]')?.focus();
}

window.addEventListener("hashchange", () => {
  recording = null;
  problem = null;
  message = null;
  render();
  window.scrollTo(0, 0);
});
onSettingsChange((next) => {
  settings = next;
  render();
});
onLibraryChange((next) => {
  library = next;
  render();
});
render();
