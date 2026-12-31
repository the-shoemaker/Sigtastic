/* Used by check-extension.mjs, see mock-editor.html. */
const NS = "http://b3mn.org/stencilset/bpmn2.0#";
Element.prototype.remove = function () { this.parentNode.removeChild(this); return this; };
const point = (x, y) => ({ x, y });
const stencil = (id) => ({ id: () => NS + id, idWithoutNs: () => id, type: () => (/Flow|Association/.test(id) ? "edge" : "node"), properties: () => [{ id: () => "tasktype", value: () => "None" }, { id: () => "bgcolor", value: () => "#ffffff" }] });
const make = (json, parent) => {
  const shape = { ...json, parent, node: document.getElementById("root"), dockers: [], json, stencilId: json.stencil.id };
  shape.getStencil = () => stencil(shape.stencilId);
  shape.getProperty = (name) => json.properties[name];
  shape.setProperty = (name, value) => { json.properties[name.replace("oryx-", "")] = value; };
  shape.children = (json.childShapes ?? []).map((child) => make(child, shape));
  shape.getChildShapes = (deep) => (deep ? shape.children.flatMap((c) => [c, ...c.getChildShapes(true)]) : shape.children);
  shape.absoluteBounds = () => { const o = parent?.absoluteBounds?.().upperLeft() ?? point(0, 0); const { upperLeft: a, lowerRight: b } = json.bounds;
    return { upperLeft: () => point(a.x + o.x, a.y + o.y), lowerRight: () => point(b.x + o.x, b.y + o.y) }; };
  shape.toJSON = () => ({ ...json, childShapes: shape.children.map((c) => c.toJSON()) });
  return shape;
};
const canvas = make({ resourceId: "canvas", stencil: { id: "BPMNDiagram" }, properties: {}, bounds: { upperLeft: point(0, 0), lowerRight: point(2000, 2000) }, childShapes: [], outgoing: [] }, null);
canvas.getRootNode = () => document.getElementById("root");
canvas.getAbstractShapesAtPosition = () => [canvas];
canvas.getZoom = () => 1;
canvas.update = () => {};
let selection = [];
// Like Signavio's Save plugin: counts changes, warns before leaving, saves on "file.dosave".
let changes = 0;
const model = { new: false, revision: 1, name: "Mock" };
window.onbeforeunload = () => (changes ? "unsaved" : undefined);
window.mock = { model, saves: 0, imports: [], canvas, select: (test) => { selection = canvas.getChildShapes(true).filter(test); }, keys: [] };
const facade = {
  getCanvas: () => canvas, getSelection: () => selection, setSelection: (s) => { selection = s; },
  getStencilSets: () => ({ values: () => [{ stencil: (id) => stencil(id.split("#")[1]), namespace: () => NS }] }),
  getRules: () => ({ canContain: () => true }),
  executeCommands: (commands) => { changes += 1; commands.forEach((c) => c.execute()); },
  getModelMetaData: () => model,
  raiseEvent: ({ type, successClb }) => { if (type === "file.dosave") setTimeout(() => { changes = 0; window.mock.saves += 1; successClb(); }, 50); },
  eventCoordinates: ({ clientX, clientY }) => point(clientX - 250, clientY - 60),
  importJSON: (json) => { changes += 1; window.mock.imports.push(json); const added = json.childShapes.map((s) => make(s, canvas)); canvas.children.push(...added); selection = added; return added; },
};
// The real editor needs a few seconds as well.
setTimeout(() => { window.Ext = { ComponentMgr: { all: { items: [{}, { facade }] } } }; }, 1200);
window.addEventListener("keydown", (event) => window.mock.keys.push(event.key));
