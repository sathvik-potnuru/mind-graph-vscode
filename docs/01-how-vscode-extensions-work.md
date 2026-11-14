# 1. How VS Code extensions work

This doc explains the machinery around our code: what an extension is, how VS Code finds and starts
it, and how every feature of Mind Graph (sidebar, commands, settings, canvas tab) is plugged in.
At the end, `package.json` is explained field by field, because JSON cannot contain comments.

## The big picture

VS Code is itself a web application (Electron). It runs several processes:

```
┌──────────────── VS Code window ────────────────────────────────┐
│  UI process (what you see: editor, sidebar, tabs)              │
│                                                                │
│  Extension host (a separate Node.js process)                   │
│     runs ALL extensions: ours is dist/extension.js             │
│                                                                │
│  Webviews (one sandboxed web page per canvas tab)              │
│     run src/webview/**, bundled into dist/webview/graph.js     │
└────────────────────────────────────────────────────────────────┘
```

- An **extension** is a folder with a `package.json` (the *manifest*) and a JavaScript file
  (`main`). Ours is built from `src/extension/` into `dist/extension.js`
  by [esbuild.mjs](../esbuild.mjs).
- The extension runs in the **extension host**. It is plain Node.js: it can read files and call
  the `vscode` API, but it **cannot draw UI** other than through that API.
- A **webview** is how an extension shows its own page (our canvas). It is isolated from the
  extension: they talk only through messages (see [05-webviews-and-messages.md](05-webviews-and-messages.md)).
- The `vscode` module is not a normal package. VS Code provides it at run time, so the build marks
  it `external` ([esbuild.mjs](../esbuild.mjs)) and `@types/vscode` only supplies its types.

## Two kinds of declaration

An extension plugs things into VS Code in two steps:

