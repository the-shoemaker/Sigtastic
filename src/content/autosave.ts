import type { SaveResult } from "../page/protocol";

const CHECK_MS = 5_000;
/** Never in the middle of drawing or typing. */
const QUIET_MS = 3_000;
const RETRY_MS = 60_000;

type Options = {
  /** 0 is off. Read on every check, so a changed setting applies at once. */
  minutes: () => number;
  busy: () => boolean;
  unsaved: () => Promise<boolean>;
  save: () => Promise<SaveResult>;
  notify: (message: string, kind: "info" | "error") => void;
};

/**
 * Saves some minutes after the first unsaved change, so at most that much work can get lost and an
 * untouched diagram gets no new versions. What can't be saved is reported once, not on every try.
 */
export function startAutoSave({ minutes, busy, unsaved, save, notify }: Options): void {
  let dirtySince: number | null = null;
  let retryAt = 0;
  let blocked = false;
  let warned = false;
  let running = false;
  let pressed = false;
  let lastInput = 0;

  for (const type of ["keydown", "pointerdown", "pointerup", "pointercancel", "wheel"]) {
    window.addEventListener(type, () => {
      lastInput = Date.now();
      if (type.startsWith("pointer")) pressed = type === "pointerdown";
    }, { capture: true, passive: true });
  }
  window.addEventListener("blur", () => { pressed = false; });

  const check = async (): Promise<void> => {
    if (minutes() === 0 || !(await unsaved())) {
      dirtySince = null;
      retryAt = 0;
      blocked = false;
      warned = false;
      return;
    }
    dirtySince ??= Date.now();
    const now = Date.now();
    if (blocked || now < retryAt || now - dirtySince < minutes() * 60_000) return;
    if (pressed || now - lastInput < QUIET_MS || busy()) return;

    const result = await save();
    if (result.state === "saved") {
      dirtySince = null;
      warned = false;
      notify("Saved automatically", "info");
    } else if (result.state === "blocked") {
      blocked = true;
      notify(result.reason, "error");
    } else if (result.state === "offline") {
      retryAt = Date.now() + RETRY_MS;
      if (!warned) notify("Auto-save can't reach Signavio. It keeps trying.", "error");
      warned = true;
    }
  };

  window.setInterval(() => {
    if (running) return;
    running = true;
    check().catch((error: unknown) => {
      blocked = true;
      notify(error instanceof Error ? error.message : String(error), "error");
    }).finally(() => { running = false; });
  }, CHECK_MS);
}
