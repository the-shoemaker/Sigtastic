import { isCallActivity, stencilInfo, taskType, type Family, type Glyph } from "./catalog";
import {
  absoluteRects, edgePoints, isComplex, isEdge, primaryShape, rectOf, shapeText, walk,
  type Point, type Rect, type Shape, type Snippet,
} from "./snippet";

/* Colors come from CSS: every shape sits in `.f-<family>`, which can set its own --line. */

const escape = (text: string): string =>
  text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);

const n = (value: number): string => String(Math.round(value * 100) / 100);

/* ------------------------------------------------------------------ glyphs */

const gearPath = (): string => {
  const points: string[] = [];
  const teeth = 8;
  for (let i = 0; i < teeth; i += 1) {
    for (const [offset, radius] of [[-0.27, 7], [-0.17, 9.6], [0.17, 9.6], [0.27, 7]] as const) {
      const angle = ((i + offset) / teeth) * Math.PI * 2;
      points.push(`${n(12 + Math.cos(angle) * radius)} ${n(12 + Math.sin(angle) * radius)}`);
    }
  }
  return `M${points.join("L")}Z`;
};

/** All glyphs live in a 24 × 24 box. `area` takes the solid fill of throwing events, `mark` stays a line. */
const area = (d: string): string => `<path class="area" d="${d}"/>`;
const mark = (d: string): string => `<path class="mark" d="${d}"/>`;

const envelope = `${area("M3.5 6h17a1 1 0 0 1 1 1v10.5a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z")}${mark("M3 6.8 12 13.5 21 6.8")}`;

const GLYPHS: Record<Glyph, string> = {
  none: "",
  message: envelope,
  send: envelope,
  receive: envelope,
  timer: `<circle class="area" cx="12" cy="12" r="9"/>${mark("M12 6.5V12l3.8 2.3M12 3v1.6M12 19.4V21M3 12h1.6M19.4 12H21")}`,
  escalation: area("M12 3.2 18.8 20 12 13.8 5.2 20Z"),
  conditional: `${area("M5 3.5h14v17H5Z")}${mark("M8 8h8M8 12h8M8 16h8")}`,
  error: area("M3.5 20 8.6 4.5l5.3 7.8L20.5 4 15.6 19.8 10.3 12.4Z"),
  cancel: area("M6.3 3.6 12 9.3l5.7-5.7 2.7 2.7L14.7 12l5.7 5.7-2.7 2.7L12 14.7l-5.7 5.7-2.7-2.7L9.3 12 3.6 6.3Z"),
  compensation: area("M11.5 5.5v13L2.5 12ZM20.5 5.5v13L11.5 12Z"),
  signal: area("M12 3.5 21 19H3Z"),
  multiple: area("M12 3 21 9.6 17.6 20H6.4L3 9.6Z"),
  "parallel-multiple": area("M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z"),
  link: area("M3 9h10V4.5L21.5 12 13 19.5V15H3Z"),
  terminate: `<circle class="area" cx="12" cy="12" r="9.5"/>`,
  user: `<circle class="mark" cx="12" cy="7.6" r="4.1"/>${mark("M4 20.5c.5-4.6 3.7-7 8-7s7.5 2.4 8 7Z")}`,
  service: `${mark(gearPath())}<circle class="mark" cx="12" cy="12" r="3"/>`,
  // Hand outline from Lucide (lucide.dev, ISC licence).
  manual: mark("M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.860-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"),
  script: mark("M7.5 3.5H19c-3.5 3-3.5 5.5-1.5 8.5s2 5.5-1.5 8.5H4.5c3.5-3 3.5-5.5 1.5-8.5s-2-5.5 1.5-8.5ZM9 8h5.5M9.5 12h5.5M9.5 16h5.5"),
  "business-rule": `${mark("M3 5h18v14H3ZM3 14.3h18M9 9.7V19")}<path class="solid" d="M3 5h18v4.7H3Z"/>`,
  exclusive: `<path class="bold" d="M7 6l10 12M17 6 7 18"/>`,
  parallel: `<path class="bold" d="M12 4v16M4 12h16"/>`,
  inclusive: `<circle class="bold" cx="12" cy="12" r="7.5"/>`,
  "event-based": `<circle class="mark" cx="12" cy="12" r="10"/><circle class="mark" cx="12" cy="12" r="8"/>${mark("M12 7 17 10.7 15.1 16.5H8.9L7 10.7Z")}`,
  complex: `<path class="bold" d="M12 3.5v17M3.5 12h17M6 6l12 12M18 6 6 18"/>`,
};

