/**
 * The only file that touches Signavio's internals. Everything goes through the editor's own plugin
 * facade, so inserts and type changes are regular commands: undoable and saved like manual edits.
 */
import {
  BPMN_NAMESPACE, isEdge, rectOf, snippetRect, translate, withFreshIds, type Point, type Rect, type Shape,
} from "../bpmn/snippet";
import { orient, poolAsLanes } from "../bpmn/swimlanes";
import type { SaveResult, SelectedItem, Selection } from "./protocol";

/* The parts of the Oryx API used here. */
type OryxBounds = { upperLeft(): Point; lowerRight(): Point };
type OryxStencil = {
  id(): string;
  idWithoutNs(): string;
  type(): "node" | "edge";
  properties(): { id(): string; value(): unknown }[];
};
type OryxDocker = { getDockedShape(): OryxShape | undefined; bounds: { center(): Point } };
type OryxShape = {
  resourceId: string;
  node: SVGElement;
  parent: OryxShape | null;
  dockers: OryxDocker[];
  getStencil(): OryxStencil;
  getProperty(name: string): unknown;
  setProperty(name: string, value: unknown): void;
  getChildShapes(deep?: boolean): OryxShape[];
  absoluteBounds(): OryxBounds;
  bounds: OryxBounds;
  toJSON(): Shape;
};
type OryxCanvas = OryxShape & {
  getRootNode(): SVGElement;
  getZoom(): number;
  getOrientation?(): string;
  getAbstractShapesAtPosition(point: Point): OryxShape[];
  update(): void;
};
type Facade = {
  getCanvas(): OryxCanvas;
  getSelection(): OryxShape[];
  setSelection(shapes: OryxShape[]): void;
  getStencilSets(): { values(): { stencil(id: string): OryxStencil | undefined; namespace(): string }[] };
  getRules(): { canContain(args: Record<string, unknown>): boolean };
  importJSON(json: unknown): OryxShape[] | null;
  executeCommands(commands: { execute(): void; rollback(): void }[]): void;
  getModelMetaData(): { new?: boolean; revision: number | string; name: string };
  raiseEvent(event: { type: string; successClb?: () => void }): void;
  eventCoordinates(event: { clientX: number; clientY: number }): Point;
};
type PageWindow = Window & { Ext?: { ComponentMgr?: { all?: { items?: { facade?: Facade }[] } } } };

const page = window as unknown as PageWindow;

/* ------------------------------------------------------------------ access */

let cached: Facade | null = null;

const findFacade = (): Facade | null => {
  if (cached?.getCanvas()?.getRootNode()?.isConnected) return cached;
  cached = page.Ext?.ComponentMgr?.all?.items?.find(
    (component) => typeof component?.facade?.executeCommands === "function" && component.facade.getCanvas?.(),
  )?.facade ?? null;
  return cached;
};

/** The editor may still be starting, so give it a moment before giving up. */
async function editor(): Promise<Facade> {
  const isEditor = /\/editor/.test(location.pathname);
  const deadline = performance.now() + (isEditor ? 15_000 : 0);
  let facade = findFacade();
  while (!facade && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    facade = findFacade();
  }
  if (!facade) throw new Error(isEditor ? "The editor hasn't finished loading." : "Open a diagram in the editor first.");
  if (facade.getCanvas().getStencil().id().split("#")[0] !== BPMN_NAMESPACE.slice(0, -1)) {
    throw new Error("Sigtastic only works in BPMN 2.0 diagrams.");
  }
  return facade;
}

const stencilOf = (facade: Facade, id: string): OryxStencil | undefined =>
  facade.getStencilSets().values()[0]?.stencil(BPMN_NAMESPACE + id);

const absoluteRect = (shape: OryxShape): Rect => {
  const bounds = shape.absoluteBounds();
  return rectOf({ upperLeft: bounds.upperLeft(), lowerRight: bounds.lowerRight() });
};

const kindOf = (shape: OryxShape): string => shape.getStencil().idWithoutNs();

/* ----------------------------------------------------------------- pointer */

let lastPointer: Point | null = null;

