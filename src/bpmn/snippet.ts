/**
 * The one shape format used everywhere: the tree Signavio's own `toJSON()` / `importJSON()` speak.
 * Children live inside their parent (lanes in pools, tasks in lanes), edges are always top level.
 */
export const BPMN_NAMESPACE = "http://b3mn.org/stencilset/bpmn2.0#";

export type Point = { x: number; y: number };
export type Bounds = { upperLeft: Point; lowerRight: Point };
export type ShapeProps = Record<string, unknown>;

export type Shape = {
  resourceId: string;
  stencil: { id: string };
  properties: ShapeProps;
  bounds: Bounds;
  /** Edges: first/last are relative to the docked shape, or absolute when that end is loose. */
  dockers: Point[];
  outgoing: { resourceId: string }[];
  target?: { resourceId: string };
  childShapes: Shape[];
  [extra: string]: unknown;
};

export type Snippet = { shapes: Shape[] };
export type Rect = { x: number; y: number; w: number; h: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPoint = (value: unknown): value is Point =>
  isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y);

const isBounds = (value: unknown): value is Bounds =>
  isRecord(value) && isPoint(value.upperLeft) && isPoint(value.lowerRight);

const EDGE = /^(SequenceFlow|MessageFlow|Association)/;
export const isEdge = (shape: Shape): boolean => EDGE.test(shape.stencil.id);

export const newId = (): string => `sid-${crypto.randomUUID().toUpperCase()}`;

export const rectOf = (bounds: Bounds): Rect => {
  const { upperLeft: a, lowerRight: b } = bounds;
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
};

export function* walk(shapes: Shape[]): Generator<Shape> {
  for (const shape of shapes) {
    yield shape;
    yield* walk(shape.childShapes);
  }
}

/* ------------------------------------------------------------------ reading */

const readShape = (raw: unknown): Shape | null => {
  if (!isRecord(raw) || !isRecord(raw.stencil) || typeof raw.stencil.id !== "string") return null;
  const id = raw.stencil.id;
  return {
    ...raw,
    resourceId: typeof raw.resourceId === "string" && raw.resourceId ? raw.resourceId : newId(),
    stencil: { id: id.slice(id.indexOf("#") + 1) },
    properties: isRecord(raw.properties) ? raw.properties : {},
    bounds: isBounds(raw.bounds) ? raw.bounds : { upperLeft: { x: 0, y: 0 }, lowerRight: { x: 100, y: 80 } },
    dockers: Array.isArray(raw.dockers) ? raw.dockers.filter(isPoint).map(({ x, y }) => ({ x, y })) : [],
    outgoing: Array.isArray(raw.outgoing)
      ? raw.outgoing.filter((o): o is { resourceId: string } => isRecord(o) && typeof o.resourceId === "string")
      : [],
    childShapes: Array.isArray(raw.childShapes) ? raw.childShapes.map(readShape).filter((s) => s !== null) : [],
  };
};

/** Signavio's clipboard lists every shape flat, with its parent only as an id. Rebuild the tree. */
const fromClipboardShapes = (raw: unknown[]): Shape[] => {
  const entries = raw.flatMap((source) => {
    const shape = readShape(source);
    return shape && isRecord(source) ? [{ shape, source }] : [];
  });
  const byId = new Map(entries.map((entry) => [entry.shape.resourceId, entry]));
  const tops: Shape[] = [];

  for (const { shape, source } of entries) {
    const parentRef = isRecord(source.parent) ? source.parent : isRecord(source.oldParent) ? source.oldParent : null;
    const parent = typeof parentRef?.resourceId === "string" ? byId.get(parentRef.resourceId) : undefined;
    const nested = parent !== undefined && parent.shape !== shape && !isEdge(shape);
    const bounds = nested ? source.relBounds : source.absBounds;
    if (isBounds(bounds)) shape.bounds = bounds;

    if (isEdge(shape)) {
      const relative = Array.isArray(source.oldDockers) ? source.oldDockers.filter(isPoint) : shape.dockers;
      const absolute = Array.isArray(source.absDockers) ? source.absDockers.filter(isPoint) : [];
      const last = relative.length - 1;
      const loose = (id: unknown): boolean => typeof id !== "string" || !byId.has(id);
      shape.dockers = relative.map((point, index) => {
        const useAbsolute = (index === 0 && loose(source.sourceId)) || (index === last && loose(source.targetId));
        const { x, y } = (useAbsolute && absolute[index]) || point;
        return { x, y };
      });
    }
    (nested ? parent.shape.childShapes : tops).push(shape);
  }

  const order = (shape: Shape): number => Number(shape.parentIndex ?? 0);
  for (const { shape } of entries) shape.childShapes.sort((a, b) => order(a) - order(b));
  return tops;
};

