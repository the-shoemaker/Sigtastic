import { isComplex } from "../bpmn/snippet";
import { renderPreview } from "../bpmn/render";
import {
  BUILTIN_SET_ID, activeSet, addComponent, allSets, createSet, deleteSet, describe, editComponent, isBuiltinChanged,
  moveComponent, removeComponent, renameSet, resetBuiltin, search, setActive, type Component, type ComponentSet, type Library,
} from "../library/library";
import { updateLibrary } from "../library/store";
import { shortcutFor, shortcutLabels, type ActionId, type ShortcutOverrides } from "../shared/shortcuts";
import { openDialog, openPreview } from "./dialog";
import { h, icon, keycaps, svg } from "./dom";
import { openMenu, type MenuItem } from "./menu";
import type { Layer, Shell } from "./shell";

type Entry = { component: Component; setId: string; card: HTMLElement };
/** Where the user was in the panel. */
export type PanelPosition = { query: string; componentId: string; scroll: number };
type PanelActions = {
  insert: (component: Component) => void;
  copy: (component: Component) => void;
  saveSelection: () => void;
  openSettings: () => void;
};

/** Every card has the same height. A diagram is exactly two cards wide. */
const THUMB = { width: 260, height: 76 };

const thumbs = new WeakMap<Component, string>();
const thumbnail = (component: Component): string => {
  let markup = thumbs.get(component);
  if (!markup) thumbs.set(component, markup = renderPreview(component.snippet, THUMB.width, THUMB.height));
  return markup;
};
const largePreview = (component: Component, width: number, height: number): string =>
  renderPreview(component.snippet, width, height, 1.5);

export class Panel implements Layer {
  readonly element: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly results = h("div.results", { role: "listbox", "aria-label": "Components" });
  private readonly setButton: HTMLButtonElement;
  private readonly status = h("div.status");
  private readonly footerActions = h("div.footer-actions");
  private entries: Entry[] = [];
  private selected = 0;
  /** Kept here, because an element that was removed from the page reports 0. */
  private scroll = 0;

  constructor(
    private readonly shell: Shell,
    private library: Library,
    private shortcuts: ShortcutOverrides,
    private readonly actions: PanelActions,
  ) {
    this.input = h("input", {
      type: "text", placeholder: "Search components…", "aria-label": "Search components", spellcheck: "false", autocomplete: "off",
      oninput: () => this.render(),
    });
    this.results.onscroll = () => { this.scroll = this.results.scrollTop; };
    this.setButton = h("button.set-button", { type: "button", onclick: () => this.openSets() });
    this.element = h("div.panel-layer", { onmousedown: (event: Event) => event.target === this.element && this.close() },
      h("section.panel", { role: "dialog", "aria-label": "Sigtastic components" },
        h("header", {}, icon("search"), this.input, this.setButton),
        this.results,
        h("footer", {}, this.status, this.footerActions)));
    this.renderChrome();
    this.render();
  }

  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  close(): void {
    this.shell.close(this);
  }

  get position(): PanelPosition {
    return { query: this.input.value, componentId: this.current?.component.id ?? "", scroll: this.scroll };
  }

  /** Back to where the user was. Call it while the panel is visible. */
  restore({ query, componentId, scroll }: PanelPosition): void {
    this.input.value = query;
    this.render(componentId);
    this.results.scrollTop = scroll;
    // Typing starts a new search instead of adding to the old one.
    this.input.select();
  }

  update(library: Library, shortcuts: ShortcutOverrides): void {
    this.library = library;
    this.shortcuts = shortcuts;
    this.renderChrome();
    this.render(this.current?.component.id);
  }

  /* --------------------------------------------------------------- render */

  private get current(): Entry | undefined {
    return this.entries[this.selected];
  }

  private key(id: ActionId): string {
    return shortcutFor(id, this.shortcuts);
  }

  private renderChrome(): void {
    const set = activeSet(this.library);
    this.setButton.replaceChildren(icon(set.builtin ? "set" : "star"), h("span", {}, set.name), icon("chevron"), keycaps(shortcutLabels(this.key("switch-set"))));
    this.setButton.title = `Switch set: ${set.name}`;
    this.footerActions.replaceChildren(
      h("button", { type: "button", onclick: () => this.run("insert") }, "Insert", keycaps(shortcutLabels(this.key("insert")))),
      h("i"),
      h("button", { type: "button", onclick: () => this.openActions() }, "Actions", keycaps(shortcutLabels(this.key("actions")))),
      h("i"),
      h("button", { type: "button", onclick: () => this.run("settings") }, "Settings", keycaps(shortcutLabels(this.key("settings")))),
    );
  }