export function trackPointer(): void {
  window.addEventListener("mousemove", (event) => {
    if (event.target instanceof Element && event.target.closest(".ORYX_Editor")) {
      lastPointer = { x: event.clientX, y: event.clientY };
    }
  }, { capture: true, passive: true });
}

const viewport = (canvas: OryxCanvas): DOMRect | null =>
  canvas.getRootNode().closest(".canvas-container, .ORYX_Editor")?.getBoundingClientRect() ?? null;

/** Where a new element goes: under the mouse like Signavio's own paste, otherwise mid-screen. */
const insertPoint = (facade: Facade): Point => {
  const view = viewport(facade.getCanvas());
  const inside = view && lastPointer &&
    lastPointer.x > view.left && lastPointer.x < view.right && lastPointer.y > view.top && lastPointer.y < view.bottom;
  const client = inside ? lastPointer! : view
    ? { x: view.left + view.width / 2, y: view.top + view.height / 2 }
    : { x: innerWidth / 2, y: innerHeight / 2 };
  const { x, y } = facade.eventCoordinates({ clientX: client.x, clientY: client.y });
  return { x, y };
};

/* --------------------------------------------------------------- selection */

/** Properties that still have their default value add nothing, so they aren't stored. */
const compactProperties = (facade: Facade, shape: Shape): void => {
  const stencil = stencilOf(facade, shape.stencil.id);
  const defaults = new Map(stencil?.properties().map((property) => [property.id(), property.value()]));
  shape.properties = Object.fromEntries(
    Object.entries(shape.properties).filter(([key, value]) => value != null && value !== (defaults.get(key) ?? "")),
  );
  shape.childShapes.forEach((child) => compactProperties(facade, child));
};

const selectedShapes = (facade: Facade): Shape[] => {
  const selection = facade.getSelection();
  const chosen = new Set(selection.filter((shape) => shape.getStencil().type() === "node"));
  const hasChosenAncestor = (shape: OryxShape): boolean => {
    for (let parent = shape.parent; parent; parent = parent.parent) if (chosen.has(parent)) return true;
    return false;
  };
  const tops = [...chosen].filter((shape) => !hasChosenAncestor(shape));
  const included = new Set(tops.flatMap((shape) => [shape, ...shape.getChildShapes(true)]));

  // Events attached to a chosen task come along, even when they weren't clicked themselves.
  for (const shape of facade.getCanvas().getChildShapes(true)) {
    const host = shape.getStencil().type() === "node" && shape.dockers.length === 1 && shape.dockers[0]!.getDockedShape();
    if (host && included.has(host) && !included.has(shape)) {
      included.add(shape);
      tops.push(shape);
    }
  }

  const nodes = tops.map((shape) => {
    const json = structuredClone(JSON.parse(JSON.stringify(shape.toJSON()))) as Shape;
    const bounds = shape.absoluteBounds();
    const point = ({ x, y }: Point): Point => ({ x, y });
    json.bounds = { upperLeft: point(bounds.upperLeft()), lowerRight: point(bounds.lowerRight()) };
    return json;
  });

  const edges = facade.getCanvas().getChildShapes(true).filter((shape) => shape.getStencil().type() === "edge").flatMap((shape) => {
    const ends = [shape.dockers.at(0)!, shape.dockers.at(-1)!].map((docker) => {
      const docked = docker.getDockedShape();
      return docked && included.has(docked);
    });
    if (!ends.every(Boolean) && !selection.includes(shape)) return [];
    const json = JSON.parse(JSON.stringify(shape.toJSON())) as Shape;
    // An end whose shape isn't part of the selection stays where it is on the canvas.
    const fix = (index: number, docker: OryxDocker): void => {
      const { x, y } = docker.bounds.center();
      json.dockers[index] = { x, y };
    };
    if (!ends[0]) fix(0, shape.dockers.at(0)!);
    if (!ends[1]) {
      fix(json.dockers.length - 1, shape.dockers.at(-1)!);
      json.outgoing = [];
      delete json.target;
    }
    return [json];
  });

  const shapes = [...nodes, ...edges];
  const ids = new Set([...included].map((shape) => shape.resourceId).concat(edges.map((edge) => edge.resourceId)));
  const clean = (shape: Shape): void => {
    shape.outgoing = shape.outgoing.filter((ref) => ids.has(ref.resourceId));
    shape.childShapes.forEach(clean);
  };
  shapes.forEach(clean);
  shapes.forEach((shape) => compactProperties(facade, shape));
  return shapes;
};