const glyph = (kind: Glyph, cx: number, cy: number, size: number, solid = false): string => {
  if (kind === "none") return "";
  const scale = size / 24;
  return `<g class="${solid ? "glyph is-solid" : "glyph"}" transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${n(scale)})">${GLYPHS[kind]}</g>`;
};

/** Small standalone glyph or element icon for menus. */
export const glyphIcon = (kind: Glyph, solid = false): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph(kind, 12, 12, 24, solid)}</svg>`;

/* -------------------------------------------------------------------- text */

let measureContext: CanvasRenderingContext2D | null | undefined;
const textWidth = (text: string, size: number): number => {
  if (measureContext === undefined) {
    measureContext = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  if (!measureContext) return text.length * size * 0.54;
  measureContext.font = `500 ${size}px ui-sans-serif, system-ui, sans-serif`;
  return measureContext.measureText(text).width;
};

const ellipsize = (text: string, width: number, size: number): string => {
  if (textWidth(text, size) <= width) return text;
  let end = text.length;
  while (end > 1 && textWidth(`${text.slice(0, end).trimEnd()}…`, size) > width) end -= 1;
  return `${text.slice(0, end).trimEnd()}…`;
};

/** Word wrap that also breaks words longer than a line and ends with … when the box is full. */
export function wrapText(text: string, width: number, maxLines: number, size: number): string[] {
  const lines: string[] = [];
  let line = "";
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i]!;
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (lines.length === maxLines - 1) {
      lines.push(ellipsize([line, ...words.slice(i)].filter(Boolean).join(" "), width, size));
      return lines;
    }
    if (line) {
      lines.push(line);
      line = "";
      i -= 1;
      continue;
    }
    let cut = word.length - 1;
    while (cut > 1 && textWidth(`${word.slice(0, cut)}-`, size) > width) cut -= 1;
    lines.push(`${word.slice(0, cut)}-`);
    words[i] = word.slice(cut);
    i -= 1;
  }
  if (line) lines.push(line);
  return lines;
}

type TextOptions = { size: number; anchor?: "start" | "middle" | "end"; className?: string };

const textBlock = (lines: string[], x: number, middle: number, { size, anchor = "middle", className = "" }: TextOptions): string => {
  const leading = size * 1.22;
  const first = middle - ((lines.length - 1) * leading) / 2;
  return lines
    .map((line, i) => `<text class="${className}" x="${n(x)}" y="${n(first + i * leading)}" font-size="${n(size)}" text-anchor="${anchor}" dominant-baseline="central">${escape(line)}</text>`)
    .join("");
};

/* ------------------------------------------------------------------- nodes */

type Context = {
  /** Font size in diagram units. Larger in small previews, so text stays readable. */
  font: number;
  /** A lone element: its type marker is the main thing to see. */
  icon: boolean;
  /** Areas no label may cover. */
  taken: Rect[];
  /** Where labels ended up, so the picture is large enough. */
  labels: Rect[];
};

const roundRect = ({ x, y, w, h }: Rect, radius: number, className = "body"): string =>
  `<rect class="${className}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${radius}"/>`;

const activity = (shape: Shape, rect: Rect, ctx: Context): string => {
  const { x, y, w, h } = rect;
  const id = shape.stencil.id;
  const text = shapeText(shape);
  const isTask = id === "Task";
  const collapsed = id.startsWith("Collapsed");
  const classes = ["body", isTask && isCallActivity(shape.properties) ? "thick" : "", id.includes("Event") ? "dotted" : ""].join(" ");
  const type = isTask ? taskType(shape.properties) : null;
  const solid = type?.value === "Send";
  const parts = [roundRect(rect, 10, classes)];

  if (type && type.glyph !== "none") {
    parts.push(ctx.icon && !text
      ? glyph(type.glyph, x + w / 2, y + h / 2, 38, solid)
      : glyph(type.glyph, x + 15, y + 14, 18, solid));
  }
  if (collapsed) {
    const top = y + h - 17;
    parts.push(`<rect class="line" x="${n(x + w / 2 - 8)}" y="${n(top)}" width="16" height="17"/><path class="line" d="M${n(x + w / 2)} ${n(top + 3.5)}v10M${n(x + w / 2 - 5)} ${n(top + 8.5)}h10"/>`);
  }
  if (id === "CollapsedEventSubprocess" || (id === "EventSubprocess" && ctx.icon)) {
    parts.push(`<circle class="line" cx="${n(x + 17)}" cy="${n(y + 17)}" r="9"/>`);
  }
  if (id === "Subprocess" && ctx.icon) {
    // A tiny flow inside, otherwise it looks exactly like a task.
    const cy = y + h / 2;
    parts.push(`<circle class="line" cx="${n(x + 22)}" cy="${n(cy)}" r="7"/><path class="line" d="M${n(x + 29)} ${n(cy)}h13M${n(x + 66)} ${n(cy)}h11"/>`,
      roundRect({ x: x + 42, y: cy - 9, w: 24, h: 18 }, 4, "line"), `<circle class="line thick" cx="${n(x + 83)}" cy="${n(cy)}" r="6"/>`);
  }
  if (text) {
    const lineHeight = ctx.font * 1.22;
    if (shape.childShapes.length > 0) {
      parts.push(textBlock(wrapText(text, w - 20, 1, ctx.font), x + w / 2, y + ctx.font, { size: ctx.font }));
    } else {
      const top = type && type.glyph !== "none" ? 22 : 6;
      const bottom = collapsed ? 20 : 6;
      const maxLines = Math.max(1, Math.floor((h - top - bottom) / lineHeight + 0.15));
      const lines = wrapText(text, w - 12, maxLines, ctx.font);
      const centered = lines.length * lineHeight < h - 2 * top ? y + h / 2 : y + top + (h - top - bottom) / 2;
      parts.push(textBlock(lines, x + w / 2, collapsed ? y + (h - 14) / 2 : centered, { size: ctx.font }));
    }
  }
  return parts.join("");
};

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

type Spot = { x: number; y: number; anchor: "start" | "middle" | "end" };

/** Puts a label where it covers nothing. In a crowded small picture it is better left out than on top of something. */
const placeLabel = (lines: string[], spots: Spot[], ctx: Context): string => {
  const w = Math.max(...lines.map((line) => textWidth(line, ctx.font)));
  const h = lines.length * ctx.font * 1.22;
  for (const { x, y, anchor } of spots) {
    const rect = { x: anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2, y: y - h / 2, w, h };
    if (ctx.taken.some((other) => overlaps(rect, other))) continue;
    ctx.taken.push(rect);
    ctx.labels.push(rect);
    return textBlock(lines, x, y, { size: ctx.font, anchor, className: "label" });
  }
  return "";
};

/** Label of an event, gateway or data element. */
const nodeLabel = (shape: Shape, rect: Rect, ctx: Context): string => {
  const text = shapeText(shape);
  if (!text) return "";
  const lines = wrapText(text, Math.max(rect.w, ctx.font * 8.5), 2, ctx.font);
  const half = (lines.length * ctx.font * 1.22) / 2;
  const gap = ctx.font * 0.3;
  const cx = rect.x + rect.w / 2;
  const [above, below] = [rect.y - half - gap, rect.y + rect.h + half + gap];
  const right = rect.x + rect.w + gap;
  const centered: Spot[] = [{ x: cx, y: below, anchor: "middle" }, { x: cx, y: above, anchor: "middle" }];
  const beside: Spot[] = [
    { x: right, y: rect.y + rect.h / 2, anchor: "start" }, { x: cx + gap, y: below, anchor: "start" },
    { x: cx + gap, y: above, anchor: "start" }, { x: cx - gap, y: below, anchor: "end" }, { x: cx - gap, y: above, anchor: "end" },
  ];
  return placeLabel(lines, stencilInfo(shape.stencil.id).family === "gateway" ? [...beside, ...centered] : [...centered, ...beside], ctx);
};

const eventNode = (shape: Shape, rect: Rect, ctx: Context): string => {
  const info = stencilInfo(shape.stencil.id);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const r = Math.min(rect.w, rect.h) / 2;
  const nonInterrupting = String(shape.properties.isinterrupting) === "false";
  const dash = nonInterrupting ? " dotted" : "";
  const ring = info.family === "intermediate" ? `<circle class="line${dash}" cx="${n(cx)}" cy="${n(cy)}" r="${n(r - 3)}"/>` : "";
  return `<circle class="body${info.family === "end" ? " thick" : ""}${dash}" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"/>${ring}${
    glyph(info.glyph, cx, cy, r * (info.family === "intermediate" ? 1.06 : 1.16), info.solid)}${nodeLabel(shape, rect, ctx)}`;
};

const gatewayNode = (shape: Shape, rect: Rect, ctx: Context): string => {
  const { x, y, w, h } = rect;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return `<path class="body" d="M${n(cx)} ${n(y)}L${n(x + w)} ${n(cy)}L${n(cx)} ${n(y + h)}L${n(x)} ${n(cy)}Z"/>${
    glyph(stencilInfo(shape.stencil.id).glyph, cx, cy, Math.min(w, h) * 0.52)}${nodeLabel(shape, rect, ctx)}`;
};

const HEADER = 30;

const swimlane = (shape: Shape, rect: Rect, ctx: Context): string => {
  const { x, y, w, h } = rect;
  const id = shape.stencil.id;
  const collapsed = id.startsWith("Collapsed");
  const vertical = id.includes("Vertical");
  const text = shapeText(shape);
  const parts = [`<rect class="body${/Lane$/.test(id) ? " lane" : ""}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/>`];
  if (collapsed) {
    if (text) parts.push(textBlock(wrapText(text, w - 16, 2, ctx.font), x + w / 2, y + h / 2, { size: ctx.font }));
    return parts.join("");
  }
  // Smaller text is better than half a name, up to a point.
  const room = (vertical ? w : h) - 8;
  const largest = Math.min(ctx.font, HEADER * 0.72);
  const size = Math.max(largest * 0.62, Math.min(largest, (largest * room) / Math.max(1, textWidth(text, largest))));
  if (vertical) {
    parts.push(`<rect class="head" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${HEADER}"/>`);
    if (text) parts.push(textBlock([ellipsize(text, room + 1, size)], x + w / 2, y + HEADER / 2, { size }));
    return parts.join("");
  }
  parts.push(`<rect class="head" x="${n(x)}" y="${n(y)}" width="${HEADER}" height="${n(h)}"/>`);
  if (text) {
    const cx = x + HEADER / 2;
    const cy = y + h / 2;
    parts.push(`<g transform="rotate(-90 ${n(cx)} ${n(cy)})">${textBlock([ellipsize(text, room + 1, size)], cx, cy, { size })}</g>`);
  }
  return parts.join("");
};

