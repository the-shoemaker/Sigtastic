import { shortcutFromEvent } from "../shared/shortcuts";
import type { Settings, Theme } from "../shared/settings";
import { h } from "./dom";
import css from "./ui.css?inline";

export type Layer = {
  element: HTMLElement;
  /** Gets every key press while this layer is on top. */
  onKey(event: KeyboardEvent, shortcut: string | null): void;
  focus(): void;
  /** Called when the layer goes away for any reason. */
  onClose?(): void;
};

/**
 * One shadow root for the whole interface and one place that handles keys. While something is open,
 * Signavio sees no key presses at all, so Delete or ⌘Z can never change the diagram by accident.
 */
export class Shell {
  private host: HTMLElement | null = null;
  private root: HTMLElement | null = null;
  private layers: Layer[] = [];
  private toastElement: HTMLElement | null = null;
  private toastTimer = 0;
  private previousFocus: HTMLElement | null = null;
  private settings: Pick<Settings, "theme" | "blur"> = { theme: "dark", blur: true };

  constructor(private readonly onGlobalKey: (event: KeyboardEvent, shortcut: string) => boolean) {
    window.addEventListener("keydown", (event) => this.handleKey(event), true);
    for (const type of ["keyup", "keypress"] as const) {
      window.addEventListener(type, (event) => {
        if (this.isOpen) event.stopImmediatePropagation();
      }, true);
    }
  }

  get isOpen(): boolean {
    return this.layers.length > 0;
  }

  apply({ theme, blur }: { theme: Theme; blur: boolean }): void {
    this.settings = { theme, blur };
    if (!this.root) return;
    this.root.dataset.theme = theme;
    this.root.dataset.blur = String(blur);
  }

  open(layer: Layer): void {
    if (!this.isOpen) {
      this.previousFocus = document.activeElement as HTMLElement | null;
      this.hideToast();
    }
    this.mount().append(layer.element);
    this.layers.push(layer);
    layer.focus();
  }

  close(layer: Layer): void {
    const index = this.layers.indexOf(layer);
    if (index < 0) return;
    for (const closed of this.layers.splice(index).reverse()) {
      closed.element.remove();
      closed.onClose?.();
    }
    if (this.isOpen) this.layers.at(-1)!.focus();
    else if (this.previousFocus?.isConnected && this.previousFocus !== document.body) this.previousFocus.focus({ preventScroll: true });
  }

  closeAll(): void {
    if (this.layers[0]) this.close(this.layers[0]);
  }

  toast(message: string, kind: "info" | "error" = "info"): void {
    this.hideToast();
    this.toastElement = h("div.toast", { role: kind === "error" ? "alert" : "status", "data-kind": kind }, h("i"), message);
    this.mount().append(this.toastElement);
    this.toastTimer = window.setTimeout(() => this.hideToast(), kind === "error" ? 5000 : 2200);
  }

  private hideToast(): void {
    window.clearTimeout(this.toastTimer);
    this.toastElement?.remove();
    this.toastElement = null;
  }

  private mount(): HTMLElement {
    if (!this.host || !this.root) {
      this.host = document.createElement("sigtastic-ui");
      this.root = h("div.sigtastic");
      const style = document.createElement("style");
      style.textContent = css;
      this.host.attachShadow({ mode: "open" }).append(style, this.root);
      this.apply(this.settings);
      // Mouse events stay inside as well, otherwise the editor would start selecting and dragging.
      for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "wheel", "contextmenu"]) {
        this.host.addEventListener(type, (event) => event.stopPropagation());
      }
    }
    if (!this.host.isConnected) document.documentElement.append(this.host);
    return this.root;
  }

  private handleKey(event: KeyboardEvent): void {
    const shortcut = event.isComposing ? null : shortcutFromEvent(event);
    const layer = this.layers.at(-1);
    if (!layer) {
      if (shortcut && !event.repeat && this.onGlobalKey(event, shortcut)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }
    event.stopImmediatePropagation();
    if (event.isComposing) return;
    // The editor likes to grab the focus back.
    const active = this.host?.shadowRoot?.activeElement;
    if (!active || !layer.element.contains(active)) layer.focus();
    if (shortcut && !event.repeat && this.onGlobalKey(event, shortcut)) event.preventDefault();
    else layer.onKey(event, shortcut);
  }
}