export async function selection(): Promise<Selection> {
  const facade = await editor();
  const shapes = facade.getSelection();
  const items = shapes.map((shape): SelectedItem => ({
    id: shape.resourceId,
    stencil: kindOf(shape),
    tasktype: String(shape.getProperty("tasktype") ?? ""),
    name: String(shape.getProperty("name") ?? ""),
  }));
  const rects = shapes.map((shape) => shape.node.getBoundingClientRect()).filter((rect) => rect.width || rect.height);
  const anchor = rects.length === 0 ? null : {
    left: Math.min(...rects.map((r) => r.left)), top: Math.min(...rects.map((r) => r.top)),
    right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)),
  };
  return { items, shapes: selectedShapes(facade), anchor };
}

/* ------------------------------------------------------------------ insert */

const GRID = 10;
const snap = (value: number): number => Math.round(value / GRID) * GRID;

export async function insert({ shapes: source }: { shapes: Shape[] }): Promise<{ count: number; intoPool: boolean }> {
  const facade = await editor();
  const canvas = facade.getCanvas();
  const vertical = canvas.getOrientation?.() === "vertical";
  let shapes = orient(withFreshIds(source), vertical);

  const unknown = shapes.find((shape) => !stencilOf(facade, shape.stencil.id));
  if (unknown) throw new Error(`This Signavio workspace has no element “${unknown.stencil.id}”.`);

  const point = insertPoint(facade);
  const below = canvas.getAbstractShapesAtPosition(point);
  const nodes = shapes.filter((shape) => !isEdge(shape));
  const targetPool = below.find((shape) => /Pool$/.test(kindOf(shape)) && !kindOf(shape).startsWith("Collapsed"));
  const intoPool = Boolean(targetPool) && nodes.length === 1 && /^(Vertical)?Pool$/.test(nodes[0]!.stencil.id);

  if (intoPool) {
    shapes = poolAsLanes(shapes, { id: targetPool!.resourceId, rect: absoluteRect(targetPool!) }, vertical);
  } else {
    const box = snippetRect(shapes);
    let dx = Math.max(GRID - box.x, snap(point.x - box.w / 2) - box.x);
    let dy = Math.max(GRID - box.y, snap(point.y - box.h / 2) - box.y);

    // Inserting twice without moving the mouse shouldn't hide the first one.
    const taken = new Set(canvas.getChildShapes(true).filter((shape) => shape.getStencil().type() === "node").map((shape) => {
      const { x, y } = shape.absoluteBounds().upperLeft();
      return `${kindOf(shape)}:${Math.round(x)}:${Math.round(y)}`;
    }));
    const lead = nodes[0];
    while (lead && taken.has(`${lead.stencil.id}:${Math.round(lead.bounds.upperLeft.x + dx)}:${Math.round(lead.bounds.upperLeft.y + dy)}`)) {
      dx += GRID * 2;
      dy += GRID * 2;
    }
    shapes = translate(shapes, dx, dy);

    // Deepest shape under the mouse that may hold all of it: a lane, a subprocess, or just the canvas.
    const container = [...below].reverse().find((candidate) => candidate !== canvas && nodes.length > 0 && nodes.every(
      (node) => facade.getRules().canContain({ containingShape: candidate, containedStencil: stencilOf(facade, node.stencil.id) }),
    ));
    if (container) {
      const { x, y } = container.absoluteBounds().upperLeft();
      shapes = shapes.map((shape) => (isEdge(shape) ? shape : {
        ...shape,
        parent: { resourceId: container.resourceId },
        bounds: {
          upperLeft: { x: shape.bounds.upperLeft.x - x, y: shape.bounds.upperLeft.y - y },
          lowerRight: { x: shape.bounds.lowerRight.x - x, y: shape.bounds.lowerRight.y - y },
        },
      }));
    }
  }

  const added = facade.importJSON({ childShapes: shapes, stencilset: { namespace: BPMN_NAMESPACE } });
  if (!added?.length) throw new Error("Signavio did not accept this component.");
  return { count: added.length, intoPool };
}