const dataNode = (shape: Shape, rect: Rect, ctx: Context): string => {
  const { x, y, w, h } = rect;
  const label = nodeLabel(shape, rect, ctx);
  switch (shape.stencil.id) {
    case "DataStore": {
      const lid = h * 0.13;
      const curve = (top: number): string => `M${n(x)} ${n(top)}c0 ${n(lid * 1.33)} ${n(w)} ${n(lid * 1.33)} ${n(w)} 0`;
      return `<path class="body" d="M${n(x)} ${n(y + lid)}c0 ${n(-lid * 1.33)} ${n(w)} ${n(-lid * 1.33)} ${n(w)} 0V${n(y + h - lid)}c0 ${n(lid * 1.33)} ${n(-w)} ${n(lid * 1.33)} ${n(-w)} 0Z"/><path class="line" d="${curve(y + lid)}${curve(y + lid * 2)}${curve(y + lid * 3)}"/>${label}`;
    }
    case "Message":
      return `${roundRect(rect, 2)}<path class="line" d="M${n(x)} ${n(y)}L${n(x + w / 2)} ${n(y + h * 0.56)}L${n(x + w)} ${n(y)}"/>${label}`;
    case "ITSystem":
      return `<rect class="body" x="${n(x + w * 0.06)}" y="${n(y)}" width="${n(w * 0.88)}" height="${n(h * 0.72)}" rx="3"/><rect class="line" x="${n(x + w * 0.14)}" y="${n(y + h * 0.09)}" width="${n(w * 0.72)}" height="${n(h * 0.54)}" rx="1"/><rect class="body" x="${n(x)}" y="${n(y + h * 0.8)}" width="${n(w)}" height="${n(h * 0.2)}" rx="2"/><path class="line" d="M${n(x + w * 0.7)} ${n(y + h * 0.9)}h${n(w * 0.18)}"/>${label}`;
    default: {
      const fold = Math.min(w, h) * 0.28;
      return `<path class="body" d="M${n(x)} ${n(y)}H${n(x + w - fold)}L${n(x + w)} ${n(y + fold)}V${n(y + h)}H${n(x)}Z"/><path class="line" d="M${n(x + w - fold)} ${n(y)}V${n(y + fold)}H${n(x + w)}"/>${label}`;
    }
  }
};

