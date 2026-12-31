# Sigtastic, for developers and agents

WXT, TypeScript and plain DOM. No UI framework.

| Path | What it does |
| --- | --- |
| `entrypoints/content.ts` | Connects shortcuts, panel, library and page. Starts at `document_start` so our key handler comes first. |
| `entrypoints/bridge.ts`, `src/page/` | Runs inside Signavio's page. `signavio.ts` is the **only** file that touches Signavio's internals. |
| `src/content/autosave.ts` | When to auto-save. How is in `signavio.ts`. |
| `src/content/bridge.ts` | Loads the page script and sends it requests. |
| `src/bpmn/` | Pure functions: snippet format, built-in catalog, SVG renderer, pool-to-lanes. |
| `src/library/` | Sets and components, pure edits, storage. |
| `src/shared/` | Shortcuts, settings, backup files. |
| `src/ui/` | Shell (shadow root, all key handling), panel, menus, dialogs, styles. |
| `entrypoints/options/` | Settings page. |

## How Signavio is used

- The editor's plugin facade is on the Ext component that has `facade.executeCommands`. It exists as soon as the editor has loaded; no copy or click is needed first.
- Inserting: `facade.importJSON({ childShapes, stencilset })`. One undo step. A shape with `parent: { resourceId }` goes into that shape, with bounds relative to it. Works for all stencils, also those the sidebar hides.
- Task type: `shape.setProperty("oryx-tasktype", …)` inside `facade.executeCommands`, so it can be undone.
- Other types: the `morphShape` method of Signavio's shape menu. Its class is found in the webpack module cache by having both `morphShape` and `createMorphMenu`.
- Clipboard (`/p/clipboard`): needs the header `x-signavio-id` with the value of the `token` cookie. Its format is flat with absolute positions; `toClipboard` and `parseSnippet` convert.
- Saving: raise `{ type: "file.dosave", successClb }`. It is Signavio's own save without the dialog. It asks questions when the revision differs or saving publishes, so `save()` checks `/p/editordata` first (same header as the clipboard) and leaves those cases to the user. Unsaved changes: Signavio's `window.onbeforeunload()`. Signavio's own `AutoSave` plugin only stores drafts.
- First and last docker of a connection are relative to the shape they are attached to, the ones between are absolute.

## Traps

- **Don't use WXT's `injectScript`.** In Firefox it inlines the code, Signavio's security policy blocks that and the promise never settles. `src/content/bridge.ts` loads it by URL.
- Signavio's page contains Prototype.js, which patches built-ins such as `Element.remove`. Only code in `src/page/` is affected.
- Positions of a pool and of its content differ: content may stick out. Use `rectOf(pool.bounds)` for the pool itself and `snippetRect` for everything.
- A `filter`, `backdrop-filter` or `opacity` on a parent switches off the blur (`backdrop-filter`) of everything inside it.
- Screenshots from an automated Firefox never show `backdrop-filter`, a real window does.
- Storage of version 0.1 (`favorites`, old settings, old export files) is still read and never deleted.
- `.output/firefox-mv2` is in git. Rebuild it before a commit.

## Versions and releases

Semantic versions, counted from 2.0.0. Every release gets a new number, also in the stores:

- **Patch** (2.0.1): fixes and small visual changes.
- **Minor** (2.1.0): something new that people can use.
- **Major** (3.0.0): a rebuild, or saved sets and settings from before no longer work.

Steps: `npm version <patch|minor|major> --no-git-tag-version`, `npm run build`, commit, `scripts/package.sh`, push, GitHub release `v<version>` with the `.xpi` and the Chrome zip, then the `.xpi` and the source zip to addons.mozilla.org.

## Checks

```sh
npm run check
npm run build
node scripts/dev/check-extension.mjs [screenshot folder]                 # Chrome build, every feature, mock editor
FIREFOX=/path/to/firefox node scripts/dev/check-firefox.mjs [folder]     # Firefox build
```

The mock editor can't prove that Signavio still behaves the same. After changes in `src/page/`, also try a real diagram. `scripts/dev/bundle-live.mjs` packs the build into one file that runs in a normal tab.
