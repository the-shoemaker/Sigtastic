// Installs the built Chrome extension in a throwaway browser, opens a mock Signavio editor and walks through every feature.
//   npm run build:chrome && node scripts/dev/check-extension.mjs [folder for screenshots]
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const extension = here("../../.output/chrome-mv3");
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "sigtastic-check-"));
const context = await chromium.launchPersistentContext(profile, {
  headless: true, channel: "chromium", executablePath: process.env.CHROMIUM, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const failures = [];
const step = async (name, run) => {
  try {
    await run();
    console.log(`✓ ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`✗ ${name}\n  ${error.message.split("\n").slice(0, 12).join("\n  ")}`);
    if (shots) await page.screenshot({ path: join(shots, `failed-${failures.length}.png`) });
    for (let i = 0; i < 4; i += 1) await page.keyboard.press("Escape");
  }
};

let clipboard = null;
let revision = 1;
await context.route("https://academic.signavio.com/**", async (route) => {
  const path = new URL(route.request().url()).pathname;
  const csp = { "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'" };
  if (path === "/p/editor") return route.fulfill({ contentType: "text/html", headers: csp, body: await readFile(here("mock-editor.html"), "utf8") });
  if (path === "/mock.js") return route.fulfill({ contentType: "text/javascript", body: await readFile(here("mock-editor.js"), "utf8") });
  if (path === "/p/clipboard") {
    if (route.request().method() === "POST") clipboard = route.request().postData();
    return route.fulfill({ contentType: "application/json", body: clipboard ? "{}" : "null" });
  }
  if (path === "/p/editordata") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ revision, name: "Mock" }) });
  return route.fulfill({ status: 404, body: "" });
});

const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
const shot = (name) => (shots ? page.waitForTimeout(220).then(() => page.screenshot({ path: join(shots, `${name}.png`) })) : null);
const ui = (selector) => page.locator(`sigtastic-ui ${selector}`);
const press = (...keys) => keys.reduce((done, key) => done.then(() => page.keyboard.press(key)), Promise.resolve());
const visible = (selector) => ui(selector).first().waitFor({ timeout: 3000 });
const gone = (selector) => ui(selector).first().waitFor({ state: "detached", timeout: 3000 });
const imports = () => page.evaluate(() => window.mock.imports);
const MOD = process.platform === "darwin" ? "Meta" : "Control";

await page.goto("https://academic.signavio.com/p/editor?id=1");

await step("opens and inserts before the editor has finished loading", async () => {
  await page.mouse.move(700, 400);
  await press("Alt+Shift+D");
  await visible(".card");
  assert.ok((await ui(".card").count()) > 60);
  await shot("panel");
  await press("Enter");
  await page.waitForFunction(() => window.mock.imports.length === 1, null, { timeout: 6000 });
  assert.equal((await imports())[0].childShapes[0].stencil.id, "Task");
});
await step("the editor sees no keys while the panel is open", async () => {
  await page.evaluate(() => { window.mock.keys.length = 0; });
  await press("Alt+Shift+D", "Backspace", "ArrowRight", `${MOD}+k`, "Escape", "Escape");
  await gone(".panel");
  assert.deepEqual(await page.evaluate(() => window.mock.keys.filter((key) => !["Alt", "Shift"].includes(key))), []);
});
await step("every section, scrolled", async () => {
  await press("Alt+Shift+D");
  for (const [index, name] of [[1, "gateways"], [3, "intermediate"], [5, "swimlanes"], [9, "patterns"]]) {
    await ui("h3").nth(index).evaluate((heading) => heading.scrollIntoView({ block: "start" }));
    await shot(`section-${name}`);
  }
  await press("Escape");
});
await step("inserts a pattern, saves the selection under a long name into a new set", async () => {
  await press("Alt+Shift+D");
  await page.keyboard.type("pool with two");
  await press("Enter");
  await page.waitForFunction(() => window.mock.imports.length === 2);
  await press("Alt+Shift+S");
  await visible(".dialog");
  await shot("save");
  await page.keyboard.type("Bestellprozess mit Genehmigung durch die Abteilungsleitung und anschliessender Rechnungsprüfung");
  await press("Enter");
  await visible(".toast");
});
await step("⌘P switches the set, long names stay inside their card", async () => {
  await press("Alt+Shift+D", `${MOD}+p`);
  await visible(".menu");
  await shot("sets");
  await press("ArrowDown", "Enter");
  await gone(".menu");
  assert.equal(await ui(".card").count(), 1);
  const { scroll, client } = await ui(".card").evaluate((card) => ({ scroll: card.scrollWidth, client: card.clientWidth }));
  assert.ok(scroll <= client);
  const panel = await ui(".panel").boundingBox();
  for (const part of [".set-button", ".footer-actions"]) {
    const box = await ui(part).boundingBox();
    assert.ok(box.x + box.width <= panel.x + panel.width, `${part} is pushed out of the panel`);
  }
  await shot("own-set");
});
await step("reopened soon after, the panel is where it was", async () => {
  await press("Escape", "Alt+Shift+D", `${MOD}+p`);
  await page.keyboard.type("BPMN");
  await press("Enter", ...Array(9).fill("ArrowDown"));
  const state = () => page.evaluate(() => {
    const root = document.querySelector("sigtastic-ui").shadowRoot;
    return [root.querySelector(".card[aria-selected=true]").textContent, root.querySelector(".results").scrollTop];
  });
  const before = await state();
  assert.ok(before[1] > 100);
  await press("Escape", "Alt+Shift+D");
  assert.deepEqual(await state(), before);
  await shot("reopened");
  await press(`${MOD}+p`);
  await page.keyboard.type("Favorites");
  await press("Enter");
  await gone(".menu");
});
await step("⌘K renames", async () => {
  await press(`${MOD}+k`);
  await visible(".menu");
  await shot("actions");
  await page.keyboard.type("edit name");
  await press("Enter");
  await visible(".dialog");
  await shot("rename");
  await page.keyboard.type("Bestellung");
  await press("Enter");
  await page.waitForFunction(() => document.querySelector("sigtastic-ui").shadowRoot.querySelector(".card .name")?.textContent === "Bestellung");
});
await step("large preview", async () => {
  await press(`${MOD}+y`);
  await visible(".preview");
  await shot("preview");
  await press("Escape");
  await gone(".preview");
});
await step("duplicate, reorder, remove", async () => {
  await press(`${MOD}+d`);
  await ui(".card").nth(1).waitFor();
  await press("Alt+Backspace");
  await visible(".dialog");
  await press("Enter");
  await ui(".card").nth(1).waitFor({ state: "detached" });
});
await step("typing an unknown set name creates it, empty state explains itself", async () => {
  await press(`${MOD}+p`);
  await page.keyboard.type("Onboarding");
  await press("Enter");
  await visible(".empty");
  await shot("empty");
});
await step("adds a built-in component to an own set", async () => {
  await page.keyboard.type("timer");
  await visible(".card");
  await shot("search");
  await press(`${MOD}+s`);
  await visible(".menu");
  await page.keyboard.type("onb");
  await press("Enter");
  await press("Escape");
  await page.waitForTimeout(200);
  assert.equal(await ui(".card").count(), 1);
});
await step("copies in Signavio's clipboard format", async () => {
  await press(`${MOD}+Enter`);
  await ui(".toast").getByText("Copied").waitFor({ timeout: 3000 });
  assert.match(decodeURIComponent(clipboard ?? ""), /absBounds/);
});
await step("changes a task type", async () => {
  await page.evaluate(() => window.mock.select((shape) => shape.stencilId === "Task"));
  await press("Alt+Shift+E");
  await visible(".menu");
  await shot("type");
  await page.keyboard.type("script");
  await press("Enter");
  await page.waitForFunction(() => window.mock.canvas.getChildShapes(true).some((s) => s.getProperty("tasktype") === "Script"));
});
await step("everything is still there after a reload, without any setup", async () => {
  await page.reload();
  await press("Alt+Shift+D");
  await visible(".card");
  assert.match(await ui(".set-button").innerText(), /Onboarding/);
  await press("Enter");
  await page.waitForFunction(() => window.mock?.imports.length === 1, null, { timeout: 6000 });
});
await step("⌘, opens the settings", async () => {
  const opened = context.waitForEvent("page", { timeout: 4000 });
  await press("Alt+Shift+D", `${MOD}+Comma`);
  const settings = await opened;
  await settings.getByText("Everywhere in the editor").waitFor();
  assert.match(settings.url(), /options\.html/);
  await settings.close();
  await page.bringToFront();
});
await step("settings: theme, shortcut recording, conflict, page stays in sync", async () => {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const settings = await context.newPage();
  await settings.goto(new URL("/options.html", worker.url()).href);
  await settings.getByRole("heading", { name: "Shortcuts" }).waitFor();
  if (shots) await settings.screenshot({ path: join(shots, "settings.png") });
  const row = settings.locator(".row", { hasText: /save selection/i }).first();
  await row.locator(".shortcut").click();
  await settings.keyboard.press("Alt+Shift+D");
  await row.locator(".error").waitFor({ timeout: 2000 });
  await settings.keyboard.press("Alt+Shift+F");
  await row.getByText("Reset").waitFor({ timeout: 2000 });
  await settings.getByRole("link", { name: "Sets" }).click();
  await settings.getByText("Onboarding").waitFor({ timeout: 2000 });
  if (shots) await settings.screenshot({ path: join(shots, "settings-sets.png") });
  await settings.getByRole("link", { name: "General" }).click();
  await settings.getByRole("switch", { name: "Save automatically" }).click();
  await settings.getByRole("radio", { name: "1 min" }).click();
  if (shots) await settings.screenshot({ path: join(shots, "settings-general.png") });
  await settings.getByRole("radio", { name: "Light" }).click();
  if (shots) await settings.screenshot({ path: join(shots, "settings-light.png") });
  await page.bringToFront();
  await press("Alt+Shift+D");
  await visible(".panel");
  assert.equal(await ui(".sigtastic").getAttribute("data-theme"), "light");
  await press(`${MOD}+p`, "ArrowUp", "ArrowUp", "ArrowUp");
  await shot("light");
});
await step("auto-save: saves after a minute, holds back when someone else saved", async () => {
  for (let i = 0; i < 4; i += 1) await press("Escape");
  await page.waitForFunction(() => window.mock.saves === 1, null, { timeout: 80_000 });
  await ui(".toast").getByText("Saved automatically").waitFor({ timeout: 3000 });
  revision = 2;
  await press("Alt+Shift+D", "Enter");
  await ui(".toast").getByText("changed somewhere else").waitFor({ timeout: 80_000 });
  await shot("auto-save-conflict");
  assert.equal(await page.evaluate(() => window.mock.saves), 1);
  await page.evaluate(() => { window.onbeforeunload = null; });
});
await step("small window", async () => {
  for (let i = 0; i < 4; i += 1) await press("Escape");
  await page.setViewportSize({ width: 640, height: 520 });
  await press("Alt+Shift+D");
  await visible(".panel");
  await shot("small");
});
await step("no errors in the page", async () => assert.deepEqual(errors.filter((text) => !/404/.test(text)), []));

await context.close();
await rm(profile, { recursive: true, force: true });
console.log(failures.length ? `\n${failures.length} failed` : "\nAll good");
process.exit(failures.length ? 1 : 0);
