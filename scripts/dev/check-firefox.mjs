// Installs the built Firefox add-on in a throwaway Firefox and checks the parts that differ from Chrome:
// loading the page script despite Signavio's security policy, keys, storage and the settings page.
//   npm run build:firefox && FIREFOX=/path/to/firefox node scripts/dev/check-firefox.mjs [screenshot folder]
// A Firefox for this: npx @puppeteer/browsers install firefox@stable --path <folder>
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const csp = "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'";
let clipboard = "";
const server = createServer(async (request, response) => {
  const path = request.url.split("?")[0];
  if (path === "/p/editor") return response.writeHead(200, { "content-type": "text/html", "content-security-policy": csp }).end(await readFile(here("mock-editor.html")));
  if (path === "/mock.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(await readFile(here("mock-editor.js")));
  if (path === "/p/clipboard") {
    for await (const chunk of request) clipboard += chunk;
    return response.writeHead(200, { "content-type": "application/json" }).end("{}");
  }
  if (path === "/p/editordata") return response.writeHead(200, { "content-type": "application/json" }).end('{"revision":1,"name":"Mock"}');
  response.writeHead(404).end();
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const profile = await realpath(await mkdtemp(join(tmpdir(), "sigtastic-firefox-")));
const browser = await puppeteer.launch({
  browser: "firefox", executablePath: process.env.FIREFOX, headless: true, userDataDir: profile, defaultViewport: { width: 1280, height: 800 },
  extraPrefsFirefox: { "network.dns.localDomains": "academic.signavio.com", "dom.securecontext.allowlist": "academic.signavio.com", "dom.security.https_first": false },
});
let failed = 0;
const step = async (name, run) => {
  try {
    await run();
    console.log(`✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`✗ ${name}\n  ${error.message}`);
  }
};
try {
  await browser.installExtension(here("../../.output/firefox-mv2"));
  const page = await browser.newPage();
  page.on("console", (message) => message.type() === "error" && console.log("  console:", message.text()));
  await page.goto(`http://academic.signavio.com:${server.address().port}/p/editor?id=1`);
  const chord = async (...keys) => {
    for (const key of keys) await page.keyboard.down(key);
    for (const key of keys.reverse()) await page.keyboard.up(key);
  };
  const MOD = process.platform === "darwin" ? "Meta" : "Control";
  const inside = (test, ...args) => page.waitForFunction(`(${test})(document.querySelector("sigtastic-ui")?.shadowRoot, ...${JSON.stringify(args)})`, { timeout: 6000 });

  await step("panel opens", async () => {
    await page.mouse.move(700, 400);
    await chord("Alt", "Shift", "KeyD");
    await inside((root) => root?.querySelectorAll(".card").length > 60);
    // Past the opening animation, to see the final look.
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (shots) await page.screenshot({ path: join(shots, "firefox.png") });
  });
  await step("inserts on a fresh page", async () => {
    await page.keyboard.press("Enter");
    await page.waitForFunction("window.mock.imports.length === 1", { timeout: 6000 });
  });
  await step("saves the selection", async () => {
    await chord("Alt", "Shift", "KeyS");
    await inside((root) => root?.querySelector(".dialog"));
    await page.keyboard.type("From Firefox");
    await page.keyboard.press("Enter");
    await inside((root) => /Saved/.test(root?.querySelector(".toast")?.textContent));
  });
  await step("copies", async () => {
    await chord("Alt", "Shift", "KeyD");
    await inside((root) => root?.querySelector(".card"));
    await chord(MOD, "Enter");
    await inside((root) => /Copied/.test(root?.querySelector(".toast")?.textContent));
    assert.match(decodeURIComponent(clipboard), /absBounds/);
  });
  await step("changes the type", async () => {
    await page.evaluate(() => window.mock.select((shape) => shape.stencilId === "Task"));
    await chord("Alt", "Shift", "KeyE");
    await inside((root) => root?.querySelector(".menu"));
    await page.keyboard.type("manual");
    await page.keyboard.press("Enter");
    await page.waitForFunction('window.mock.canvas.getChildShapes(true).some((s) => s.getProperty("tasktype") === "Manual")', { timeout: 6000 });
  });
  await step("auto-save's save", async () => {
    const answer = (method) => page.evaluate((method) => new Promise((resolve) => {
      window.addEventListener("message", ({ data }) => data.to === "content" && data.id === method && resolve(data.result));
      window.postMessage({ app: "sigtastic", to: "page", id: method, method, params: null }, location.origin);
    }), method);
    assert.equal(await answer("unsaved"), true);
    assert.deepEqual(await answer("save"), { state: "saved" });
    assert.equal(await page.evaluate(() => window.mock.saves), 1);
  });
  await step("keeps everything after a reload", async () => {
    await page.reload();
    await chord("Alt", "Shift", "KeyD");
    await inside((root) => root?.querySelector(".card"));
    await page.keyboard.type("from firefox");
    await inside((root) => [...root.querySelectorAll(".card .name")].some((name) => name.textContent === "From Firefox"));
  });
} finally {
  await browser.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} failed` : "\nAll good");
process.exit(failed ? 1 : 0);
