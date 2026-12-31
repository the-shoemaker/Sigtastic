// Packs the built extension into one file that runs in a normal tab, without installing it.
//   npm run build:chrome && node scripts/dev/bundle-live.mjs <output.js>
// Signavio's security policy blocks scripts from localhost, so hand the file to the page through a file input
// (or paste it into the console). Storage is a stand-in in window.__sigtasticStorage and is gone after a reload.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const read = (path) => readFile(fileURLToPath(new URL(`../../.output/chrome-mv3/${path}`, import.meta.url)), "utf8");
const output = process.argv[2];
if (!output) throw new Error("Usage: node scripts/dev/bundle-live.mjs <output.js>");

const shim = `
  window.__sigtasticStorage ??= {};
  const data = window.__sigtasticStorage, listeners = [];
  const event = { addListener: f => listeners.push(f), removeListener: f => listeners.splice(listeners.indexOf(f), 1) };
  const local = {
    async get(keys) { const all = structuredClone(data); if (keys == null) return all;
      return Object.fromEntries([keys].flat().filter(k => k in all).map(k => [k, all[k]])); },
    async set(next) { const changes = {}; for (const [k, v] of Object.entries(structuredClone(next))) { changes[k] = { oldValue: data[k], newValue: v }; data[k] = v; }
      listeners.forEach(f => f(changes, "local")); },
    async remove(keys) { [keys].flat().forEach(k => delete data[k]); },
  };
  const chrome = { runtime: { id: "sigtastic-live", getURL: () => "/favicon.ico?sigtastic",
    sendMessage: async m => { (window.__sigtasticMessages ??= []).push(m); }, onMessage: event }, storage: { local, onChanged: event } };
  window.browser = chrome;
  // Signavio's Prototype.js breaks remove() on detached nodes. Real content scripts never see that patch.
  for (const type of [Element, HTMLElement, HTMLDivElement]) {
    const patched = type.prototype.remove;
    type.prototype.remove = function () { return this.parentNode ? patched.call(this) : undefined; };
  }
  // The bridge already runs, so its script tag only has to report that it loaded.
  const append = HTMLHeadElement.prototype.append;
  HTMLHeadElement.prototype.append = function (...nodes) {
    const [node] = nodes;
    if (node?.src?.includes("?sigtastic")) { queueMicrotask(() => node.onload()); return; }
    return append.apply(this, nodes);
  };
`;

await writeFile(output, `(() => {${await read("bridge.js")}})();\n(() => {${shim}\n${await read("content-scripts/content.js")}\n})();`);