1. **Declare** it in `package.json` under `contributes` ("there is a command called X, a view called
   Y, a setting called Z"). VS Code reads this *without running our code*.
2. **Implement** it in code ("when command X runs, do this"), with APIs such as
   `vscode.commands.registerCommand`.

This is why the command names appear twice: in [package.json](../package.json) and in
[graphCommands.ts](../src/extension/commands/graphCommands.ts#L69).

## Activation: when does our code start?

VS Code does not run every extension at startup (that would make it slow). An extension is
**activated** (its `activate` function is called) when an **activation event** happens.

- Since VS Code 1.74 most events are implied by `contributes`: opening our sidebar view, or running
  one of our commands, activates us. You do not list them.
- We list one by hand: `onWebviewPanel:mindGraph.graph`. When VS Code restarts with a canvas tab
  open, it needs our code to rebuild that tab, and no command was run, so this event wakes us up.

`activate(context)` is in [extension.ts](../src/extension/extension.ts#L50). It creates the
log channel, the store manager, the sidebar tree, registers the commands and the *serializer*, and
puts everything in `context.subscriptions`.

### Disposables

Most `vscode.*` registration functions return a **Disposable**: an object with `dispose()` that
undoes the registration. We push each into `context.subscriptions`
([extension.ts](../src/extension/extension.ts#L102)); when the extension stops VS Code disposes them
all, so nothing is left behind. A forgotten disposable is a classic leak: for example a listener that
keeps running after its panel was closed. That is why
[GraphPanel.ts](../src/extension/panels/GraphPanel.ts) keeps its own list and disposes it in
`cleanUp`.

## Commands

A **command** is a named action (`mindGraph.newGraph`). It can be run from the Command Palette
(Ctrl+Shift+P), a button, a menu, a click on a tree item, or a keybinding. Declare it under
`contributes.commands` (title, category, icon) and implement it with
[`registerCommand`](../src/extension/commands/graphCommands.ts#L69).

A command can receive **arguments**. When you right-click a graph in the sidebar, VS Code calls
`mindGraph.renameGraph` with the tree item you clicked. From the palette there is no item, so
[`resolveGraph`](../src/extension/commands/graphCommands.ts#L46) shows a QuickPick of graphs
instead. That is why we did not need to hide these commands from the palette.

User input uses small built-in dialogs: `showInputBox` (one line of text, with validation),
`showQuickPick` (a searchable list), `showWarningMessage` with `{ modal: true }` (a confirmation),
`showOpenDialog` (the OS folder chooser).

### `showQuickPick` versus `createQuickPick`

Both draw the same searchable list in the middle of the window, but they suit different jobs.

- **`showQuickPick(items, options)`** is the simple one: hand over the whole list, `await`, get the
  chosen item (or `undefined` for Escape). Enough for "pick a graph"
  ([pickers.ts](../src/extension/pickers.ts#L109)) and "what to connect to"
  ([pickers.ts](../src/extension/pickers.ts#L159)). Items are objects with `label`, `description` (grey
  text beside it) and `detail` (a second line); `$(add)` in a label draws an icon. We also add our own
  field to each item (`graph`, `note`) so we know what was chosen. Options like `matchOnDetail` make
  the search look at the second line too.
- **`createQuickPick()`** returns a *remote control* object. You change `items` while the user types
  (`onDidChangeValue`), read what is checked (`onDidChangeSelection`), and react to Enter
  (`onDidAccept`) and closing (`onDidHide`). The tag picker needs this: its extra row *Create tag
  "text"* depends on what was typed, and rows have checkboxes (`canSelectMany`)
  ([tagPicker.ts](../src/extension/tagPicker.ts#L62)). Because the popup outlives the function call,
  the function wraps it in a `new Promise` and calls `resolve(answer)` when the user is done. You must
  `dispose()` the object when it closes.

Escape in any of these gives `undefined`, and the commands treat that as "cancel everything".

### Remembering things between sessions: `globalState`

`context.globalState` (a `Memento`) is a small key/value box that VS Code keeps for the extension
across restarts and shares between windows. `get(key)` reads, `update(key, value)` saves. We use it to
remember which graph was used last, so the graph picker can list it first
([pickers.ts](../src/extension/pickers.ts#L90) reads it, [L126](../src/extension/pickers.ts#L126) saves
it). `extension.ts` hands it over in [`state`](../src/extension/extension.ts#L76). It is for small
conveniences; real data lives in the store folder.

### Working with the editor

Commands that act on code use `vscode.window.activeTextEditor` (the focused editor tab, or
`undefined`), `editor.selection` (a range with `start` and `end`; `isEmpty` is true when nothing is
selected) and `editor.document.getText(range)`
([noteCommands.ts](../src/extension/commands/noteCommands.ts#L66)). To learn about the file's repository
we ask another extension, VS Code's built-in **Git** extension: `vscode.extensions.getExtension("vscode.git")`,
then `activate()` if it has not started, then its `exports.getAPI(1)`
([gitContext.ts](../src/extension/gitContext.ts#L73)). Its API has official types, but they are not on
npm, so we declare a small `interface` of only the few fields we read. TypeScript accepts any object
with those fields.

## Menus

`contributes.menus` says *where* commands appear. Ours:

- `view/title`: buttons in the header of the Graphs view (`+` and refresh). `"group":
  "navigation@1"` puts them as icon buttons, in that order. Icons like `$(add)` are *codicons*
  (VS Code's built-in icon font).
- `view/item/context`: the right-click menu of tree items. `"when": "viewItem == graph"` shows
  Rename/Delete only on items whose `contextValue` is `graph` (set in
  [GraphsTree.ts](../src/extension/sidebar/GraphsTree.ts#L41)). The "no graphs yet" placeholder item
  has a different `contextValue`, so it gets no menu.
- **Inline buttons** (Milestone 4): an entry in `view/item/context` with `"group": "inline"` is not
  put in the right-click menu but drawn as an **icon button on the row itself**, visible on hover.
  The Tags tree uses it for the `$(filter)` "Filter Canvas by Tag" button on every tag row (the `icon`
  comes from the command's declaration in `contributes.commands`). Other groups such as `1_view@1` or
  `9_delete@1` are ordinary sections of the right-click menu; groups sort by their text, so a number
  prefix controls the order and puts Delete last.
- `commandPalette`: lets us HIDE a command from the Command Palette with `"when": "false"`.
  `mindGraph.openNoteFile` (what clicking a note row runs) needs a tree row as its argument and would
  do nothing from the palette, so it is hidden. Every other tag command stays in the palette and asks
  with a QuickPick when it is run without a row
  ([resolveTag](../src/extension/commands/tagResolve.ts#L70)).
- `editor/context`: the right-click menu of **text editors**. We add *Add Selection to Graph* with
  `"when": "editorHasSelection"` and `"group": "mindGraph@1"`. A `group` decides which block of the menu
  the entry lands in (entries in the same group sit together, separated from other groups by a line;
  `@1` orders within the group).

`when` clauses are small conditions over VS Code's *context keys* (`view`, `viewItem`,
`editorHasSelection`, ...). `editorHasSelection` is true only while some text is selected, so the entry
is not even shown when there is nothing to add. The same command is also in the Command Palette (we
declared no `commandPalette` rule hiding it); there, running it without a selection shows "Select some
code first." ([noteCommands.ts](../src/extension/commands/noteCommands.ts#L135)).

## Settings

`contributes.configuration` adds a section to the Settings UI. We have one: `mindGraph.storePath`.
Reading and writing it is in [storeManager.ts](../src/extension/storeManager.ts#L205) and
[#L253](../src/extension/storeManager.ts#L253): `workspace.getConfiguration("mindGraph").get(...)`
and `.update(..., ConfigurationTarget.Global)`. *Global* means the user's `settings.json`, shared by
every window, which matches "one store folder for everything".

[extension.ts](../src/extension/extension.ts) also listens with `onDidChangeConfiguration`, so
editing the setting by hand switches stores without restarting.

## Listening to the rest of VS Code, and to the disk

Besides our own events, we can subscribe to VS Code's. Mind Graph used to do this in `noteFileSync.ts`:
`workspace.onDidSaveTextDocument` runs after **any** file is saved in the window, and when the saved file
was one of our `notes/<id>.md` files the store reloaded. Milestone 5 deleted that file, because a
**file watcher** now covers it and much more: [fileWatcher.ts](../src/extension/fileWatcher.ts) notices
changes made by *other programs* too (Notepad, `git pull`, OneDrive, a second VS Code window). A save
inside VS Code is just one more way a file changes on disk, so keeping both would reload twice.

The watcher uses Node's `fs.watch(folder, { recursive: true })` and **not**
`vscode.workspace.createFileSystemWatcher`. The VS Code API only reports files inside the open workspace,
and our store folder (`~/MindGraph` by default) is usually *outside* it. It ignores the temp files of
safe saving and anything within about a second of our own writes (`StoreManager.markWrite`), waits 300 ms
for a burst of events to end (debouncing), then does `store.reload()` and announces the change.
[04](04-data-and-storage.md#9-when-files-change-outside-the-extension-the-watcher) has the details.

## Tree views (the sidebar)

An **activity bar container** (`viewsContainers.activitybar`, with `media/icon.svg`) holds one or
more **views** (`views.mindGraph`): **Graphs** (`mindGraph.graphs`), below it **Tags**
(`mindGraph.tags`, Milestone 4) and below that **Notes** (`mindGraph.notes`, Milestone 5). VS Code draws
each one from data we supply through a `TreeDataProvider` ([GraphsTree.ts](../src/extension/sidebar/GraphsTree.ts#L49) is the simple one,
[TagsTree.ts](../src/extension/sidebar/TagsTree.ts#L84) the one with children):

- `getChildren(parent)`: the items under `parent` (nothing given = the top level)
  ([L72](../src/extension/sidebar/GraphsTree.ts#L72)).
- `getTreeItem(element)`: how an item looks
  ([L67](../src/extension/sidebar/GraphsTree.ts#L67)).
- `onDidChangeTreeData`: an event we fire to say "redraw". We fire it whenever
  `manager.onDidChangeData` fires, so renames and new notes show up immediately.

A `TreeItem` can carry a `command`, which runs when it is clicked. That is how clicking a graph opens
its canvas ([GraphsTree.ts](../src/extension/sidebar/GraphsTree.ts#L44)).

### Tree views in depth: the Tags tree

The Graphs list is flat: `getChildren` ignores its argument. The Tags tree shows the tag DAG, so it
answers both questions:

```
getChildren(undefined)          -> the top-level tags                  (no parent given)
getChildren(<tag row>)          -> its child tags, then its notes      (a parent given)
getChildren(<note row>)         -> nothing
```

**Lazy.** VS Code only asks for the children of a row when you expand it. A row's
`collapsibleState` decides whether it shows an arrow: `Collapsed` (has children) or `None` (leaf).
We set `Collapsed` only when the tag has child tags or directly tagged notes
([TagTreeItem](../src/extension/sidebar/TagsTree.ts#L45)). Which rows are
under which is worked out by pure, tested functions in
[core/tagTree.ts](../src/core/tagTree.ts#L117); the provider only wraps
each answer in a `TreeItem` subclass that remembers the tag name or note id.

**Why every row needs a unique `id`.** VS Code remembers which rows are expanded (and which is
selected) **by `id`**. When no `id` is given it falls back to the label. In a DAG one tag can appear in
two places (`async` under both `python` and `concurrency`), so the label alone would make the two rows
twins and expanding one would expand the other. Our ids are built from the whole **path**:
`tag:programming/python/async` and `tag:programming/concurrency/async`; a note listed under a tag is
`note:programming/python/<noteId>`
([tagPathId](../src/core/tagTree.ts#L66)). A `/` or `%` inside a tag name is
escaped so two different paths can never produce the same id.

**`contextValue`.** A plain string on the row (`tag`, `note`, `message`). Menu entries in
`package.json` use it in `when` clauses (`viewItem == tag`), so Rename only appears on tag rows and
the "No tags yet" hint row has no menu at all.

**Row arguments.** When a menu entry or the row's `command` runs a command, VS Code passes the row as
the first argument. Our command code checks `item instanceof TagTreeItem` and otherwise falls back to
a QuickPick
([resolveTag](../src/extension/commands/tagResolve.ts#L70)). That is why
every tag command works both from the right-click menu and from the Command Palette.

**Refreshing.** `onDidChangeTreeData` is an `EventEmitter`'s event. The Tags tree subscribes to
`manager.onDidChangeData` in its constructor and fires its own emitter, so renaming a tag, retagging a
note on a canvas, or editing a file all redraw the tree. Firing with no argument means "redraw
everything"; expanded rows stay expanded because their ids are stable.

**What a tree icon cannot do.** A `ThemeIcon` can only be tinted with a colour *name* from the active
theme (`ThemeColor`), not with an arbitrary `#4f9dde`. So tag colours are not shown in the tree (a
comment in `TagsTree.ts` says so); they show on canvas chips and in the tag graph.

### The Notes view (Milestone 5)

[NotesTree.ts](../src/extension/sidebar/NotesTree.ts) is the simplest tree after Graphs: one flat list,
every note, newest first. A row shows the title, the tags as grey description text, a hover tooltip
(the first lines of the note plus `In graphs: ...`) and the `note` icon (`code` for notes captured from
code). Clicking a row runs `mindGraph.openNoteFile`. It **reuses** the row class from the Tags tree
(`NotesViewItem extends NoteTreeItem`), so the commands that already understand a clicked note row
(Edit Tags, Add to Graph...) work from here unchanged. Its title bar has **Find Note** and **Refresh**
buttons (`menus["view/title"]` with `"when": "view == mindGraph.notes"`), and its right-click menu
(`view/item/context`, same `when` plus `viewItem == note`) has Edit Tags..., Add to Graph...,
Show Graphs Containing and Delete Note.... The `view == ...` part of every `when` matters: the Tags view
also has rows with `viewItem == note`, and without it both views would share one menu.

## Events and EventEmitter

Many VS Code APIs are *events*: `onDidChangeConfiguration`, `onDidDispose`... You subscribe with
`event(listener)`, which returns a Disposable. `vscode.EventEmitter` lets *us* offer an event. In
[storeManager.ts](../src/extension/storeManager.ts#L71) the manager owns an emitter and exposes
`onDidChangeData`; every code path that changes data calls `dataChanged()`. The sidebar and every open
canvas subscribe, so they all refresh. One shared "something changed" signal keeps everything in sync
without the parts knowing about each other.

## Webviews

A **webview panel** is an editor tab that shows our own HTML page
([GraphPanel.ts](../src/extension/panels/GraphPanel.ts#L136)). See
[05-webviews-and-messages.md](05-webviews-and-messages.md) for the security rules and messages.

### A second webview: the tag graph (Milestone 4)

[TagGraphPanel.ts](../src/extension/panels/TagGraphPanel.ts#L42) is a second
webview panel with the same recipe as `GraphPanel` (`createWebviewPanel`, an HTML string from
`buildWebviewHtml`, `postMessage` / `onDidReceiveMessage`) but simpler: there is **one** tag graph, not
one per graph, so a single `static current` replaces the `Map`; `open` reveals the existing tab if there
is one. It has its own `viewType` (`mindGraph.tagGraph`), its own serializer (registered in
[extension.ts](../src/extension/extension.ts#L87)) and its own activation event
`onWebviewPanel:mindGraph.tagGraph` in `package.json`, so a restored tag graph tab wakes the extension
just like a canvas tab does. The page keeps no state worth saving, so its serializer just attaches a new
panel object to the blank tab VS Code hands over.

### Restoring tabs after a restart (the serializer)

When VS Code restarts, it re-creates tabs of extensions that registered a
`WebviewPanelSerializer` ([extension.ts](../src/extension/extension.ts#L80)). VS Code gives the
serializer a blank panel plus the **state** the page saved earlier with `setState({ graphId })`
([useGraphMessages.ts](../src/webview/graph/useGraphMessages.ts#L109)). We look up that graph and attach a new
`GraphPanel` ([GraphPanel.ts](../src/extension/panels/GraphPanel.ts#L149)); if the graph no longer
exists the tab is closed.

With `retainContextWhenHidden: false` ([L140](../src/extension/panels/GraphPanel.ts#L140)), VS Code
also throws the page away when its tab is hidden behind another one and rebuilds it when shown. That is
cheaper than keeping every canvas alive, and it works because the page sends `ready` whenever it
starts and gets a fresh `graphState`.

## Running and debugging

`F5` uses [.vscode/launch.json](../.vscode/launch.json): it first runs the `build` task from
[tasks.json](../.vscode/tasks.json) (`npm run build`), then opens a second VS Code window, the
**Extension Development Host**, with our extension loaded
(`--extensionDevelopmentPath`). Your normal window is your editor; the new one is the test bench.
After changing code, rebuild and use **Developer: Reload Window** in the test window.

## `package.json`, field by field

JSON has no comments, so here is every field in [package.json](../package.json).

| Field | Meaning |
|---|---|
| `name` | Short id (lower case, no spaces). With `publisher` it forms the full extension id, e.g. `local.mind-graph`. |
| `displayName` | The pretty name in the Extensions list. |
| `version` | Semantic version `major.minor.patch`. Bump it for every release. |
| `private` | npm safety flag: "never publish this to npm". It does not affect the VS Code Marketplace. |
| `publisher` | Who publishes it. Required to package or publish; `local` is a placeholder. |
| `description` | One line shown under the name. |
| `license` | The license id (`MIT`). |
| `engines.vscode` | The oldest VS Code that may load the extension: `^1.95.0` = 1.95 or newer. The `@types/vscode` version (`~1.95.0`) must match, so TypeScript only lets us use APIs that exist in 1.95. |
| `categories` | Where it is listed in the Marketplace. |
| `main` | The file VS Code loads: `./dist/extension.js`, the esbuild output. |
| `activationEvents` | Extra events that wake the extension: restoring a canvas tab (`onWebviewPanel:mindGraph.graph`) or the tag graph tab (`onWebviewPanel:mindGraph.tagGraph`). |
| `contributes.configuration` | Settings: `mindGraph.storePath` (string, default `""`). |
| `contributes.viewsContainers.activitybar` | Adds an icon to the activity bar (the left strip). `id` links it to `views`. |
| `contributes.views.mindGraph` | The views inside that container, top to bottom: `mindGraph.graphs` (Graphs), `mindGraph.tags` (Tags) and `mindGraph.notes` (Notes). The id is what `registerTreeDataProvider` uses. |
| `contributes.commands` | Declares commands: `command` (id), `title`, `category` (shown as "Mind Graph: New Graph" in the palette), `icon`. Milestone 3 adds `mindGraph.addSelectionToGraph` and `mindGraph.newNote`; Milestone 4 adds the tag commands (`newTag`, `newChildTag`, `renameTag`, `setTagColor`, `addTagParent`, `removeTagParent`, `deleteTag`, `showNotesInTag`, `filterCanvasByTag` with a `$(filter)` icon, `clearCanvasTagFilter`, `editTags`, `openTagGraph`, `openNoteFile`); Milestone 5 adds `findNote` (with a `$(search)` icon), `addNoteToGraph`, `showGraphsContainingNote` and `deleteNote`. |
| `contributes.menus` | Where commands show up (see above): `view/title` (buttons; the Tags view gets New Tag, Open Tag Graph and Refresh, the Notes view Find Note and Refresh), `view/item/context` (right-click menus and, with `"group": "inline"`, row buttons; `viewItem == tag` / `viewItem == note` pick the row kind), `editor/context` (only when `editorHasSelection`), and `commandPalette` (hides `openNoteFile`). |
| `scripts` | Shortcuts run with `npm run <name>`: `build` (type-check then bundle), `watch` (rebuild on save), `typecheck`, `test`, `test:watch`, and two for packaging: `vscode:prepublish` (see below) and `package`. |
| `dependencies` | Libraries needed at run time. esbuild bundles them, so users do not need them installed. |
| `devDependencies` | Tools only for development: TypeScript, esbuild, vitest, `@vscode/vsce` (the packaging tool) and `@types/*` packages (type definitions, which contain no code). |

## Packaging and installing a `.vsix` (Milestone 5)

F5 is for developing. To use Mind Graph in your everyday VS Code window you **package** it into one
installable file, a `.vsix` (it is a zip file with a special name):

```
npm install        # once
npm run package    # writes mind-graph-0.0.1.vsix in the project folder
code --install-extension mind-graph-0.0.1.vsix
```

(Or: Extensions view, the `...` menu, **Install from VSIX...**.) What the two new scripts in
[package.json](../package.json) do:

- `"package": "vsce package --no-dependencies --allow-missing-repository --no-rewrite-relative-links"`.
  `vsce` is the official packaging tool (the devDependency `@vscode/vsce`). `--no-dependencies` tells it
  **not** to copy `node_modules` into the package: esbuild has already bundled every library into
  `dist/`, so the extension needs nothing at run time. (Without the flag the package would be huge.)
  The other two flags silence checks that only matter for the Marketplace: there is no `repository`
  field, and the README's relative links (to `docs/`) cannot be turned into web links.
- `"vscode:prepublish": "npm run build -- --production"`. This name is special: **`vsce package` runs it
  first, by itself.** It type-checks and runs esbuild with `--production`, which minifies the code
  (smaller and faster to load, but unreadable), so the `.vsix` never contains a stale or debug build.
  (The leftover `dist/` is then minified; a normal `npm run build` or F5 makes it readable again.)

[.vscodeignore](../.vscodeignore) lists what stays **out** of the package, like `.gitignore` does for git.
Run `npx vsce ls --no-dependencies` to print exactly which files go in: `dist/`, `media/`, `package.json`,
`README.md` and `LICENSE`, about 1.3 MB. The `publisher` is `local`, a placeholder: that is fine for
installing from a file.

### Publishing to the Marketplace (briefly, for later)

We are not publishing in v1, but it is a short path:

1. Create a publisher at <https://marketplace.visualstudio.com/manage> (needs a Microsoft account and an
   Azure DevOps personal access token), and put its name in `publisher`.
2. Add a 128px PNG `icon` and a `repository` field to `package.json`, and drop the two `--allow-...` /
   `--no-rewrite-...` flags from the `package` script.
3. `npx vsce publish` uploads it. Users then get it from the Extensions view and updates are automatic.

Next: [03-project-tour.md](03-project-tour.md) lists every file, and
[05-webviews-and-messages.md](05-webviews-and-messages.md) covers the canvas side.