const artifact = (shape: Shape, rect: Rect, ctx: Context): string => {
  const { x, y, w, h } = rect;
  const text = shapeText(shape);
  if (shape.stencil.id === "TextAnnotation") {
    const bracket = `<path class="line" d="M${n(x + Math.min(16, w / 4))} ${n(y)}H${n(x)}V${n(y + h)}H${n(x + Math.min(16, w / 4))}"/>`;
    if (!text) return ctx.icon ? `${bracket}<path class="faint" d="M${n(x + 16)} ${n(y + h * 0.3)}h${n(w * 0.7)}M${n(x + 16)} ${n(y + h * 0.5)}h${n(w * 0.55)}M${n(x + 16)} ${n(y + h * 0.7)}h${n(w * 0.64)}"/>` : bracket;
    const maxLines = Math.max(1, Math.floor(h / (ctx.font * 1.22)));
    return bracket + textBlock(wrapText(text, w - 12, maxLines, ctx.font), x + 8, y + h / 2, { size: ctx.font, anchor: "start" });
  }
  return `${roundRect(rect, 10, shape.stencil.id === "Group" ? "line dashdot" : "body")}${
    text ? textBlock(wrapText(text, w - 12, 1, ctx.font), x + w / 2, y + ctx.font, { size: ctx.font }) : ""}`;
};

