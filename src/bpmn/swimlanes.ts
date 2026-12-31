import { isEdge, rectOf, translate, type Point, type Rect, type Shape } from "./snippet";

/** Swimlanes follow the direction of the diagram. */
export const orient = (shapes: Shape[], vertical: boolean): Shape[] => shapes.map((shape) => {
  const id = shape.stencil.id;
  if (!/(Pool|Lane)$/.test(id) || id.includes("Vertical") === vertical) return shape;
  const turned = vertical
    ? id.replace(/(Pool|Lane)$/, "Vertical$1")
    : id.replace("Vertical", "");
  const flip = ({ x, y }: Point): Point => ({ x: y, y: x });
  return {
    ...shape,
    stencil: { id: turned },
    bounds: { upperLeft: flip(shape.bounds.upperLeft), lowerRight: flip(shape.bounds.lowerRight) },
    childShapes: orient(shape.childShapes, vertical),
  };
});

/** Turns a pool that is dropped on another pool into additional lanes of that pool. */
export const poolAsLanes = (shapes: Shape[], target: { id: string; rect: Rect }, vertical: boolean): Shape[] => {
  const pool = shapes.find((shape) => /Pool$/.test(shape.stencil.id))!;
  const header = 30;
  const laneId = vertical ? "VerticalLane" : "Lane";
  // Only the pool itself: its content may stick out.
  const poolBox = rectOf(pool.bounds);
  const lanes = pool.childShapes.filter((child) => /Lane$/.test(child.stencil.id));
  const added = lanes.length > 0 ? lanes : [{
    ...pool, stencil: { id: laneId }, properties: {},
    childShapes: vertical ? translate(pool.childShapes, 0, -header) : translate(pool.childShapes, -header, 0),
    bounds: vertical
      ? { upperLeft: { x: 0, y: header }, lowerRight: { x: Math.min(poolBox.w, 150), y: poolBox.h } }
      : { upperLeft: { x: header, y: 0 }, lowerRight: { x: poolBox.w, y: Math.min(poolBox.h, 150) } },
  }];
  const { x: left, y: top, w: width, h: height } = target.rect;
  const poolName = typeof pool.properties.name === "string" ? pool.properties.name : "";

  let offset = vertical ? width : height;
  const result = added.map((lane, index): Shape => {
    const box = rectOf(lane.bounds);
    const size = vertical ? box.w : box.h;
    const bounds = vertical
      ? { upperLeft: { x: offset, y: header }, lowerRight: { x: offset + size, y: height } }
      : { upperLeft: { x: header, y: offset }, lowerRight: { x: width, y: offset + size } };
    offset += size;
    const name = lane.properties.name || (index === 0 && added.length === 1 ? poolName : "");
    return {
      ...lane, stencil: { id: laneId }, bounds,
      properties: { ...lane.properties, ...(name ? { name } : {}) },
      parent: { resourceId: target.id },
    };
  });

  // Bend points are absolute on the canvas, so they move with the first lane.
  const first = rectOf(added[0]!.bounds);
  const before = { x: poolBox.x + first.x, y: poolBox.y + first.y };
  const now = { x: left + result[0]!.bounds.upperLeft.x, y: top + result[0]!.bounds.upperLeft.y };
  const edges = shapes.filter(isEdge);
  const moved = translate(shapes, now.x - before.x, now.y - before.y).filter((shape) => edges.some((e) => e.resourceId === shape.resourceId));
  return [...result, ...moved];
};
