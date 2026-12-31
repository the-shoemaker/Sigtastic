import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { startAutoSave } from "../src/content/autosave";
import type { SaveResult } from "../src/page/protocol";
import { parseSettings } from "../src/shared/settings";

const setup = (minutes = 1) => {
  const state = { minutes, dirty: false, busy: false, result: { state: "saved" } as SaveResult };
  const target = new EventTarget();
  vi.stubGlobal("window", Object.assign(target, { setInterval: globalThis.setInterval }));
  const save = vi.fn(async () => {
    if (state.result.state === "saved") state.dirty = false;
    return state.result;
  });
  const notify = vi.fn();
  startAutoSave({ minutes: () => state.minutes, busy: () => state.busy, unsaved: async () => state.dirty, save, notify });
  return { state, save, notify, input: (type: string) => target.dispatchEvent(new Event(type)), wait: (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000) };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("saves once after a change, and never an untouched diagram", async () => {
  const { state, save, wait } = setup();
  await wait(600);
  expect(save).not.toHaveBeenCalled();
  state.dirty = true;
  await wait(55);
  expect(save).not.toHaveBeenCalled();
  await wait(600);
  expect(save).toHaveBeenCalledTimes(1);
});

test("off means off", async () => {
  const { state, save, wait } = setup(0);
  state.dirty = true;
  await wait(3600);
  expect(save).not.toHaveBeenCalled();
});

test("saving by hand restarts the clock", async () => {
  const { state, save, wait } = setup();
  state.dirty = true;
  await wait(50);
  state.dirty = false;
  await wait(10);
  state.dirty = true;
  await wait(50);
  expect(save).not.toHaveBeenCalled();
});

test("waits while something is being dragged or the panel is open", async () => {
  const { state, save, input, wait } = setup();
  state.dirty = true;
  input("pointerdown");
  await wait(120);
  expect(save).not.toHaveBeenCalled();
  input("pointerup");
  state.busy = true;
  await wait(60);
  expect(save).not.toHaveBeenCalled();
  state.busy = false;
  await wait(10);
  expect(save).toHaveBeenCalledTimes(1);
});

test("a conflict is reported once and stops until the user has saved", async () => {
  const { state, save, notify, wait } = setup();
  state.dirty = true;
  state.result = { state: "blocked", reason: "Changed elsewhere" };
  await wait(900);
  expect(save).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledTimes(1);
  state.dirty = false;
  await wait(10);
  state.dirty = true;
  state.result = { state: "saved" };
  await wait(80);
  expect(save).toHaveBeenCalledTimes(2);
});

test("offline: keeps trying, says so once", async () => {
  const { state, save, notify, wait } = setup();
  state.dirty = true;
  state.result = { state: "offline" };
  await wait(300);
  expect(save.mock.calls.length).toBeGreaterThan(2);
  expect(notify).toHaveBeenCalledTimes(1);
  state.result = { state: "saved" };
  await wait(70);
  expect(notify).toHaveBeenLastCalledWith("Saved automatically", "info");
});

test("the setting: off by default, taken over from version 0.1, nonsense ignored", () => {
  expect(parseSettings(undefined).autoSave).toBe(0);
  expect(parseSettings({ version: 2, autoSave: 3 }).autoSave).toBe(3);
  expect(parseSettings({ version: 2, autoSave: 0.01 }).autoSave).toBe(0);
  expect(parseSettings({ version: 1, autoSave: { enabled: true, intervalMinutes: 2 } }).autoSave).toBe(3);
  expect(parseSettings({ version: 1, autoSave: { enabled: false, intervalMinutes: 2 } }).autoSave).toBe(0);
});