const DRAW: Record<Exclude<Family, "connector">, (shape: Shape, rect: Rect, ctx: Context) => string> = {
  activity, gateway: gatewayNode, start: eventNode, intermediate: eventNode, end: eventNode, swimlane, data: dataNode, artifact,
};

/* ------------------------------------------------------------------- edges */

/** Moves the end of a line from the center of a shape to its outline. */
const clipToOutline = (from: Point, center: Point, rect: Rect, family: Family): Point => {
  const dx = from.x - center.x;
  const dy = from.y - center.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return center;
  let t: number;
  if (family === "start" || family === "intermediate" || family === "end") t = Math.min(rect.w, rect.h) / 2 / length;
  else if (family === "gateway") t = 1 / (Math.abs(dx) / (rect.w / 2) + Math.abs(dy) / (rect.h / 2));
  else t = Math.min(dx ? rect.w / 2 / Math.abs(dx) : Infinity, dy ? rect.h / 2 / Math.abs(dy) : Infinity);
  return t >= 1 ? center : { x: center.x + dx * t, y: center.y + dy * t };
};

const arrowHead = (from: Point, to: Point, size: number, open: boolean): string => {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const wing = (offset: number): string =>
    `${n(to.x - Math.cos(angle + offset) * size)} ${n(to.y - Math.sin(angle + offset) * size)}`;
  return open
    ? `<path class="line" d="M${wing(0.5)}L${n(to.x)} ${n(to.y)}L${wing(-0.5)}"/>`
    : `<path class="solid" d="M${wing(0.42)}L${n(to.x)} ${n(to.y)}L${wing(-0.42)}Z"/>`;
};

