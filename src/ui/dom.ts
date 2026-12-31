type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** `h("button.primary", { onclick }, "Save")` */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split(".");
  const element = document.createElement(name!) as HTMLElementTagNameMap[K];
  if (classes.length) element.className = classes.join(" ");
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on") || key === "value" || key === "htmlFor") (element as unknown as Props)[key] = value;
    else element.setAttribute(key, value === true ? "" : String(value));
  }
  element.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false));
  return element;
}

/** Only for markup built by this extension; text from diagrams is escaped by the renderer. */
export function svg(markup: string, className = "icon"): HTMLElement {
  const holder = h("span", { class: className });
  const parsed = new DOMParser().parseFromString(markup.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"'), "image/svg+xml");
  holder.append(document.importNode(parsed.documentElement, true));
  return holder;
}

const stroke = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const ICONS = {
  search: `<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>`,
  insert: `<path d="M12 5v14M5 12h14"/>`,
  copy: `<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v.5"/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>`,
  edit: `<path d="m4 20 1-4.5L16.5 4a2.12 2.12 0 0 1 3 3L8 18.5 4 20ZM14 6.5l3 3"/>`,
  star: `<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.8l-5.3 2.9 1.1-5.9L3.5 9.7l5.9-.8Z"/>`,
  duplicate: `<rect x="3.5" y="3.5" width="12" height="12" rx="2.5"/><path d="M19 8.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8.5 19"/>`,
  trash: `<path d="M4 6.5h16M9.5 6.5V4.5h5v2M6 6.5l1 13h10l1-13M10 10.5v5.5M14 10.5v5.5"/>`,
  up: `<path d="M12 19V5M6 11l6-6 6 6"/>`,
  down: `<path d="M12 5v14M6 13l6 6 6-6"/>`,
  set: `<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  reset: `<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 3.5v5h5"/>`,
  settings: `<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>`,
  check: `<path d="m5 12.5 4.5 4.5L19 7.5"/>`,
  chevron: `<path d="m7 10 5 5 5-5"/>`,
  keyboard: `<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8"/>`,
  appearance: `<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor"/>`,
  capture: `<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M12 9v6M9 12h6"/>`,
} as const;
export type IconName = keyof typeof ICONS;
export const icon = (name: IconName): HTMLElement => svg(stroke(ICONS[name]));

export const keycaps = (labels: string[]): HTMLElement => h("span.keys", { "aria-hidden": "true" }, ...labels.map((label) => h("kbd", {}, label)));
