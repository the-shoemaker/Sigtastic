import { newId, type Shape, type ShapeProps, type Snippet } from "./snippet";

export type Family =
  | "activity" | "gateway" | "start" | "intermediate" | "end"
  | "swimlane" | "data" | "artifact" | "connector";

export type Glyph =
  | "none" | "message" | "timer" | "escalation" | "conditional" | "error" | "cancel" | "compensation"
  | "signal" | "multiple" | "parallel-multiple" | "link" | "terminate"
  | "user" | "service" | "send" | "receive" | "manual" | "script" | "business-rule"
  | "exclusive" | "parallel" | "inclusive" | "event-based" | "complex";

export type StencilInfo = {
  id: string;
  title: string;
  family: Family;
  w: number;
  h: number;
  glyph: Glyph;
  /** Filled markers: throwing and end events. */
  solid?: boolean;
};

const event = (id: string, title: string, family: "start" | "intermediate" | "end", glyph: Glyph, solid = false): StencilInfo =>
  ({ id, title, family, glyph, solid, w: family === "end" ? 28 : 30, h: family === "end" ? 28 : 30 });
const gateway = (id: string, title: string, glyph: Glyph): StencilInfo => ({ id, title, family: "gateway", glyph, w: 40, h: 40 });
const box = (id: string, title: string, family: Family, w: number, h: number): StencilInfo => ({ id, title, family, glyph: "none", w, h });

/** Every BPMN 2.0 stencil of Signavio, also the ones the active modeling subset hides in the sidebar. */
export const STENCILS: StencilInfo[] = [
  box("Task", "Task", "activity", 100, 80),
  box("CollapsedSubprocess", "Collapsed Subprocess", "activity", 100, 80),
  box("Subprocess", "Expanded Subprocess", "activity", 240, 160),
  box("CollapsedEventSubprocess", "Collapsed Event Subprocess", "activity", 100, 80),
  box("EventSubprocess", "Event Subprocess", "activity", 240, 160),

  gateway("Exclusive_Databased_Gateway", "Exclusive Gateway", "exclusive"),
  gateway("ParallelGateway", "Parallel Gateway", "parallel"),
  gateway("InclusiveGateway", "Inclusive Gateway", "inclusive"),
  gateway("EventbasedGateway", "Event-Based Gateway", "event-based"),
  gateway("ComplexGateway", "Complex Gateway", "complex"),

  event("StartNoneEvent", "Start Event", "start", "none"),
  event("StartMessageEvent", "Message Start", "start", "message"),
  event("StartTimerEvent", "Timer Start", "start", "timer"),
  event("StartConditionalEvent", "Conditional Start", "start", "conditional"),
  event("StartSignalEvent", "Signal Start", "start", "signal"),
  event("StartEscalationEvent", "Escalation Start", "start", "escalation"),
  event("StartErrorEvent", "Error Start", "start", "error"),
  event("StartCompensationEvent", "Compensation Start", "start", "compensation"),
  event("StartMultipleEvent", "Multiple Start", "start", "multiple"),
  event("StartParallelMultipleEvent", "Parallel Multiple Start", "start", "parallel-multiple"),

  event("IntermediateEvent", "Intermediate Event", "intermediate", "none"),
  event("IntermediateMessageEventCatching", "Message Catch", "intermediate", "message"),
  event("IntermediateMessageEventThrowing", "Message Throw", "intermediate", "message", true),
  event("IntermediateTimerEvent", "Timer", "intermediate", "timer"),
  event("IntermediateConditionalEvent", "Conditional", "intermediate", "conditional"),
  event("IntermediateSignalEventCatching", "Signal Catch", "intermediate", "signal"),
  event("IntermediateSignalEventThrowing", "Signal Throw", "intermediate", "signal", true),
  event("IntermediateLinkEventCatching", "Link Catch", "intermediate", "link"),
  event("IntermediateLinkEventThrowing", "Link Throw", "intermediate", "link", true),
  event("IntermediateEscalationEvent", "Escalation Catch", "intermediate", "escalation"),
  event("IntermediateEscalationEventThrowing", "Escalation Throw", "intermediate", "escalation", true),
  event("IntermediateErrorEvent", "Error Catch", "intermediate", "error"),
  event("IntermediateCancelEvent", "Cancel Catch", "intermediate", "cancel"),
  event("IntermediateCompensationEventCatching", "Compensation Catch", "intermediate", "compensation"),
  event("IntermediateCompensationEventThrowing", "Compensation Throw", "intermediate", "compensation", true),
  event("IntermediateMultipleEventCatching", "Multiple Catch", "intermediate", "multiple"),
  event("IntermediateMultipleEventThrowing", "Multiple Throw", "intermediate", "multiple", true),
  event("IntermediateParallelMultipleEventCatching", "Parallel Multiple Catch", "intermediate", "parallel-multiple"),

  event("EndNoneEvent", "End Event", "end", "none"),
  event("EndMessageEvent", "Message End", "end", "message", true),
  event("EndTerminateEvent", "Terminate End", "end", "terminate", true),
  event("EndErrorEvent", "Error End", "end", "error", true),
  event("EndSignalEvent", "Signal End", "end", "signal", true),
  event("EndEscalationEvent", "Escalation End", "end", "escalation", true),
  event("EndCancelEvent", "Cancel End", "end", "cancel", true),
  event("EndCompensationEvent", "Compensation End", "end", "compensation", true),
  event("EndMultipleEvent", "Multiple End", "end", "multiple", true),

  box("Pool", "Pool / Lane", "swimlane", 600, 250),
  box("CollapsedPool", "Collapsed Pool", "swimlane", 600, 60),
  box("Lane", "Lane", "swimlane", 570, 125),
  box("VerticalPool", "Pool / Lane", "swimlane", 250, 600),
  box("CollapsedVerticalPool", "Collapsed Pool", "swimlane", 60, 600),
  box("VerticalLane", "Lane", "swimlane", 125, 570),
  box("processparticipant", "Additional Participant", "swimlane", 54, 54),

  box("DataObject", "Data Object", "data", 40, 50),
  box("DataStore", "Data Store", "data", 63, 61),
  box("Message", "Message", "data", 45, 30),
  box("ITSystem", "IT System", "data", 64, 58),

  box("TextAnnotation", "Text Annotation", "artifact", 100, 50),
  box("Group", "Group", "artifact", 240, 160),

  box("SequenceFlow", "Sequence Flow", "connector", 120, 0),
  box("MessageFlow", "Message Flow", "connector", 120, 0),
  box("Association_Undirected", "Association", "connector", 120, 0),
  box("Association_Unidirectional", "Directed Association", "connector", 120, 0),
  box("Association_Bidirectional", "Two-Way Association", "connector", 120, 0),
];