/* ------------------------------------------------------------- change type */

type MorphPlugin = { facade: Facade; morphMenu: { hide(): void }; morphShape(shape: OryxShape, stencil: OryxStencil): void };
type WebpackRequire = { c?: Record<string, { exports?: Record<string, unknown> }> };

let morphPrototype: object | null = null;

/**
 * Signavio's shape menu knows how to turn one element into another and keep its connections.
 * The plugin isn't reachable through the facade, but its class is in the module cache.
 */
const findMorphPlugin = (facade: Facade): MorphPlugin | null => {
  if (!morphPrototype) {
    for (const name of Object.keys(window).filter((key) => key.startsWith("webpackChunk"))) {
      const chunks = (window as unknown as Record<string, unknown>)[name];
      if (!Array.isArray(chunks)) continue;
      let require: WebpackRequire | undefined;
      chunks.push([[Symbol("sigtastic")], {}, (value: WebpackRequire) => { require = value; }]);
      for (const module of Object.values(require?.c ?? {})) {
        for (const key of ["default", "A"]) {
          let candidate: unknown;
          try {
            candidate = module.exports?.[key];
          } catch {
            continue;
          }
          const prototype = typeof candidate === "function" ? (candidate.prototype as Partial<MorphPlugin> & { createMorphMenu?: unknown }) : null;
          if (typeof prototype?.morphShape === "function" && typeof prototype.createMorphMenu === "function") morphPrototype = prototype;
        }
      }
      if (morphPrototype) break;
    }
  }
  if (!morphPrototype) return null;
  // Only the two fields morphShape needs; the real plugin instance stays untouched.
  return Object.assign(Object.create(morphPrototype) as MorphPlugin, { facade, morphMenu: { hide() {} } });
};

export async function setType({ ids, stencil: stencilId, tasktype }: { ids: string[]; stencil: string; tasktype?: string }): Promise<{ changed: number }> {
  const facade = await editor();
  const stencil = stencilOf(facade, stencilId);
  if (!stencil) throw new Error("This type isn't available in your Signavio workspace.");
  const find = (id: string): OryxShape | undefined => facade.getCanvas().getChildShapes(true).find((shape) => shape.resourceId === id);
  let changed = 0;

  for (const id of ids) {
    const shape = find(id);
    if (!shape || kindOf(shape) === stencilId) continue;
    const plugin = findMorphPlugin(facade);
    if (!plugin) throw new Error("Signavio changed how types work, so only task types can be switched right now.");
    plugin.morphShape(shape, stencil);
    changed += 1;
  }

  if (tasktype) {
    const targets = ids.map(find).filter((shape): shape is OryxShape => shape !== undefined && kindOf(shape) === "Task")
      .map((shape) => ({ shape, before: shape.getProperty("tasktype") }))
      .filter(({ before }) => before !== tasktype);
    if (targets.length > 0) {
      const apply = (value: (target: { before: unknown }) => unknown): void => {
        for (const target of targets) target.shape.setProperty("oryx-tasktype", value(target));
        facade.getCanvas().update();
      };
      facade.executeCommands([{ execute: () => apply(() => tasktype), rollback: () => apply((target) => target.before) }]);
      changed += targets.length;
    }
  }
  facade.setSelection(ids.map(find).filter((shape) => shape !== undefined));
  return { changed };
}

/* --------------------------------------------------------------- clipboard */

/** Signavio's server wants the session token from this cookie as a header. */
const request = (url: string, init: RequestInit): Promise<Response> => {
  const token = document.cookie.split("; ").find((cookie) => cookie.startsWith("token="))?.slice(6) ?? "";
  return fetch(url, {
    ...init, credentials: "same-origin", headers: { "x-signavio-id": token, "x-requested-with": "XMLHttpRequest", accept: "application/json" },
  });
};