const CLIPBOARD_FIELDS = [
  "relBounds", "absBounds", "oldDockers", "absDockers", "parent", "oldParent",
  "parentIndex", "sourceId", "targetId", "attachedTo",
];

/** Drops references that point outside the snippet, so nothing tries to connect to a foreign shape. */
const closeReferences = (shapes: Shape[]): Shape[] => {
  const ids = new Set([...walk(shapes)].map((shape) => shape.resourceId));
  for (const shape of walk(shapes)) {
    shape.outgoing = shape.outgoing.filter((ref) => ids.has(ref.resourceId)).map(({ resourceId }) => ({ resourceId }));
    if (shape.target && !ids.has(shape.target.resourceId)) delete shape.target;
    for (const field of CLIPBOARD_FIELDS) delete shape[field];
  }
  return shapes;
};

/** Accepts anything we ever stored or Signavio ever sent. Returns null when there is nothing usable. */
export function parseSnippet(raw: unknown): Snippet | null {
  if (!isRecord(raw)) return null;
  const list = Array.isArray(raw.shapes) ? raw.shapes : raw.childShapes;
  if (!Array.isArray(list) || list.length === 0) return null;
  const source = structuredClone(list) as unknown[];
  const isClipboard = source.some((shape) => isRecord(shape) && ("absBounds" in shape || "oldParent" in shape));
  const shapes = isClipboard
    ? fromClipboardShapes(source)
    : source.map(readShape).filter((shape) => shape !== null);
  return shapes.length > 0 ? { shapes: closeReferences(shapes) } : null;
}

/* ----------------------------------------------------------------- geometry */

/** Absolute origin of every shape's parent coordinate system, plus absolute rects of all nodes. */
export function absoluteRects(shapes: Shape[]): Map<string, Rect> {
  const rects = new Map<string, Rect>();
  const visit = (list: Shape[], ox: number, oy: number): void => {
    for (const shape of list) {
      if (isEdge(shape)) continue;
      const rect = rectOf(shape.bounds);
      const absolute = { ...rect, x: rect.x + ox, y: rect.y + oy };
      rects.set(shape.resourceId, absolute);
      visit(shape.childShapes, absolute.x, absolute.y);
    }
  };
  visit(shapes, 0, 0);
  return rects;
}

/** The absolute points an edge runs through, clipped to the outline of the shapes it connects. */
export function edgeEnds(edge: Shape, shapes: Shape[]): { source?: string; target?: string } {
  let source: string | undefined;
  for (const shape of walk(shapes)) {
    if (shape !== edge && !isEdge(shape) && shape.outgoing.some((ref) => ref.resourceId === edge.resourceId)) {
      source = shape.resourceId;
      break;
    }
  }
  return { source, target: edge.target?.resourceId ?? edge.outgoing[0]?.resourceId };
}

export function edgePoints(edge: Shape, shapes: Shape[], rects: Map<string, Rect>): Point[] {
  const { source, target } = edgeEnds(edge, shapes);
  const last = edge.dockers.length - 1;
  return edge.dockers.map((point, index) => {
    const id = index === 0 ? source : index === last ? target : undefined;
    const rect = id ? rects.get(id) : undefined;
    return rect ? { x: rect.x + point.x, y: rect.y + point.y } : point;
  });
}