  private render(keepId?: string): void {
    const query = this.input.value.trim();
    const active = activeSet(this.library);
    const groups: { title: string; set: ComponentSet; components: Component[] }[] = [];

    const found = search(active.components, query);
    if (active.builtin && !query) {
      for (const component of found) {
        const last = groups.at(-1);
        if (last && last.title === component.section) last.components.push(component);
        else groups.push({ title: component.section ?? "", set: active, components: [component] });
      }
    } else if (found.length > 0) {
      groups.push({ title: query ? active.name : "", set: active, components: found });
    }
    if (query) {
      for (const set of allSets(this.library)) {
        if (set.id === active.id) continue;
        const others = search(set.components, query);
        if (others.length > 0) groups.push({ title: set.name, set, components: others });
      }
    }

    this.entries = [];
    this.results.replaceChildren(...groups.flatMap(({ title, set, components }) => [
      ...(title ? [h("h3", {}, title, h("span", {}, String(components.length)))] : []),
      h("div.grid", {}, ...components.map((component) => this.createCard(component, set.id))),
    ]));
    if (this.entries.length === 0) this.results.append(this.emptyState(query, active));

    const kept = keepId ? this.entries.findIndex(({ component }) => component.id === keepId) : -1;
    this.selected = kept >= 0 ? kept : keepId ? Math.max(0, Math.min(this.selected, this.entries.length - 1)) : 0;
    this.select(this.selected, kept >= 0);
    if (kept < 0 && !keepId) this.results.scrollTop = 0;
  }

  private createCard(component: Component, setId: string): HTMLElement {
    const index = this.entries.length;
        const note = describe(component);
    const card = h("div.card", {
      role: "option", "aria-selected": "false", "aria-label": component.name, title: note ? `${component.name}\n${note}` : component.name,
      "data-complex": isComplex(component.snippet) ? "true" : undefined,
      onmousedown: (event: Event) => event.preventDefault(),
      onclick: () => {
        this.select(index);
        this.run("insert");
      },
      oncontextmenu: (event: Event) => {
        event.preventDefault();
        this.select(index);
        this.openActions();
      },
    }, svg(thumbnail(component), "thumb"), h("div.name", {}, component.name));
    this.entries.push({ component, setId, card });
    return card;
  }

  private emptyState(query: string, set: ComponentSet): HTMLElement {
    if (query) return h("div.empty", {}, icon("search"), h("strong", {}, `Nothing found for “${query}”`), h("p", {}, "Try another word, or switch to a different set."));
    return h("div.empty", {}, icon("star"), h("strong", {}, `${set.name} is empty`),
      h("p", {}, "Select something in your diagram and press ", keycaps(shortcutLabels(this.key("save-selection"))), " to save it."),
      h("p", {}, "Or press ", keycaps(shortcutLabels(this.key("add-to-set"))), " on any component in another set."));
  }

  private select(index: number, scroll = true): void {
    this.current?.card.setAttribute("aria-selected", "false");
    this.selected = index;
    const entry = this.current;
    if (!entry) {
      this.status.replaceChildren(h("span.status-name", {}, activeSet(this.library).name));
      return;
    }
    entry.card.setAttribute("aria-selected", "true");
    if (scroll) entry.card.scrollIntoView({ block: "nearest" });
    // The scroll event comes a frame later, and the panel may be closed by then.
    this.scroll = this.results.scrollTop;
    const note = describe(entry.component);
    this.status.replaceChildren(h("span.status-name", {}, entry.component.name), note ? h("span.status-note", {}, note) : "");
    this.status.title = note ? `${entry.component.name}\n${note}` : entry.component.name;
  }

  /* ------------------------------------------------------------- keyboard */

