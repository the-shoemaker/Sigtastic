# Sigtastic

A browser extension for SAP Signavio's BPMN editor. Insert any BPMN element, save parts of your diagrams as presets and change element types, all from the keyboard.

[Get it for Firefox](https://addons.mozilla.org/en-US/firefox/addon/sigtastic/)

## Use it

Open a BPMN 2.0 diagram in the editor. There is nothing to set up.

| Keys (Mac) | |
| --- | --- |
| `⌥ ⇧ D` | Open the components. `↵` inserts the chosen one under your mouse. |
| `⌥ ⇧ S` | Save the selected elements to one of your sets. |
| `⌥ ⇧ E` | Change the type of the selection, for example Task to User Task. |

In the panel, `⌘ P` switches between sets and `⌘ K` shows everything you can do with a component: preview, rename, add to a set, reorder, remove. On Windows and Linux, use `Alt` for `⌥` and `Ctrl` for `⌘`. All shortcuts can be changed in the settings (click the toolbar icon).

- The **BPMN 2.0** set has every element and a few ready-made patterns.
- Your own sets hold whatever you save, from one task to a whole pool with its flow.
- Drop a pool on another pool to add it as lanes.
- Auto-save (off by default, in the settings) saves changed diagrams after 1 to 10 minutes. It never overwrites changes by others and never publishes.

## Develop

```sh
npm install
npm run dev          # Firefox with live reload (dev:chrome for Chrome)
npm run check        # types and unit tests
npm run build        # .output/firefox-mv2 and .output/chrome-mv3
npm run zip          # package for addons.mozilla.org
```

How it works inside: [AGENTS.md](AGENTS.md).