const BY_ID = new Map(STENCILS.map((stencil) => [stencil.id, stencil]));

export const stencilInfo = (id: string): StencilInfo =>
  BY_ID.get(id) ?? box(id, id.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"), "artifact", 100, 80);

/* --------------------------------------------------------------- task types */

export type TaskType = { value: string; title: string; glyph: Glyph };

/** `value` is exactly what Signavio stores in `oryx-tasktype`. */
export const TASK_TYPES: TaskType[] = [
  { value: "None", title: "Task", glyph: "none" },
  { value: "User", title: "User Task", glyph: "user" },
  { value: "Service", title: "Service Task", glyph: "service" },
  { value: "Send", title: "Send Task", glyph: "send" },
  { value: "Receive", title: "Receive Task", glyph: "receive" },
  { value: "Manual", title: "Manual Task", glyph: "manual" },
  { value: "Script", title: "Script Task", glyph: "script" },
  { value: "Business Rule", title: "Business Rule Task", glyph: "business-rule" },
];

export const taskType = (properties: ShapeProps): TaskType =>
  TASK_TYPES.find((type) => type.value === properties.tasktype) ?? TASK_TYPES[0]!;

export const isCallActivity = (properties: ShapeProps): boolean => String(properties.callacitivity) === "true";

/** Name of the kind of element, for example "User Task" or "Timer Start". */
export function kindTitle(shape: Shape): string {
  if (shape.stencil.id === "Task") {
    return isCallActivity(shape.properties) ? "Call Activity" : taskType(shape.properties).title;
  }
  return stencilInfo(shape.stencil.id).title;
}

/* ------------------------------------------------------------- type changes */

export type TypeOption = { key: string; stencil: string; tasktype?: string; title: string };

const MORPH_GROUPS: string[][] = [
  ["CollapsedEventSubprocess", "EventSubprocess"],
  ["DataObject", "DataStore", "Message", "ITSystem"],
  ["SequenceFlow", "Association_Undirected", "Association_Unidirectional", "Association_Bidirectional", "MessageFlow"],
  ...(["gateway", "start", "intermediate", "end"] as const).map((family) =>
    STENCILS.filter((stencil) => stencil.family === family).map((stencil) => stencil.id),
  ),
];

/** Everything an element can be turned into, including its current type. Mirrors Signavio's morphing rules. */
export function typeOptions(stencilId: string): TypeOption[] {
  if (["Task", "CollapsedSubprocess", "Subprocess"].includes(stencilId)) {
    return [
      ...TASK_TYPES.map((type) => ({ key: `Task:${type.value}`, stencil: "Task", tasktype: type.value, title: type.title })),
      ...["CollapsedSubprocess", "Subprocess"].map((id) => ({ key: id, stencil: id, title: stencilInfo(id).title })),
    ];
  }
  const group = MORPH_GROUPS.find((ids) => ids.includes(stencilId)) ?? [];
  return group.map((id) => ({ key: id, stencil: id, title: stencilInfo(id).title }));
}

export const typeKey = (stencilId: string, tasktype?: string): string =>
  stencilId === "Task" ? `Task:${tasktype || "None"}` : stencilId;

/* ------------------------------------------------------- building snippets */

type NodeOptions = { props?: ShapeProps; x?: number; y?: number; w?: number; h?: number; children?: Shape[] };

export function node(stencilId: string, options: NodeOptions = {}): Shape {
  const info = stencilInfo(stencilId);
  const { props = {}, x = 0, y = 0, w = info.w, h = info.h, children = [] } = options;
  return {
    resourceId: newId(),
    stencil: { id: stencilId },
    properties: props,
    bounds: { upperLeft: { x, y }, lowerRight: { x: x + w, y: y + h } },
    dockers: [],
    outgoing: [],
    childShapes: children,
  };
}

/** Edge between two nodes; `via` are absolute bend points. */
export function connect(from: Shape, to: Shape, name = "", via: { x: number; y: number }[] = []): Shape {
  const center = (shape: Shape) => ({
    x: (shape.bounds.lowerRight.x - shape.bounds.upperLeft.x) / 2,
    y: (shape.bounds.lowerRight.y - shape.bounds.upperLeft.y) / 2,
  });
  const edge = node("SequenceFlow", { props: name ? { name } : {} });
  edge.dockers = [center(from), ...via, center(to)];
  edge.outgoing = [{ resourceId: to.resourceId }];
  edge.target = { resourceId: to.resourceId };
  from.outgoing.push({ resourceId: edge.resourceId });
  return edge;
}

const looseEdge = (stencilId: string): Snippet => {
  const edge = node(stencilId);
  edge.dockers = [{ x: 0, y: 0 }, { x: 120, y: 0 }];
  return { shapes: [edge] };
};

export const stencilSnippet = (stencilId: string, props: ShapeProps = {}): Snippet => {
  if (stencilInfo(stencilId).family === "connector") return looseEdge(stencilId);
  return { shapes: [node(stencilId, { props })] };
};

/* ---------------------------------------------------------- built-in set */

export type CatalogItem = { id: string; name: string; section: string; keywords: string; build: () => Snippet };

const SECTIONS: { title: string; keywords: string; ids: string[] }[] = [
  { title: "Gateways", keywords: "decision split merge xor and or entscheidung verzweigung", ids: MORPH_GROUPS[3]! },
  { title: "Start events", keywords: "begin startereignis", ids: MORPH_GROUPS[4]! },
  { title: "Intermediate events", keywords: "boundary zwischenereignis catching throwing", ids: MORPH_GROUPS[5]! },
  { title: "End events", keywords: "stop finish endereignis", ids: MORPH_GROUPS[6]! },
  { title: "Swimlanes", keywords: "participant role department beteiligter bahn", ids: ["Pool", "CollapsedPool"] },
  { title: "Data", keywords: "document database file dokument daten nachricht", ids: MORPH_GROUPS[1]! },
  { title: "Artifacts", keywords: "comment note kommentar notiz gruppe", ids: ["TextAnnotation", "Group"] },
  { title: "Connectors", keywords: "arrow line connection pfeil verbindung", ids: MORPH_GROUPS[2]! },
];

const patterns: CatalogItem[] = [
  {
    id: "pattern:sequence", name: "Simple process", section: "Patterns", keywords: "template flow ablauf vorlage",
    build: () => {
      const start = node("StartNoneEvent", { x: 0, y: 25 });
      const first = node("Task", { x: 80, y: 0, props: { name: "First step" } });
      const second = node("Task", { x: 230, y: 0, props: { name: "Second step" } });
      const end = node("EndNoneEvent", { x: 380, y: 26 });
      return { shapes: [start, first, second, end, connect(start, first), connect(first, second), connect(second, end)] };
    },
  },
  {
    id: "pattern:decision", name: "Decision with two paths", section: "Patterns", keywords: "xor approval if else entscheidung freigabe",
    build: () => {
      const check = node("Task", { x: 0, y: 60, props: { name: "Check request" } });
      const split = node("Exclusive_Databased_Gateway", { x: 150, y: 80, props: { name: "Approved?" } });
      const yes = node("Task", { x: 250, y: 0, props: { name: "Process request" } });
      const no = node("Task", { x: 250, y: 120, props: { name: "Reject request" } });
      const merge = node("Exclusive_Databased_Gateway", { x: 410, y: 80 });
      return {
        shapes: [
          check, split, yes, no, merge, connect(check, split),
          connect(split, yes, "Yes", [{ x: 170, y: 40 }]), connect(split, no, "No", [{ x: 170, y: 160 }]),
          connect(yes, merge, "", [{ x: 430, y: 40 }]), connect(no, merge, "", [{ x: 430, y: 160 }]),
        ],
      };
    },
  },
  {
    id: "pattern:parallel", name: "Parallel tasks", section: "Patterns", keywords: "and split join gleichzeitig",
    build: () => {
      const split = node("ParallelGateway", { x: 0, y: 80 });
      const a = node("Task", { x: 90, y: 0, props: { name: "Task A" } });
      const b = node("Task", { x: 90, y: 120, props: { name: "Task B" } });
      const join = node("ParallelGateway", { x: 240, y: 80 });
      return {
        shapes: [
          split, a, b, join,
          connect(split, a, "", [{ x: 20, y: 40 }]), connect(split, b, "", [{ x: 20, y: 160 }]),
          connect(a, join, "", [{ x: 260, y: 40 }]), connect(b, join, "", [{ x: 260, y: 160 }]),
        ],
      };
    },
  },
  {
    id: "pattern:pool", name: "Pool with two lanes", section: "Patterns", keywords: "swimlane collaboration bahnen",
    build: () => ({
      shapes: [node("Pool", {
        w: 600, h: 250, props: { name: "Company" },
        children: [
          node("Lane", { x: 30, y: 0, props: { name: "Team A" } }),
          node("Lane", { x: 30, y: 125, props: { name: "Team B" } }),
        ],
      })],
    }),
  },
];

const activityWords = "activity step aufgabe aktivität schritt";

export const CATALOG: CatalogItem[] = [
  ...TASK_TYPES.map((type): CatalogItem => ({
    id: `Task:${type.value}`, name: type.title, section: "Activities", keywords: activityWords,
    build: () => stencilSnippet("Task", { tasktype: type.value }),
  })),
  {
    id: "Task:Call", name: "Call Activity", section: "Activities", keywords: `${activityWords} reuse global`,
    build: () => stencilSnippet("Task", { callacitivity: true }),
  },
  ...["CollapsedSubprocess", "Subprocess", "EventSubprocess", "CollapsedEventSubprocess"].map((id): CatalogItem => ({
    id, name: stencilInfo(id).title, section: "Activities", keywords: `${activityWords} teilprozess unterprozess`,
    build: () => stencilSnippet(id),
  })),
  ...SECTIONS.flatMap(({ title, keywords, ids }) => ids.map((id): CatalogItem => ({
    id, name: stencilInfo(id).title, section: title, keywords, build: () => stencilSnippet(id),
  }))),
  ...patterns,
];
