import type { Point, Shape } from "../bpmn/snippet";

/** Messages between the content script and the bridge, which runs inside Signavio's page. */
export type SelectedItem = { id: string; stencil: string; tasktype: string; name: string };
export type ViewRect = { left: number; top: number; right: number; bottom: number };
export type Selection = { items: SelectedItem[]; shapes: Shape[]; anchor: ViewRect | null };

export type Methods = {
  selection: { params: null; result: Selection };
  insert: { params: { shapes: Shape[] }; result: { count: number; intoPool: boolean } };
  setType: { params: { ids: string[]; stencil: string; tasktype?: string }; result: { changed: number } };
  readClipboard: { params: null; result: unknown };
  writeClipboard: { params: { value: unknown }; result: null };
};
export type Method = keyof Methods;

export type BridgeRequest = { app: "sigtastic"; to: "page"; id: string; method: Method; params: unknown };
export type BridgeResponse = { app: "sigtastic"; to: "content"; id: string; result?: unknown; error?: string };
export type { Point };