const clipboardRequest = async (init: RequestInit): Promise<Response> => {
  const response = await request("/p/clipboard", init);
  if (!response.ok) throw new Error(response.status === 401 ? "Your Signavio session has expired. Reload the page." : `Signavio's clipboard answered with ${response.status}.`);
  return response;
};

export async function readClipboard(): Promise<unknown> {
  const data = await (await clipboardRequest({ method: "GET" })).json() as { value_json?: string; namespace?: string } | null;
  if (!data?.value_json || data.namespace !== BPMN_NAMESPACE) return null;
  return JSON.parse(data.value_json) as unknown;
}

export async function writeClipboard({ value }: { value: unknown }): Promise<null> {
  await clipboardRequest({ method: "POST", body: new URLSearchParams({ value_json: JSON.stringify(value), namespace: BPMN_NAMESPACE }) });
  return null;
}

/* ------------------------------------------------------------------- save */

/** Signavio's own "unsaved changes" check, the one behind the browser's warning when you leave. */
const hasUnsavedChanges = (): boolean => {
  try {
    return Boolean(window.onbeforeunload?.call(window, new Event("beforeunload") as BeforeUnloadEvent));
  } catch {
    return false;
  }
};

export async function unsaved(): Promise<boolean> {
  return findFacade() !== null && hasUnsavedChanges();
}

/** Signavio's save dialog and messages put a mask over the page. */
const dialogOpen = (): boolean => document.querySelector("#edit_model") !== null ||
  [...document.querySelectorAll<HTMLElement>(".ext-el-mask, .x-window-dlg")].some((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");

const SAVE_TIMEOUT = 90_000;

/**
 * Saves with Signavio's own save command, so revision, title and "unsaved" mark stay right. That command asks
 * questions when others saved in the meantime or when saving publishes; those cases are left to the user.
 */
export async function save(): Promise<SaveResult> {
  const facade = await editor();
  if (!hasUnsavedChanges()) return { state: "saved" };
  if (dialogOpen()) return { state: "waiting" };
  const blocked = (reason: string): SaveResult => ({ state: "blocked", reason });
  const model = facade.getModelMetaData();
  if (model.new) return blocked("Save this diagram once yourself, then auto-save takes over.");
  if (new URLSearchParams(location.search).has("revision")) return blocked("Auto-save is paused: this is an older version of the diagram.");

  let stored: { revision?: number | string; name?: string; autoPublish?: boolean; isAlreadyPublished?: boolean };
  try {
    const url = new URL(location.href);
    url.pathname = url.pathname.replace(/\/editor$/, "/editordata");
    url.searchParams.set("_dc", String(Date.now()));
    url.hash = "";
    const response = await request(url.href, { method: "GET" });
    if (response.status === 401) return blocked("Auto-save is paused: log in to Signavio again in a new tab.");
    if (response.status === 403) return blocked("Auto-save is paused: you can't save this diagram.");
    if (!response.ok) return { state: "offline" };
    stored = await response.json() as typeof stored;
  } catch {
    return { state: "offline" };
  }
  if (stored.revision === undefined) return { state: "offline" };
  if (String(stored.revision) !== String(model.revision)) return blocked("Auto-save is paused: this diagram was also changed somewhere else. Save it yourself to decide what to keep.");
  if (stored.isAlreadyPublished) {
    const name = new DOMParser().parseFromString(stored.name ?? "", "text/html").body.textContent;
    if (stored.autoPublish || name !== model.name) return blocked("Auto-save is paused: saving would publish your changes right away.");
  }
  if (dialogOpen()) return { state: "waiting" };

  return new Promise((resolve) => {
    // Signavio shows its own message when saving fails, but doesn't tell us.
    const timer = window.setTimeout(() => resolve(blocked("Auto-save is paused: Signavio didn't confirm the last save.")), SAVE_TIMEOUT);
    facade.raiseEvent({ type: "file.dosave", successClb: () => {
      window.clearTimeout(timer);
      resolve({ state: "saved" });
    } });
  });
}