const edgeShape = (edge: Shape, shapes: Shape[], rects: Map<string, Rect>, ctx: Context): string => {
  const points = edgePoints(edge, shapes, rects);
  if (points.length < 2) return "";
  const nodes = new Map([...walk(shapes)].map((shape) => [shape.resourceId, shape]));
  const source = [...nodes.values()].find((shape) => !isEdge(shape) && shape.outgoing.some((ref) => ref.resourceId === edge.resourceId));
  const target = nodes.get(edge.target?.resourceId ?? "");
  const last = points.length - 1;
  const ends: [number, number, Shape | undefined][] = [[0, 1, source], [last, last - 1, target]];
  for (const [index, neighbour, shape] of ends) {
    const rect = shape && rects.get(shape.resourceId);
    if (shape && rect) points[index] = clipToOutline(points[neighbour]!, points[index]!, rect, stencilInfo(shape.stencil.id).family);
  }

  const id = edge.stencil.id;
  const head = Math.max(8, ctx.font * 0.6);
  const style = id === "MessageFlow" ? "dashed" : id.startsWith("Association") ? "dotted" : "";
  const parts = [`<path class="line ${style}" d="M${points.map(({ x, y }) => `${n(x)} ${n(y)}`).join("L")}"/>`];
  if (id !== "Association_Undirected") {
    parts.push(arrowHead(points[last - 1]!, points[last]!, head, id !== "SequenceFlow"));
  }
  if (id === "Association_Bidirectional") parts.push(arrowHead(points[1]!, points[0]!, head, true));
  if (id === "MessageFlow") parts.push(`<circle class="body" cx="${n(points[0]!.x)}" cy="${n(points[0]!.y)}" r="4"/>`);

  const text = shapeText(edge);
  if (text) {
    // Next to the start of the flow, that is where a condition belongs.
    const [a, b] = points.length > 2 ? [points[1]!, points[2]!] : [points[0]!, points[last]!];
    const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    const off = ctx.font * 0.75;
    const label = [ellipsize(text, ctx.font * 9, ctx.font)];
    parts.push(placeLabel(label, Math.abs(a.x - b.x) >= Math.abs(a.y - b.y)
      ? [{ x, y: y - off, anchor: "middle" }, { x, y: y + off, anchor: "middle" }]
      : [{ x: x + off / 2, y, anchor: "start" }, { x: x - off / 2, y, anchor: "end" }], ctx));
  }
  return parts.join("");
};

/* ---------------------------------------------------------------- diagrams */

const drawAll = (shapes: Shape[], { font, icon }: { font: number; icon: boolean }): { body: string; box: Rect } => {
  const rects = absoluteRects(shapes);
  const ctx: Context = { font, icon, taken: [], labels: [] };
  for (const shape of walk(shapes)) {
    if (isEdge(shape)) {
      const points = edgePoints(shape, shapes, rects);
      points.slice(1).forEach((b, i) => {
        const a = points[i]!;
        // A slanted line would block its whole bounding box.
        if (Math.abs(a.x - b.x) < 2 || Math.abs(a.y - b.y) < 2) {
          ctx.taken.push({ x: Math.min(a.x, b.x) - 1, y: Math.min(a.y, b.y) - 1, w: Math.abs(a.x - b.x) + 2, h: Math.abs(a.y - b.y) + 2 });
        }
      });
    } else if (stencilInfo(shape.stencil.id).family !== "swimlane" && shape.childShapes.length === 0) {
      ctx.taken.push(rects.get(shape.resourceId) ?? rectOf(shape.bounds));
    }
  }
  const xs: number[] = [];
  const ys: number[] = [];
  const nodes: string[] = [];
  const edges: string[] = [];
  const grow = ({ x, y, w, h }: Rect): void => {
    xs.push(x, x + w);
    ys.push(y, y + h);
  };
  for (const shape of walk(shapes)) {
    const family = stencilInfo(shape.stencil.id).family;
    if (isEdge(shape) || family === "connector") {
      edges.push(`<g class="f-connector">${edgeShape(shape, shapes, rects, ctx)}</g>`);
      for (const { x, y } of edgePoints(shape, shapes, rects)) grow({ x, y, w: 0, h: 0 });
      continue;
    }
    const rect = rects.get(shape.resourceId) ?? rectOf(shape.bounds);
    nodes.push(`<g class="f-${family}">${DRAW[family](shape, rect, ctx)}</g>`);
    grow(rect);
  }
  ctx.labels.forEach(grow);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  // Swimlanes first, then flows, then everything on top of them.
  const lanes = nodes.filter((markup) => markup.startsWith('<g class="f-swimlane"'));
  const rest = nodes.filter((markup) => !markup.startsWith('<g class="f-swimlane"'));
  return {
    body: [...lanes, ...rest, ...edges].join(""),
    box: { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y },
  };
};

