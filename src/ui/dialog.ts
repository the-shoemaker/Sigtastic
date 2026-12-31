import { h, svg } from "./dom";
import type { Layer, Shell } from "./shell";

type Field = { key: string; label: string; value: string; placeholder?: string; optional?: boolean; options?: { value: string; label: string }[] };
type DialogOptions = { title: string; message?: string; fields?: Field[]; confirm: string; danger?: boolean; preview?: string };

/** Resolves with the field values, or null when cancelled. */
export function openDialog(shell: Shell, options: DialogOptions): Promise<Record<string, string> | null> {
  return new Promise((resolve) => {
    let result: Record<string, string> | null = null;
    const inputs = (options.fields ?? []).map((field) => {
      const input = field.options
        ? h("select", {}, ...field.options.map(({ value, label }) => h("option", { value, selected: value === field.value }, label)))
        : h("input", { type: "text", value: field.value, placeholder: field.placeholder ?? "", spellcheck: "false", autocomplete: "off" });
      return { field, input };
    });
    const submit = (): void => {
      const missing = inputs.find(({ field, input }) => !field.optional && !input.value.trim());
      if (missing) {
        missing.input.focus();
        missing.input.setAttribute("aria-invalid", "true");
        return;
      }
      result = Object.fromEntries(inputs.map(({ field, input }) => [field.key, input.value.replace(/\s+/g, " ").trim()]));
      shell.close(layer);
    };
    const cancel = h("button", { type: "button", onclick: () => shell.close(layer) }, "Cancel");
    const confirm = h("button", { type: "button", class: options.danger ? "danger" : "primary", onclick: submit }, options.confirm);
    const element = h("div.dialog-layer", { onmousedown: (event: Event) => event.target === element && shell.close(layer) },
      h("div.dialog", { role: "dialog", "aria-modal": "true", "aria-label": options.title },
        h("h2", {}, options.title),
        options.message ? h("p", {}, options.message) : null,
        options.preview ? svg(options.preview, "dialog-preview") : null,
        ...inputs.map(({ field, input }) => h("label", {}, field.label, input)),
        h("div.dialog-buttons", {}, cancel, confirm)));

    const focusable = [...inputs.map(({ input }) => input), cancel, confirm];
    const layer: Layer = {
      element,
      focus() {
        const first = inputs[0]?.input;
        if (first instanceof HTMLInputElement) {
          first.focus({ preventScroll: true });
          first.select();
        } else confirm.focus({ preventScroll: true });
      },
      onKey(event) {
        const active = (element.getRootNode() as ShadowRoot).activeElement;
        if (event.key === "Escape") shell.close(layer);
        else if (event.key === "Enter" && active !== cancel) submit();
        else if (event.key === "Tab") {
          const index = focusable.findIndex((candidate) => candidate === active);
          focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length]!.focus();
        } else return;
        event.preventDefault();
      },
      onClose: () => resolve(result),
    };
    shell.open(layer);
  });
}

/** The component in full size, closed by any of the usual keys. */
export function openPreview(shell: Shell, title: string, markup: string, onInsert: () => void): void {
  const element = h("div.dialog-layer", { onclick: () => shell.close(layer) },
    h("div.preview", { role: "dialog", "aria-label": title, tabindex: "-1" }, svg(markup, "preview-canvas"), h("div.preview-title", {}, title)));
  const layer: Layer = {
    element,
    focus: () => (element.firstElementChild as HTMLElement).focus({ preventScroll: true }),
    onKey(event, shortcut) {
      const insert = event.key === "Enter";
      if (!insert && event.key !== "Escape" && event.key !== " " && !shortcut?.startsWith("Mod+")) return;
      event.preventDefault();
      shell.close(layer);
      if (insert) onInsert();
    },
  };
  shell.open(layer);
}
