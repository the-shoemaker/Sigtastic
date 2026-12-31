import type { BridgeRequest, BridgeResponse, Method, Methods } from "../page/protocol";

const TIMEOUT = 20_000;
/** Longer than the page script waits for Signavio itself. */
const SAVE_TIMEOUT = 120_000;
const pending = new Map<string, { resolve: (value: never) => void; reject: (error: Error) => void }>();
let ready: Promise<void> | null = null;

export function startBridge(): void {
  window.addEventListener("message", (event: MessageEvent<BridgeResponse>) => {
    const response = event.data;
    if (event.source !== window || response?.app !== "sigtastic" || response.to !== "content") return;
    const request = pending.get(response.id);
    pending.delete(response.id);
    if (response.error) request?.reject(new Error(response.error));
    else request?.resolve(response.result as never);
  });
  ready = loadPageScript();
  ready.catch(() => {});
}

/**
 * Loaded by URL, not with WXT's injectScript: that one inlines the code in Firefox, where Signavio's
 * content security policy blocks it. Extension URLs are exempt from the page's policy.
 */
function loadPageScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = browser.runtime.getURL("/bridge.js");
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Sigtastic couldn't start on this page. Reload it and try again."));
    (document.head ?? document.documentElement).append(script);
    script.remove();
  });
}

export async function call<M extends Method>(method: M, params: Methods[M]["params"]): Promise<Methods[M]["result"]> {
  await ready;
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    window.setTimeout(() => {
      if (pending.delete(id)) reject(new Error("Signavio didn't answer. Reload the page and try again."));
    }, method === "save" ? SAVE_TIMEOUT : TIMEOUT);
    window.postMessage({ app: "sigtastic", to: "page", id, method, params } satisfies BridgeRequest, location.origin);
  });
}