  onKey(event: KeyboardEvent, shortcut: string | null): void {
    const bound = (["insert", "copy", "actions", "switch-set", "preview", "add-to-set", "duplicate", "rename", "delete", "move-earlier", "move-later", "settings"] as const)
      .find((id) => this.key(id) === shortcut);
    if (bound) this.run(bound);
    else if (event.key === "Escape") {
      if (this.input.value) {
        this.input.value = "";
        this.render();
      } else this.close();
    } else if (event.key === "Tab") this.step(event.shiftKey ? -1 : 1);
    else if (/^Arrow/.test(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      if (event.key === "ArrowLeft") this.step(-1);
      else if (event.key === "ArrowRight") this.step(1);
      else this.stepRow(event.key === "ArrowDown" ? 1 : -1);
    } else return;
    event.preventDefault();
  }

  private step(offset: number): void {
    const next = this.selected + offset;
    if (this.entries[next]) this.select(next);
  }

  /** Next row by position, because sections and wide cards make rows uneven. */
  private stepRow(direction: 1 | -1): void {
    const from = this.current?.card.getBoundingClientRect();
    if (!from) return;
    const center = from.left + Math.min(from.width, 130) / 2;
    let best: { index: number; row: number; distance: number } | null = null;
    this.entries.forEach(({ card }, index) => {
      const rect = card.getBoundingClientRect();
      const row = (rect.top - from.top) * direction;
      if (row < 4) return;
      const distance = Math.abs(Math.max(rect.left, Math.min(center, rect.right)) - center);
      if (!best || row < best.row - 4 || (row < best.row + 4 && distance < best.distance)) best = { index, row, distance };
    });
    const target = best as { index: number } | null;
    if (target) this.select(target.index);
    else if (direction < 0) this.results.scrollTop = 0;
  }

  /* -------------------------------------------------------------- actions */

  private change(change: (library: Library) => Library, message?: string): void {
    updateLibrary(change).then(
      (library) => {
        this.library = library;
        this.renderChrome();
        this.render(this.current?.component.id ?? "-");
        if (message) this.shell.toast(message);
      },
      () => this.shell.toast("Couldn't save. Reload the page and try again.", "error"),
    );
  }

  private run(id: ActionId): void {
    if (id === "actions") return this.openActions();
    if (id === "switch-set") return this.openSets();
    if (id === "settings") {
      this.close();
      return this.actions.openSettings();
    }
    const entry = this.current;
    if (!entry) return;
    const { component, setId } = entry;
    const own = setId !== BUILTIN_SET_ID;
    switch (id) {
      case "insert":
        this.close();
        return this.actions.insert(component);
      case "copy":
        this.close();
        return this.actions.copy(component);
      case "preview":
        return openPreview(this.shell, component.name,
          largePreview(component, Math.min(innerWidth * 0.8, 1100), Math.min(innerHeight * 0.7, 640)),
          () => this.run("insert"));
      case "add-to-set":
        return this.openAddTo(component);
      case "duplicate":
        if (own) this.change((library) => addComponent(library, setId, component, component.id), `Duplicated “${component.name}”`);
        else this.openAddTo(component);
        return;
      case "rename":
        return void this.edit(component, setId);
      case "delete":
        return void this.remove(component, setId);
      case "move-earlier":
      case "move-later":
        if (own && !this.input.value) this.change((library) => moveComponent(library, setId, component.id, id === "move-earlier" ? -1 : 1));
        return;
      default:
    }
  }

  private async edit(component: Component, setId: string): Promise<void> {
    const values = await openDialog(this.shell, {
      title: "Edit component", confirm: "Save", preview: largePreview(component, 374, 150),
      fields: [
        { key: "name", label: "Name", value: component.name },
        { key: "note", label: "Description", value: component.note, optional: true, placeholder: describe(component) || "Optional" },
      ],
    });
    if (values) this.change((library) => editComponent(library, setId, component.id, { name: values.name!, note: values.note! }));
  }

  private async remove(component: Component, setId: string): Promise<void> {
    const builtin = setId === BUILTIN_SET_ID;
    const answer = await openDialog(this.shell, {
      title: builtin ? `Hide “${component.name}”?` : `Remove “${component.name}”?`,
      message: builtin ? "You can bring it back with “Restore built-in components”." : "This can't be undone.",
      confirm: builtin ? "Hide" : "Remove", danger: true,
    });
    if (answer) this.change((library) => removeComponent(library, setId, component.id));
  }

  private openAddTo(component: Component): void {
    openMenu(this.shell, {
      heading: `Add “${component.name}” to`, placeholder: "Find a set…", place: "actions", toggle: this.key("add-to-set"),
      fallback: (query) => ({ title: `New set “${query}”`, icon: icon("plus"), run: () => this.addSet(query, [component]) }),
      items: [
        ...this.library.sets.map((set): MenuItem => ({
          title: set.name, icon: icon("star"), hint: String(set.components.length),
          run: () => this.change((library) => addComponent(library, set.id, component), `Added to ${set.name}`),
        })),
        { title: "New set…", icon: icon("plus"), section: "Create", run: () => void this.newSet([component]) },
      ],
    });
  }

  private async newSet(components: Component[] = [], suggestion = ""): Promise<void> {
    const values = await openDialog(this.shell, {
      title: "New set", confirm: "Create",
      fields: [{ key: "name", label: "Name", value: suggestion, placeholder: "For example: Order process" }],
    });
    if (values) this.addSet(values.name!, components);
  }

  private addSet(name: string, components: Component[] = []): void {
    this.input.value = "";
    this.change((library) => createSet(library, name, components), `Created ${name}`);
  }

  private openSets(): void {
    openMenu(this.shell, {
      placeholder: "Find a set…", place: "sets", toggle: this.key("switch-set"),
      fallback: (query) => ({ title: `New set “${query}”`, icon: icon("plus"), run: () => this.addSet(query) }),
      items: [
        ...allSets(this.library).map((set): MenuItem => ({
          title: set.name, icon: icon(set.builtin ? "set" : "star"), hint: String(set.components.length),
          current: set.id === this.library.activeSetId,
          run: () => {
            this.input.value = "";
            this.selected = 0;
            this.library = setActive(this.library, set.id);
            this.renderChrome();
            this.render();
            void updateLibrary((library) => setActive(library, set.id));
          },
        })),
        { title: "New set…", icon: icon("plus"), section: "Create", run: () => void this.newSet() },
      ],
    });
  }

  private openActions(): void {
    const entry = this.current;
    const active = activeSet(this.library);
    const items: MenuItem[] = [];
    if (entry) {
      const { component, setId } = entry;
      const own = setId !== BUILTIN_SET_ID;
      const section = component.name;
      const action = (id: ActionId, title: string, name: Parameters<typeof icon>[0], danger = false): void => {
        items.push({ title, icon: icon(name), shortcut: this.key(id), section, danger, run: () => this.run(id) });
      };
      action("insert", "Insert into diagram", "insert");
      action("copy", "Copy to Signavio clipboard", "copy");
      action("preview", "Large preview", "eye");
      action("rename", "Edit name and description…", "edit");
      action("add-to-set", "Add to set…", "star");
      if (own) {
        action("duplicate", "Duplicate", "duplicate");
        if (!this.input.value) {
          action("move-earlier", "Move earlier", "up");
          action("move-later", "Move later", "down");
        }
      }
      action("delete", own ? "Remove from set" : "Hide", "trash", true);
    }

    const section = `Set: ${active.name}`;
    items.push({ title: "Save selection from diagram…", icon: icon("capture"), shortcut: this.key("save-selection"), section, run: this.actions.saveSelection });
    items.push({ title: "New set…", icon: icon("plus"), section, run: () => void this.newSet() });
    items.push({ title: "Duplicate set…", icon: icon("duplicate"), section, run: () => void this.newSet(active.components, `${active.name} copy`) });
    if (!active.builtin) {
      items.push({ title: "Rename set…", icon: icon("edit"), section, run: () => void this.renameActive(active) });
      items.push({ title: "Delete set…", icon: icon("trash"), section, danger: true, run: () => void this.deleteActive(active) });
    } else if (isBuiltinChanged(this.library)) {
      items.push({ title: "Restore built-in components", icon: icon("reset"), section, run: () => this.change(resetBuiltin, "Built-in components restored") });
    }
    items.push({ title: "Settings and all shortcuts", icon: icon("settings"), shortcut: this.key("settings"), section: "Sigtastic", run: () => this.run("settings") });
    openMenu(this.shell, { items, placeholder: "Search actions…", place: "actions", toggle: this.key("actions") });
  }

  private async renameActive(set: ComponentSet): Promise<void> {
    const values = await openDialog(this.shell, { title: "Rename set", confirm: "Save", fields: [{ key: "name", label: "Name", value: set.name }] });
    if (values) this.change((library) => renameSet(library, set.id, values.name!));
  }

  private async deleteActive(set: ComponentSet): Promise<void> {
    const count = set.components.length;
    const answer = await openDialog(this.shell, {
      title: `Delete “${set.name}”?`, confirm: "Delete", danger: true,
      message: count ? `Its ${count === 1 ? "component is" : `${count} components are`} deleted too. This can't be undone.` : "The set is empty.",
    });
    if (answer) this.change((library) => deleteSet(library, set.id), `Deleted ${set.name}`);
  }
}
