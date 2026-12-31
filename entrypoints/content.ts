import { stencilSnippet, taskType, typeKey, typeOptions } from "../src/bpmn/catalog";
import { renderIcon, renderPreview } from "../src/bpmn/render";
import { parseSnippet, toClipboard, type Snippet } from "../src/bpmn/snippet";
import { startAutoSave } from "../src/content/autosave";
import { call, startBridge } from "../src/content/bridge";
import { addComponent, createSet, suggestName, type Component, type Library } from "../src/library/library";
import { loadLibrary, onLibraryChange, updateLibrary } from "../src/library/store";
import type { Selection } from "../src/page/protocol";
import { defaultSettings, loadSettings, onSettingsChange, type Settings } from "../src/shared/settings";
import { shortcutFor, shortcutLabels, type ActionId } from "../src/shared/shortcuts";
import { openDialog } from "../src/ui/dialog";
import { svg } from "../src/ui/dom";
import { openMenu } from "../src/ui/menu";
import { Panel, type PanelPosition } from "../src/ui/panel";
import { Shell } from "../src/ui/shell";

/** Reopened within this time, the panel continues where it was. */
const REMEMBER_MS = 30_000;

const GLOBAL_ACTIONS = ["toggle-panel", "save-selection", "change-type"] as const satisfies ActionId[];

export default defineContentScript({
  matches: ["*://*.signavio.com/*"],
  // First in line, so our key handling runs before Signavio's.
  runAt: "document_start",
  main() {
    let settings: Settings = defaultSettings();
    let library: Library | null = null;
    let panel: Panel | null = null;
    let last: { position: PanelPosition; setId: string; closedAt: number } | null = null;

    const commands: Record<(typeof GLOBAL_ACTIONS)[number], () => Promise<void>> = {
      "toggle-panel": togglePanel, "save-selection": saveSelection, "change-type": changeType,
    };
    const shell = new Shell((_event, shortcut) => {
      const id = GLOBAL_ACTIONS.find((action) => shortcutFor(action, settings.shortcuts) === shortcut);
      if (!id) return false;
      attempt(commands[id]());
      return true;
    });

    startBridge();
    onSettingsChange((next) => {
      settings = next;
      shell.apply(settings);
      if (library) panel?.update(library, settings.shortcuts);
    });
    onLibraryChange((next) => {
      library = next;
      panel?.update(next, settings.shortcuts);
    });
    const ready = loadSettings().then((loaded) => {
      settings = loaded;
      shell.apply(settings);
    });
    startAutoSave({
      minutes: () => settings.autoSave,
      busy: () => shell.isOpen,
      unsaved: () => call("unsaved", null),
      save: () => call("save", null),
      notify: (message, kind) => shell.toast(message, kind),
    });

    function attempt(work: Promise<unknown>): void {
      work.catch((error: unknown) => shell.toast(error instanceof Error ? error.message : String(error), "error"));
    }

    async function togglePanel(): Promise<void> {
      if (shell.isOpen) {
        const wasPanel = panel !== null;
        shell.closeAll();
        if (wasPanel) return;
      }
      await ready;
      library ??= await loadLibrary();
      const opened = new Panel(shell, library, settings.shortcuts, {
        insert: (component) => attempt(insert(component)),
        copy: (component) => attempt(copy(component)),
        saveSelection: () => attempt(saveSelection()),
        openSettings: () => attempt(browser.runtime.sendMessage({ type: "open-settings" })),
      });
      panel = opened;
      Object.assign(opened, { onClose: () => {
        panel = null;
        last = { position: opened.position, setId: library?.activeSetId ?? "", closedAt: Date.now() };
      } });
      shell.open(opened);
      if (last && last.setId === library.activeSetId && Date.now() - last.closedAt < REMEMBER_MS) opened.restore(last.position);
    }

    async function insert(component: Component): Promise<void> {
      const { intoPool } = await call("insert", { shapes: component.snippet.shapes });
      if (intoPool) shell.toast("Added to the pool");
    }

    async function copy(component: Component): Promise<void> {
      await call("writeClipboard", { value: toClipboard(component.snippet) });
      shell.toast(`Copied. Paste with ${shortcutLabels("Mod+V").join("")}`);
    }

    /** What is selected right now. Without a selection: whatever was last copied in Signavio. */
    async function captureSnippet(): Promise<Snippet | null> {
      const { shapes } = await call("selection", null);
      return parseSnippet({ shapes }) ?? parseSnippet(await call("readClipboard", null));
    }

    async function saveSelection(): Promise<void> {
      shell.closeAll();
      await ready;
      const snippet = await captureSnippet();
      if (!snippet) throw new Error("Select something in the diagram first.");
      const { sets, activeSetId } = library ??= await loadLibrary();
      const NEW_SET = "new";
      const values = await openDialog(shell, {
        title: "Save component", confirm: "Save", preview: renderPreview(snippet, 374, 150, 1.5),
        fields: [
          { key: "name", label: "Name", value: suggestName(snippet) },
          { key: "note", label: "Description", value: "", optional: true, placeholder: "Optional" },
          {
            key: "set", label: "Set", value: sets.some((set) => set.id === activeSetId) ? activeSetId : sets[0]?.id ?? NEW_SET,
            options: [...sets.map((set) => ({ value: set.id, label: set.name })), { value: NEW_SET, label: "New set “My components”" }],
          },
        ],
      });
      if (!values) return;
      const component = { name: values.name!, note: values.note!, snippet };
      library = await updateLibrary((latest) => (values.set === NEW_SET
        ? { ...createSet(latest, "My components", [{ id: "", ...component }]), activeSetId: latest.activeSetId }
        : addComponent(latest, values.set!, component)));
      shell.toast(`Saved to ${library.sets.find((set) => set.id === values.set)?.name ?? "My components"}`);
    }

    async function changeType(): Promise<void> {
      const toggledOff = shell.isOpen && !panel;
      shell.closeAll();
      if (toggledOff) return;
      await ready;
      const { items, anchor } = await call("selection", null) as Selection;
      if (items.length === 0) throw new Error("Select an element first.");

      // With several elements selected, offer what all of them can become.
      const [first, ...others] = items.map((item) => typeOptions(item.stencil));
      const options = first!.filter((option) => others.every((list) => list.some(({ key }) => key === option.key)));
      if (options.length === 0) {
        throw new Error(items.length > 1 ? "These elements have no type in common." : "This element has no other types.");
      }
      const keys = new Set(items.map((item) => typeKey(item.stencil, item.tasktype)));
      openMenu(shell, {
        heading: items.length > 1 ? `Change ${items.length} elements` : "Change type",
        placeholder: "Search types…", numbered: true,
        toggle: shortcutFor("change-type", settings.shortcuts),
        place: anchor ?? { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3 },
        items: options.map((option) => ({
          title: option.title,
          icon: svg(renderIcon(stencilSnippet(option.stencil, option.tasktype ? { tasktype: option.tasktype } : {}).shapes[0]!), "icon type-icon"),
          keywords: option.tasktype ? taskType({ tasktype: option.tasktype }).value : option.stencil,
          current: keys.size === 1 && keys.has(option.key),
          run: () => attempt(call("setType", { ids: items.map(({ id }) => id), stencil: option.stencil, tasktype: option.tasktype })),
        })),
      });
    }
  },
});