const svg = (box: Rect, padding: number, body: string, className: string): string =>
  `<svg class="${className}" viewBox="${n(box.x - padding)} ${n(box.y - padding)} ${n(box.w + padding * 2)} ${n(box.h + padding * 2)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${body}</svg>`;

/** Compact stand-ins, because a 600 px wide pool or a lone line makes a poor icon. */
const iconShape = (shape: Shape): Shape => {
  const size = (w: number, h: number): Shape => ({
    ...shape, childShapes: [], bounds: { upperLeft: { x: 0, y: 0 }, lowerRight: { x: w, y: h } },
  });
  const id = shape.stencil.id;
  if (/^Collapsed.*Pool$/.test(id)) return size(130, 40);
  if (/(Pool|Lane)$/.test(id)) return size(130, 78);
  if (["Subprocess", "EventSubprocess", "Group", "Task"].includes(id) || id.startsWith("Collapsed")) return size(100, 72);
  return size(...(([w, h]) => [w, h] as [number, number])([rectOf(shape.bounds).w || 40, rectOf(shape.bounds).h || 40]));
};

/** Picture of one element, drawn so that its type is recognizable at a glance. */
export function renderIcon(source: Shape): string {
  const info = stencilInfo(source.stencil.id);
  const unnamed: Shape = { ...source, properties: { ...source.properties, name: "", text: "" } };
  for (const key of Object.keys(unnamed.properties)) if (/^(name|text)_/.test(key)) delete unnamed.properties[key];
  if (info.family === "connector") {
    const edge: Shape = { ...unnamed, target: undefined, outgoing: [], dockers: [{ x: 0, y: 34 }, { x: 74, y: 0 }] };
    const { body, box } = drawAll([edge], { font: 14, icon: true });
    return svg({ x: box.x - 10, y: box.y - 12, w: box.w + 20, h: box.h + 24 }, 4, body, "bpmn is-icon");
  }
  const shape = iconShape(unnamed);
  const { body, box } = drawAll([shape], { font: 14, icon: true });
  const round = ["start", "intermediate", "end", "gateway"].includes(info.family);
  // Flat elements get extra height, otherwise they would be drawn larger than all others.
  const h = Math.max(box.h, box.w * 0.6);
  return svg({ ...box, y: box.y - (h - box.h) / 2, h }, Math.max(box.w, h) * (round ? 0.2 : 0.09), body, "bpmn is-icon");
}

/**
 * The whole diagram with its text, for a space of `width` × `height` CSS pixels. `maxScale` keeps small
 * flows from being blown up, so elements are about the same size in all pictures.
 */
export function renderDiagram(snippet: Snippet, width: number, height: number, maxScale: number): string {
  const fit = (box: Rect): number => Math.min(maxScale, width / (box.w + 8), height / (box.h + 8));
  const font = Math.min(22, Math.max(12, 8 / fit(drawAll(snippet.shapes, { font: 12, icon: false }).box)));
  const { body, box } = drawAll(snippet.shapes, { font, icon: false });
  const scale = fit(box);
  const [w, h] = [width / scale, height / scale];
  return svg({ x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h }, 0, body, "bpmn is-diagram");
}

export const renderPreview = (snippet: Snippet, width: number, height: number, maxScale = 0.4): string =>
  isComplex(snippet) ? renderDiagram(snippet, width, height, maxScale) : renderIcon(primaryShape(snippet));
