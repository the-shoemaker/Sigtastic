export type ActionId =
  | "toggle-panel" | "save-selection" | "change-type"
  | "insert" | "copy" | "actions" | "switch-set" | "preview" | "add-to-set" | "duplicate"
  | "rename" | "delete" | "move-earlier" | "move-later" | "settings";

export type ActionDefinition = {
  id: ActionId;
  title: string;
  description: string;
  scope: "global" | "panel";
  /** "Mod" is ⌘ on a Mac and Ctrl everywhere else. */
  keys: string;
};

export const ACTIONS: ActionDefinition[] = [
  { id: "toggle-panel", title: "Open components", description: "Show or hide the component panel.", scope: "global", keys: "Alt+Shift+D" },
  { id: "save-selection", title: "Save selection", description: "Save what is selected in the diagram as a component.", scope: "global", keys: "Alt+Shift+S" },
  { id: "change-type", title: "Change type", description: "Turn the selected elements into another type.", scope: "global", keys: "Alt+Shift+E" },
  { id: "insert", title: "Insert", description: "Put the component into the diagram.", scope: "panel", keys: "Enter" },
  { id: "copy", title: "Copy to Signavio clipboard", description: "Load the component into Signavio's own clipboard, to paste it anywhere.", scope: "panel", keys: "Mod+Enter" },
  { id: "actions", title: "Actions", description: "Show everything you can do with a component or set.", scope: "panel", keys: "Mod+K" },
  { id: "switch-set", title: "Switch set", description: "Jump to another set of components.", scope: "panel", keys: "Mod+P" },
  { id: "preview", title: "Large preview", description: "Show the component in full size.", scope: "panel", keys: "Mod+Y" },
  { id: "add-to-set", title: "Add to set", description: "Copy the component into one of your sets.", scope: "panel", keys: "Mod+S" },
  { id: "duplicate", title: "Duplicate", description: "Make a second copy in the same set.", scope: "panel", keys: "Mod+D" },
  { id: "rename", title: "Edit name", description: "Change name and description.", scope: "panel", keys: "Alt+R" },
  { id: "delete", title: "Remove", description: "Remove the component from the set.", scope: "panel", keys: "Alt+Backspace" },
  { id: "move-earlier", title: "Move earlier", description: "Move the component one place towards the start of its set.", scope: "panel", keys: "Alt+ArrowUp" },
  { id: "move-later", title: "Move later", description: "Move the component one place towards the end of its set.", scope: "panel", keys: "Alt+ArrowDown" },
  { id: "settings", title: "Settings", description: "Open this page.", scope: "panel", keys: "Mod+Comma" },
];

const DEFAULTS = new Map(ACTIONS.map((action) => [action.id, action.keys]));

/** Only what differs from the defaults is stored. */
export type ShortcutOverrides = Partial<Record<ActionId, string>>;

export const isMac = /mac|iphone|ipad/i.test(typeof navigator === "undefined" ? "" : navigator.platform || navigator.userAgent);

export const shortcutFor = (id: ActionId, overrides: ShortcutOverrides): string => overrides[id] ?? DEFAULTS.get(id)!;

const NAMED_KEYS = new Set([
  "Enter", "Backspace", "Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "Home", "End", "PageUp", "PageDown", "Insert",
]);
const PUNCTUATION: Record<string, string> = {
  Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", Backquote: "`", Minus: "-",
  Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
};

/**
 * The key without modifiers. Letters follow the user's layout, but ⌥ turns them into symbols or
 * dead keys on a Mac, in which case the physical key decides.
 */
function baseKey(event: KeyboardEvent): string | null {
  const { key, code } = event;
  if (/^[a-z]$/i.test(key)) return key.toUpperCase();
  if (/^Digit\d$|^Numpad\d$/.test(code)) return code.slice(-1);
  if (key === " ") return "Space";
  if (key === "Delete") return "Backspace";
  if (NAMED_KEYS.has(key) || /^F\d{1,2}$/.test(key)) return key;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  return code in PUNCTUATION ? code : null;
}

/** "Mod+Shift+K" for a key press, or null while only modifiers are held. */
export function shortcutFromEvent(event: KeyboardEvent, mac = isMac): string | null {
  const key = baseKey(event);
  if (!key) return null;
  const mod = mac ? event.metaKey : event.ctrlKey;
  const second = mac ? event.ctrlKey && "Ctrl" : event.metaKey && "Meta";
  return [mod && "Mod", second, event.altKey && "Alt", event.shiftKey && "Shift", key].filter(Boolean).join("+");
}

/** Why a shortcut can't be used, or null when it is fine. */
export function shortcutProblem(shortcut: string, id: ActionId, overrides: ShortcutOverrides, mac = isMac): string | null {
  const parts = shortcut.split("+");
  const definition = ACTIONS.find((action) => action.id === id)!;
  if (!/Mod|Ctrl|Alt|Meta/.test(shortcut) && !(definition.scope === "panel" && parts.at(-1) === "Enter")) {
    return `Add ${mac ? "⌘, ⌥ or ⌃" : "Ctrl or Alt"} so it doesn't fire while you type.`;
  }
  if (!mac && parts.includes("Mod") && parts.includes("Alt")) return "Ctrl + Alt is AltGr on many keyboards.";
  const clash = ACTIONS.find((action) => action.id !== id && shortcutFor(action.id, overrides) === shortcut);
  return clash ? `Already used for “${clash.title}”.` : null;
}

const MAC_LABELS: Record<string, string> = {
  Mod: "⌘", Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Enter: "↵", Backspace: "⌫", ArrowUp: "↑", ArrowDown: "↓",
  ArrowLeft: "←", ArrowRight: "→", Tab: "⇥", Escape: "esc",
};
const PC_LABELS: Record<string, string> = { ...MAC_LABELS, Mod: "Ctrl", Ctrl: "Ctrl", Alt: "Alt", Shift: "Shift", Meta: "Win", Backspace: "Del" };

export const shortcutLabels = (shortcut: string, mac = isMac): string[] =>
  shortcut.split("+").map((part) => (mac ? MAC_LABELS : PC_LABELS)[part] ?? PUNCTUATION[part] ?? part);

/* ------------------------------------------------------------ version 0.1 */

const LEGACY_IDS: Record<string, ActionId> = {
  "toggle-overlay": "toggle-panel", "save-favorite": "save-selection", "toggle-quick-menu": "change-type",
  "overlay-insert-selected": "insert", "overlay-delete-selected": "delete",
  "overlay-move-up": "move-earlier", "overlay-move-down": "move-later",
};

/** Old settings held one binding per platform and called ⌘ "Command". */
export function migrateShortcuts(raw: Record<string, unknown>, mac = isMac): ShortcutOverrides {
  const overrides: ShortcutOverrides = {};
  for (const [oldId, id] of Object.entries(LEGACY_IDS)) {
    const binding = raw[oldId] as Record<string, unknown> | undefined;
    const value = binding?.[mac ? "mac" : /win/i.test(navigator.platform) ? "windows" : "linux"];
    if (typeof value !== "string") continue;
    const names: Record<string, string> = { Command: "Mod", Ctrl: mac ? "Ctrl" : "Mod", Delete: "Backspace" };
    const shortcut = value.split("+").map((part) => names[part] ?? part).join("+");
    if (shortcut !== DEFAULTS.get(id)) overrides[id] = shortcut;
  }
  return overrides;
}
