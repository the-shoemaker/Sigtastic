import { expect, test } from "vitest";
import { CATALOG, connect, node, stencilSnippet } from "../src/bpmn/catalog";
import { renderPreview, wrapText } from "../src/bpmn/render";
import {
  absoluteRects, edgeEnds, isComplex, laneCount, parseSnippet, snippetRect, snippetTexts, toClipboard, walk, withFreshIds, type Shape,
} from "../src/bpmn/snippet";
import { poolAsLanes } from "../src/bpmn/swimlanes";

const pattern = (name: string) => CATALOG.find((item) => item.name === name)!.build();

test("a pool with one lane counts as one element", () => {
  const pool = node("Pool");
  pool.childShapes = [node("Lane")];
  expect(isComplex({ shapes: [pool] })).toBe(false);
  expect(laneCount([pool])).toBe(1);
});

test("Signavio's flat clipboard format and back", () => {
  const original = pattern("Pool with two lanes");
  const restored = parseSnippet(JSON.parse(JSON.stringify(toClipboard(original))))!;
  expect(restored.shapes).toHaveLength(1);
  expect(restored.shapes[0]!.childShapes.map((lane) => lane.stencil.id)).toEqual(["Lane", "Lane"]);
  expect(snippetRect(restored.shapes)).toEqual(snippetRect(original.shapes));
  expect(snippetTexts(restored)).toEqual(snippetTexts(original));
});

test("connections survive the clipboard format and new ids", () => {
  const original = pattern("Decision with two paths");
  const shapes = withFreshIds(parseSnippet(JSON.parse(JSON.stringify(toClipboard(original))))!.shapes);
  const ids = new Set([...walk(shapes)].map((shape) => shape.resourceId));
  const edges = shapes.filter((shape) => shape.stencil.id === "SequenceFlow");
  expect(edges).toHaveLength(5);
  for (const edge of edges) {
    const { source, target } = edgeEnds(edge, shapes);
    expect(ids.has(source!) && ids.has(target!)).toBe(true);
  }
  expect([...walk(original.shapes)].some((shape) => ids.has(shape.resourceId))).toBe(false);
});

test("texts read like the flow, labels on connections last", () => {
  expect(snippetTexts(pattern("Decision with two paths"))).toEqual(["Check request", "Approved?", "Process request", "Reject request", "Yes", "No"]);
});

test("garbage is not a snippet", () => {
  for (const raw of [null, 1, "x", [], {}, { shapes: [] }, { childShapes: [{}] }]) expect(parseSnippet(raw)).toBeNull();
});

test("a pool dropped on a pool becomes lanes, and its flow moves along", () => {
  const pool = node("Pool");
  pool.bounds = { upperLeft: { x: 0, y: 100 }, lowerRight: { x: 600, y: 350 } };
  const lane: Shape = { ...node("Lane"), bounds: { upperLeft: { x: 30, y: 0 }, lowerRight: { x: 600, y: 250 } } };
  const place = (x: number, y: number): Shape => ({ ...node("Task"), bounds: { upperLeft: { x, y }, lowerRight: { x: x + 100, y: y + 80 } } });
  // The second task sticks out at the top, which must not shift anything.
  const [a, b] = [place(50, 80), place(300, -40)];
  lane.childShapes = [a, b];
  pool.childShapes = [lane];
  const edge = connect(a, b, "", [{ x: 200, y: 160 }]);
  const target = { id: "target", rect: { x: 1000, y: 1000, w: 700, h: 200 } };

  const [added, flow] = poolAsLanes([pool, edge], target, false);
  expect(added).toMatchObject({ stencil: { id: "Lane" }, parent: { resourceId: "target" }, bounds: { upperLeft: { x: 30, y: 200 }, lowerRight: { x: 700, y: 450 } } });
  expect(flow!.dockers[1]).toEqual({ x: 1200, y: 1260 });
});

test("a pool without lanes keeps its content and name when it becomes a lane", () => {
  const pool = node("Pool", { props: { name: "Sales" }, w: 600, h: 200, children: [node("Task", { x: 80, y: 50 })] });
  const [lane] = poolAsLanes([pool], { id: "target", rect: { x: 0, y: 0, w: 600, h: 200 } }, false);
  expect(lane!.properties.name).toBe("Sales");
  expect(lane!.childShapes[0]!.bounds.upperLeft).toEqual({ x: 50, y: 50 });
});

test("every built-in component renders without broken numbers", () => {
  for (const item of CATALOG) {
    const markup = renderPreview(item.build(), 148, 96);
    expect(markup, item.name).toMatch(/^<svg/);
    expect(markup, item.name).not.toMatch(/NaN|undefined|Infinity/);
  }
});

test("built-in components look different from each other", () => {
  const seen = new Map<string, string>();
  for (const item of CATALOG) {
    const markup = renderPreview(item.build(), 148, 96);
    expect(seen.get(markup), `${item.name} looks like ${seen.get(markup)}`).toBeUndefined();
    seen.set(markup, item.name);
  }
});

test("diagram text can't inject markup", () => {
  const snippet = { shapes: [node("Task", { props: { name: "<img src=x onerror=alert(1)>" } }), node("Task", { props: { name: "B" } })] };
  expect(renderPreview(snippet, 300, 160)).not.toContain("<img");
});

test("long text wraps, very long words break, the rest gets …", () => {
  const lines = wrapText("Donaudampfschifffahrtsgesellschaftskapitän prüft die Bestellung und genehmigt sie danach", 80, 3, 12);
  expect(lines).toHaveLength(3);
  expect(lines[2]).toMatch(/…$/);
});

test("absolute positions of nested shapes", () => {
  const pool = pattern("Pool with two lanes").shapes[0]!;
  const rects = absoluteRects([pool]);
  const lane = rects.get(pool.childShapes[1]!.resourceId)!;
  expect(lane.y).toBe(pool.bounds.upperLeft.y + pool.childShapes[1]!.bounds.upperLeft.y);
});

test("task types are kept", () => {
  expect(parseSnippet(toClipboard(stencilSnippet("Task", { tasktype: "User" })))!.shapes[0]!.properties.tasktype).toBe("User");
});
