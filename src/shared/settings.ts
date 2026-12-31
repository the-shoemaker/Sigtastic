import { ACTIONS, migrateShortcuts, type ShortcutOverrides } from "./shortcuts";

export type Theme = "dark" | "light" | "system";
export const AUTO_SAVE_MINUTES = [1, 3, 5, 10] as const;
export type AutoSaveMinutes = 0 | (typeof AUTO_SAVE_MINUTES)[number];
export type Settings = {
  version: 2;
  theme: Theme;
  /** Blur the diagram behind the panel. */
  blur: boolean;
  /** Minutes until unsaved changes are saved. 0 is off. */
  autoSave: AutoSaveMinutes;
  shortcuts: ShortcutOverrides;
};

export const SETTINGS_KEY = "settings";
export const defaultSettings = (): Settings => ({ version: 2, theme: "dark", blur: true, autoSave: 0, shortcuts: {} });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseSettings(raw: unknown): Settings {
  const settings = defaultSettings();
  if (!isRecord(raw)) return settings;
  const shortcuts = isRecord(raw.shortcuts) ? raw.shortcuts : {};
  if (raw.version !== 2) {
    const appearance = isRecord(raw.appearance) ? raw.appearance : {};
    if (typeof appearance.overlayBackdropBlur === "boolean") settings.blur = appearance.overlayBackdropBlur;
    const autoSave = isRecord(raw.autoSave) ? raw.autoSave : {};
    if (autoSave.enabled === true) {
      settings.autoSave = AUTO_SAVE_MINUTES.find((minutes) => minutes >= Number(autoSave.intervalMinutes)) ?? 5;
    }
    settings.shortcuts = migrateShortcuts(shortcuts);
    return settings;
  }
  if (raw.theme === "light" || raw.theme === "system") settings.theme = raw.theme;
  if (typeof raw.blur === "boolean") settings.blur = raw.blur;
  settings.autoSave = AUTO_SAVE_MINUTES.find((minutes) => minutes === raw.autoSave) ?? 0;
  for (const { id } of ACTIONS) {
    const value = shortcuts[id];
    if (typeof value === "string" && value) settings.shortcuts[id] = value;
  }
  return settings;
}

export const loadSettings = async (): Promise<Settings> =>
  parseSettings((await browser.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY]);

export const saveSettings = async (settings: Settings): Promise<void> => {
  await browser.storage.local.set({ [SETTINGS_KEY]: settings });
};

export function onSettingsChange(listener: (settings: Settings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[SETTINGS_KEY]) listener(parseSettings(changes[SETTINGS_KEY].newValue));
  });
}
