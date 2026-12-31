import { shortcutLabels } from "../shared/shortcuts";
import { h, icon, keycaps } from "./dom";
import type { Layer, Shell } from "./shell";

export type MenuItem = {
  title: string;
  icon?: HTMLElement;
  shortcut?: string;
  hint?: string;
  section?: string;
  danger?: boolean;
  current?: boolean;
  keywords?: string;
  run: () => void;
};

export type MenuOptions = {
  items: MenuItem[];
  placeholder: string;
  heading?: string;
  /** "actions" and "sets" sit in the corners of the panel, a point places it freely. */
  place: "actions" | "sets" | { left: number; top: number; right: number; bottom: number };
  /** Pressing the opening shortcut again closes the menu. */
  toggle?: string;
  /** Number keys pick an entry directly. */
  numbered?: boolean;
  /** Offered when nothing matches the typed text. */
  fallback?: (query: string) => MenuItem;
};

const matches = (item: MenuItem, query: string): boolean =>
  query.toLowerCase().split(/\s+/).every((word) => `${item.title} ${item.section ?? ""} ${item.keywords ?? ""}`.toLowerCase().includes(word));

export function openMenu(shell: Shell, options: MenuOptions): void {
  let visible = options.items;
  let selected = Math.max(0, options.items.findIndex((item) => item.current));
  let rows: HTMLElement[] = [];

  const input = h("input", { type: "text", placeholder: options.placeholder, "aria-label": options.placeholder, spellcheck: "false", autocomplete: "off" });
  const list = h("div.menu-list", { role: "listbox" });
  const box = h("div.menu", {}, options.heading ? h("div.menu-heading", {}, options.heading) : null, list, h("div.menu-search", {}, input));
  const element = h("div.menu-layer", { onclick: (event: Event) => event.target === element && shell.close(layer) }, box);

  const run = (item: MenuItem | undefined): void => {
    if (!item) return;
    shell.close(layer);
    item.run();
  };
  const select = (index: number, scroll = true): void => {
    rows[selected]?.setAttribute("aria-selected", "false");
    selected = index;
    rows[selected]?.setAttribute("aria-selected", "true");
    if (scroll) rows[selected]?.scrollIntoView({ block: "nearest" });
  };
  const render = (): void => {
    let section: string | undefined;
    list.replaceChildren();
    rows = visible.map((item, index) => {
      if (item.section && item.section !== section) list.append(h("div.menu-section", {}, item.section));
      else if (!item.section && section) list.append(h("div.menu-line"));
      section = item.section;
      const number = options.numbered && index < 9 && visible === options.items ? String(index + 1) : "";
      const row = h("div.menu-item", {
        role: "option", "aria-selected": String(index === selected), "data-danger": item.danger ? "true" : undefined,
        onclick: () => run(item), onmousemove: () => index !== selected && select(index, false),
      },
      item.icon ?? null, h("span.menu-title", { title: item.title }, item.title),
      item.hint ? h("span.menu-hint", {}, item.hint) : null,
      item.current ? icon("check") : null,
      item.shortcut ? keycaps(shortcutLabels(item.shortcut)) : number ? keycaps([number]) : null);
      list.append(row);
      return row;
    });
    if (rows.length === 0) list.append(h("div.menu-empty", {}, "Nothing found"));
  };

  input.oninput = () => {
    const query = input.value.trim();
    visible = query ? options.items.filter((item) => matches(item, query)) : options.items;
    if (visible.length === 0 && options.fallback) visible = [options.fallback(query)];
    selected = 0;
    render();
  };

  const layer: Layer = {
    element,
    focus: () => input.focus({ preventScroll: true }),
    onKey(event, shortcut) {
      const { key } = event;
      const step = key === "ArrowDown" || (key === "Tab" && !event.shiftKey) ? 1 : key === "ArrowUp" || key === "Tab" ? -1 : 0;
      if (step) select((selected + step + visible.length) % Math.max(1, visible.length));
      else if (key === "Enter") run(visible[selected]);
      else if (key === "Escape") {
        if (input.value) {
          input.value = "";
          input.dispatchEvent(new Event("input"));
        } else shell.close(layer);
      } else if (shortcut && shortcut === options.toggle) shell.close(layer);
      else if (options.numbered && !input.value && /^[1-9]$/.test(shortcut?.split("+").at(-1) ?? "")) run(visible[Number(shortcut!.split("+").at(-1)) - 1]);
      else {
        const direct = shortcut && options.items.find((item) => item.shortcut === shortcut);
        if (!direct) return;
        run(direct);
      }
      event.preventDefault();
    },
  };

  render();
  if (typeof options.place === "string") box.dataset.place = options.place;
  shell.open(layer);
  if (typeof options.place !== "string") {
    const { left, right, top } = options.place;
    const { width, height } = box.getBoundingClientRect();
    const gap = 12;
    const x = right + gap + width < innerWidth ? right + gap : left - gap - width;
    box.style.left = `${Math.max(gap, Math.min(x, innerWidth - width - gap))}px`;
    box.style.top = `${Math.max(gap, Math.min(top, innerHeight - height - gap))}px`;
  }
  rows[selected]?.scrollIntoView({ block: "nearest" });
}