export function snippetRect(shapes: Shape[]): Rect {
  const rects = absoluteRects(shapes);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const { x, y, w, h } of rects.values()) {
    xs.push(x, x + w);
    ys.push(y, y + h);
  }
  for (const shape of shapes) {
    if (!isEdge(shape)) continue;
    for (const point of edgePoints(shape, shapes, rects)) {
      xs.push(point.x);
      ys.push(point.y);
    }
  }
  if (xs.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Moves a whole snippet. Docked edge ends are relative and therefore stay as they are. */
export function translate(shapes: Shape[], dx: number, dy: number): Shape[] {
  const move = ({ x, y }: Point): Point => ({ x: x + dx, y: y + dy });
  return shapes.map((shape) => {
    const moved: Shape = {
      ...shape,
      bounds: { upperLeft: move(shape.bounds.upperLeft), lowerRight: move(shape.bounds.lowerRight) },
    };
    if (isEdge(shape)) {
      const { source, target } = edgeEnds(shape, shapes);
      const last = shape.dockers.length - 1;
      moved.dockers = shape.dockers.map((point, index) =>
        (index === 0 && source) || (index === last && target) ? point : move(point),
      );
    }
    return moved;
  });
}

/** Same snippet with brand new ids, so it can be inserted any number of times. */
export function withFreshIds(shapes: Shape[]): Shape[] {
  let json = JSON.stringify(shapes);
  for (const shape of walk(shapes)) json = json.replaceAll(JSON.stringify(shape.resourceId), JSON.stringify(newId()));
  return JSON.parse(json) as Shape[];
}

/** The flat format Signavio's server clipboard expects, for "copy" instead of "insert". */
export function toClipboard(snippet: Snippet): unknown {
  const shapes = withFreshIds(snippet.shapes);
  const rects = absoluteRects(shapes);
  const flat: unknown[] = [];
  const toBounds = ({ x, y, w, h }: Rect): Bounds => ({ upperLeft: { x, y }, lowerRight: { x: x + w, y: y + h } });
  const visit = (list: Shape[], parentId: string): void => {
    list.forEach((shape, parentIndex) => {
      const edge = isEdge(shape);
      const rect = rects.get(shape.resourceId);
      const { source, target } = edge ? edgeEnds(shape, shapes) : {};
      const attachedTo = !edge && shape.dockers.length === 1
        ? [...walk(shapes)].find((other) => other.outgoing.some((ref) => ref.resourceId === shape.resourceId))?.resourceId
        : undefined;
      flat.push({
        ...shape,
        childShapes: [],
        relBounds: shape.bounds,
        absBounds: rect ? toBounds(rect) : shape.bounds,
        oldDockers: shape.dockers,
        absDockers: edge ? edgePoints(shape, shapes, rects) : shape.dockers,
        parent: { resourceId: parentId },
        oldParent: { resourceId: parentId },
        parentIndex,
        ...(edge ? { sourceId: source ?? null, targetId: target ?? null } : {}),
        ...(attachedTo ? { attachedTo } : {}),
      });
      visit(shape.childShapes, shape.resourceId);
    });
  };
  visit(shapes, "canvas");
  return { childShapes: flat, useOffset: true, linked: {}, stencilset: { namespace: BPMN_NAMESPACE } };
}

/* -------------------------------------------------------------- description */

const cleanText = (value: unknown): string =>
  typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";

/** The text a shape shows on the canvas, whatever language it was written in. */
export function shapeText(shape: Shape): string {
  const { properties } = shape;
  const direct = cleanText(shape.stencil.id === "TextAnnotation" ? properties.text : properties.name) ||
    cleanText(properties.name) || cleanText(properties.text);
  if (direct) return direct;
  const localized = Object.entries(properties).find(([key, value]) => /^(name|text)_/.test(key) && cleanText(value));
  return cleanText(localized?.[1]);
}

const isPool = (shape: Shape): boolean => /Pool$/.test(shape.stencil.id);
const isLane = (shape: Shape): boolean => /Lane$/.test(shape.stencil.id);

/** Shapes a person would count. Lanes belong to their pool, a pool around content is just the frame. */
export function countedShapes(shapes: Shape[]): Shape[] {
  const nodes = [...walk(shapes)].filter((shape) => !isEdge(shape) && !isLane(shape));
  const content = nodes.filter((shape) => !isPool(shape));
  if (content.length > 0) return content;
  if (nodes.length > 0) return nodes;
  return [...walk(shapes)].filter((shape) => isLane(shape)).slice(0, 1).concat(shapes.filter(isEdge));
}

export const laneCount = (shapes: Shape[]): number => [...walk(shapes)].filter(isLane).length;

/** More than one thing on the canvas, so it deserves a real diagram preview instead of an icon. */
export const isComplex = (snippet: Snippet): boolean =>
  countedShapes(snippet.shapes).length > 1 || laneCount(snippet.shapes) > 1 ||
  (snippet.shapes.some(isPool) && countedShapes(snippet.shapes).some((shape) => !isPool(shape)));

export const primaryShape = (snippet: Snippet): Shape => countedShapes(snippet.shapes)[0] ?? snippet.shapes[0]!;

/** All visible text, in reading order. Used for search and for a short description. */
export function snippetTexts(snippet: Snippet): string[] {
  const rects = absoluteRects(snippet.shapes);
  // Pools and lanes from top to bottom, then the flow from left to right, then labels on connections.
  const order = (shape: Shape): number[] => {
    const { x, y } = rects.get(shape.resourceId) ?? { x: 0, y: 0 };
    if (isEdge(shape)) return [2, 0, 0];
    return /(Pool|Lane)$/.test(shape.stencil.id) ? [0, y, x] : [1, Math.round(x / 60), y];
  };
  const compare = (a: number[], b: number[]): number => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;
  return [...walk(snippet.shapes)]
    .map((shape) => ({ shape, key: order(shape) }))
    .sort((a, b) => compare(a.key, b.key))
    .map(({ shape }) => shape)
    .map(shapeText)
    .filter(Boolean);
}
