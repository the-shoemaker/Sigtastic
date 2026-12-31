import type { BridgeRequest, BridgeResponse } from "../src/page/protocol";
import * as signavio from "../src/page/signavio";

/** Runs inside Signavio's page, because only there the editor is reachable. */
export default defineUnlistedScript(() => {
  const handlers: Record<string, (params: never) => Promise<unknown>> = {
    selection: signavio.selection,
    insert: signavio.insert,
    setType: signavio.setType,
    readClipboard: signavio.readClipboard,
    writeClipboard: signavio.writeClipboard,
    unsaved: signavio.unsaved,
    save: signavio.save,
  };

  signavio.trackPointer();

  window.addEventListener("message", (event: MessageEvent<BridgeRequest>) => {
    const request = event.data;
    if (event.source !== window || request?.app !== "sigtastic" || request.to !== "page") return;
    const respond = (answer: Pick<BridgeResponse, "result" | "error">): void =>
      window.postMessage({ app: "sigtastic", to: "content", id: request.id, ...answer } satisfies BridgeResponse, location.origin);
    const handler = Object.hasOwn(handlers, request.method) ? handlers[request.method] : undefined;
    if (!handler) return respond({ error: "Unknown request" });
    handler(request.params as never).then(
      // Through JSON, so prototypes patched by Signavio's libraries never break the message.
      (result) => respond({ result: JSON.parse(JSON.stringify(result ?? null)) }),
      (error: unknown) => {
        console.error("[Sigtastic]", error);
        respond({ error: error instanceof Error ? error.message : String(error) });
      },
    );
  });
});
