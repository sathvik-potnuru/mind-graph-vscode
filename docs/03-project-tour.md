# 3. Project tour

Updated for Milestone 5 (the last one). First, every file in the project. Then four full traces: **one
click** (*Add Selection to Graph*, from right-click to the card appearing), **one click on a tag's filter
button** (*Filter Canvas by Tag*, from the sidebar to dimmed cards), **one drag** (the simplest canvas
action) and **one Ctrl+Z** (undo).

## Every file

### Root

| File | What it is |
|---|---|
| [DESIGN.md](../DESIGN.md) | The approved design: what we build and why |
| [package.json](../package.json) | Extension manifest: commands, menus, settings, scripts, dependencies ([explained field by field](01-how-vscode-extensions-work.md#packagejson-field-by-field)) |
| [tsconfig.json](../tsconfig.json) | TypeScript settings, commented |
| [README.md](../README.md) | What the extension does, how to install it for daily use, commands, settings, troubleshooting |
| [LICENSE](../LICENSE) | MIT license text |
| [esbuild.mjs](../esbuild.mjs) | Build script: bundles the extension (Node) and the two webviews, canvas and tag graph (browser); `--production` minifies |
| [vitest.config.ts](../vitest.config.ts) | Test runner settings |
| [.vscodeignore](../.vscodeignore) | What stays out of the packaged `.vsix` (`npm run package` makes `mind-graph-0.0.1.vsix`) |
| [.vscode/launch.json](../.vscode/launch.json) | What F5 does |
| [.vscode/tasks.json](../.vscode/tasks.json) | The `build` and `watch` tasks F5 uses |
| [media/icon.svg](../media/icon.svg) | The activity-bar icon and canvas tab icon |

### `src/core/` (no VS Code code; see [04](04-data-and-storage.md))

| File | What it is |
|---|---|
| [types.ts](../src/core/types.ts) | Note, Graph, Placement, Edge, Tag, SourceContext |
| [errors.ts](../src/core/errors.ts) | `MindGraphError`: errors with messages safe to show |
| [ids.ts](../src/core/ids.ts) | Makes new ids (ULIDs) |
| [titles.ts](../src/core/titles.ts) | Default-title rules |
| [tagGraph.ts](../src/core/tagGraph.ts) | Tag DAG rules (cycle check, rename, delete) |
| [noteFile.ts](../src/core/noteFile.ts) | Note to/from `.md` text |
| [safeWrite.ts](../src/core/safeWrite.ts) | Write temp file, then rename |
| [graphOps.ts](../src/core/graphOps.ts) | Placement and edge rules inside one graph |
| [noteQueries.ts](../src/core/noteQueries.ts) | Search, sorting, the first line of a body |
| [storeFiles.ts](../src/core/storeFiles.ts) | Reading/writing the store folder |
| [store.ts](../src/core/store.ts) | `MindStore`: every create/update/delete operation, including `restoreGraphLayout` (used by undo) |
| [history.ts](../src/core/history.ts) | Undo and redo stacks for a graph's layout and arrows: snapshots, 50 steps, gesture merging (pure, tested) |
| [codeSnippet.ts](../src/core/codeSnippet.ts) | Selected code to a note body: remove shared indentation, wrap in a fence (longer if the code has backticks) |
| [placement.ts](../src/core/placement.ts) | Where a new card goes: right of its neighbour (sliding down if taken) or right of everything |
| [tagFilter.ts](../src/core/tagFilter.ts) | Which notes match a tag, descendants included (sidebar counts, canvas filter, tag graph; also runs in the webview) |
| [tagTree.ts](../src/core/tagTree.ts) | The tag DAG as a sidebar tree: rows, unique path ids, counts |
| [tagColors.ts](../src/core/tagColors.ts) | The ten colour presets and the `#rgb` / `#rrggbb` check |
| [tagHelpers.ts](../src/core/tagHelpers.ts) | Which tags may become a parent (no loops); the wording of the delete-tag question |
| [sourceContext.ts](../src/core/sourceContext.ts) | Tidy git remote address, forward slashes, selection to line numbers, and the text of a card's origin line |

### `src/shared/`

| File | What it is |
|---|---|
| [messages.ts](../src/shared/messages.ts) | Every message between the pages and the extension, as TypeScript types: canvas messages (including `placeExistingNote`, `reverseEdge`, `promoteEdge`, `undo`, `redo`, `historyState`) and, separately, tag graph messages |

### `src/extension/` (runs in VS Code's extension host)

| File | What it is |
|---|---|
| [extension.ts](../src/extension/extension.ts) | Entry point: `activate` wires everything together |
| [storeManager.ts](../src/extension/storeManager.ts) | Finds the store folder (first-run prompt), owns the one `MindStore`, announces data changes, serialises writes, remembers when we last wrote (for the watcher), owns the undo history |
| [undoHistory.ts](../src/extension/undoHistory.ts) | Undo / redo on the extension side: records before and after snapshots of each layout change, restores through `restoreGraphLayout` |
| [fileWatcher.ts](../src/extension/fileWatcher.ts) | `fs.watch` on the store folder: reloads and refreshes when other programs change files (replaced `noteFileSync.ts`) |
| [runAction.ts](../src/extension/runAction.ts) | Runs an action and shows errors nicely |
| [gitContext.ts](../src/extension/gitContext.ts) | Builds a `SourceContext` (repo, remote, branch, commit, path, lines, language) from the editor selection, using VS Code's Git extension |
| [pickers.ts](../src/extension/pickers.ts) | The pick-from-a-list popups: graph, what to connect to, a note, and the search-as-you-type note list for Find Note |
| [pickNoteAction.ts](../src/extension/pickNoteAction.ts) | "What do you want to do with this note?" (open in editor, place in current graph, open a graph), shared by Show Notes in Tag and Find Note |
| [tagPicker.ts](../src/extension/tagPicker.ts) | The multi-select tag popup, with "Create tag" |
| [commands/noteCommands.ts](../src/extension/commands/noteCommands.ts) | Add Selection to Graph, New Note |
| [noteActions.ts](../src/extension/noteActions.ts) | Open a note's `.md` file; edit a note's tags; add a note to a graph; delete a note after asking (shared by the canvas menu, the sidebars and the tag graph) |
| [commands/noteViewCommands.ts](../src/extension/commands/noteViewCommands.ts) | Find Note, and the Notes view menu: Add Note to Graph, Show Graphs Containing Note, Delete Note |
| [commands/tagCommands.ts](../src/extension/commands/tagCommands.ts) | New / child / rename / colour / add or remove parent / delete tag |
| [commands/tagViewCommands.ts](../src/extension/commands/tagViewCommands.ts) | Show Notes in Tag, Filter Canvas by Tag, Clear filter, Edit Tags, Open Tag Graph, open a note row |
| [commands/showNotesInTag.ts](../src/extension/commands/showNotesInTag.ts) | Show Notes in Tag: pick a note (sub-tags included), then `pickNoteAction` |
| [commands/tagResolve.ts](../src/extension/commands/tagResolve.ts) | "Which tag?": the clicked tree row, or a QuickPick when run from the palette |
| [sidebar/GraphsTree.ts](../src/extension/sidebar/GraphsTree.ts) | The "Graphs" list in the sidebar |
| [sidebar/TagsTree.ts](../src/extension/sidebar/TagsTree.ts) | The "Tags" tree: child tags, then notes; repeated tags with unique path ids |
| [sidebar/NotesTree.ts](../src/extension/sidebar/NotesTree.ts) | The "Notes" list: every note newest first, with tags, a hover preview and the graphs it is in |
| [commands/graphCommands.ts](../src/extension/commands/graphCommands.ts) | New / open / rename / delete graph, change store folder, refresh |
| [panels/webviewHtml.ts](../src/extension/panels/webviewHtml.ts) | Builds the canvas page HTML and its security policy |
| [panels/GraphPanel.ts](../src/extension/panels/GraphPanel.ts) | One canvas tab: receives messages, sends state and undo availability, restores after restart |
| [panels/graphMessages.ts](../src/extension/panels/graphMessages.ts) | What each data message from the canvas does to the store (and which ones are recorded for undo) |
| [panels/interactiveMessages.ts](../src/extension/panels/interactiveMessages.ts) | The five messages that ask the user something: open in editor, add to another graph, edit tags, delete note, place existing note |
| [panels/panelChecks.ts](../src/extension/panels/panelChecks.ts) | Two tiny checks on data from outside (a message's shape, the saved graph id) |
| [panels/TagGraphPanel.ts](../src/extension/panels/TagGraphPanel.ts) | The one tag graph tab: sends tags and notes, applies add/remove parent |

### `src/webview/` (runs inside the webview pages: the canvas and the tag graph)

| File | What it is |
|---|---|
| [css.d.ts](../src/webview/css.d.ts) | Lets TypeScript accept `import "x.css"` |
| [shared/vscodeApi.ts](../src/webview/shared/vscodeApi.ts) | The one doorway to VS Code: typed `postMessage` (canvas), `postTagGraphMessage` (tag graph), `getState`, `setState` (merges) |
| [shared/elkLayout.ts](../src/webview/shared/elkLayout.ts) | ELK layered layout: boxes and arrows in, positions out (used by the tag graph and by Auto-arrange) |
| [shared/markdown.ts](../src/webview/shared/markdown.ts) | markdown-it + highlight.js (raw HTML switched off) |
| [shared/theme.css](../src/webview/shared/theme.css) | Colours from the VS Code theme |
| [graph/main.tsx](../src/webview/graph/main.tsx) | Starts React |
| [graph/GraphApp.tsx](../src/webview/graph/GraphApp.tsx) | The canvas: user actions, Place note, Auto-arrange, the tag-filter dimming, React Flow |
| [graph/autoLayout.ts](../src/webview/graph/autoLayout.ts) | Auto-arrange: new position for every card (ELK, direction RIGHT, measured sizes) |
| [graph/useUndoKeys.ts](../src/webview/graph/useUndoKeys.ts) | A custom hook: Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z (not while typing in a text box) |
| [graph/useGraphMessages.ts](../src/webview/graph/useGraphMessages.ts) | A custom hook: listens to the extension, holds nodes, edges, tags, the tag filter and the undo / redo availability |
| [graph/dimByTag.ts](../src/webview/graph/dimByTag.ts) | Marks the cards and arrows to fade for the tag filter |
| [graph/TagFilterControl.tsx](../src/webview/graph/TagFilterControl.tsx) | The toolbar's tag dropdown and the "Filtered by: x" pill |
| [graph/tags.css](../src/webview/graph/tags.css) | Chips, tag filter control, dimming |
| [graph/graphToFlow.ts](../src/webview/graph/graphToFlow.ts) | Graph data to React Flow nodes/edges, and their types |
| [graph/NoteNode.tsx](../src/webview/graph/NoteNode.tsx) | A note card with inline editor, resizer, and the origin line of code notes |
| [graph/TextEdge.tsx](../src/webview/graph/TextEdge.tsx) | An arrow with editable text |
| [graph/floatingEdge.ts](../src/webview/graph/floatingEdge.ts) | Geometry for arrows that touch card borders |
| [graph/Toolbar.tsx](../src/webview/graph/Toolbar.tsx) | "+ Note", "Place note", the tag filter, "Auto-arrange", Undo, Redo and "Fit view" |
| [graph/ContextMenu.tsx](../src/webview/graph/ContextMenu.tsx) | A right-click menu: draws rows, stays inside the window, closes on click-away / Escape / scroll |
| [graph/useContextMenu.tsx](../src/webview/graph/useContextMenu.tsx) | A custom hook: which menu is open and what its rows do (card menu, arrow menu, canvas menu) |
| [graph/Toast.tsx](../src/webview/graph/Toast.tsx) | Self-hiding error message |
| [graph/pointer.ts](../src/webview/graph/pointer.ts) | Screen position of a mouse/touch event |
| [tagGraph/main.tsx](../src/webview/tagGraph/main.tsx) | Starts React for the tag graph page |
| [tagGraph/TagGraphApp.tsx](../src/webview/tagGraph/TagGraphApp.tsx) | The tag graph: state, ELK layout, React Flow, drag-to-link, delete arrow |
| [tagGraph/tagGraphToFlow.ts](../src/webview/tagGraph/tagGraphToFlow.ts) | Tags to React Flow nodes and edges (parent to child) |
| [tagGraph/TagNode.tsx](../src/webview/tagGraph/TagNode.tsx) | A tag box: colour stripe, name, note count |
| [tagGraph/NotesSidePanel.tsx](../src/webview/tagGraph/NotesSidePanel.tsx) | The notes of the clicked tag, with "Include sub-tags" |
| [tagGraph/tagGraph.css](../src/webview/tagGraph/tagGraph.css) | Tag boxes, side panel |

### Elsewhere

| File | What it is |
|---|---|
| `test/core/*.test.ts` | Tests for `src/core/` (`npm test`), including the snippet, placement, source-context and tag tree/filter/colour helpers, `restoreGraphLayout` and the undo history |
| `temp/webview-preview/` | The canvas (`index.html`) and the tag graph (`tag-graph.html`) in a normal browser with fake extensions ([README](../temp/webview-preview/README.md)); the fake canvas implements undo, the arrow menu and Place note too |
| `dist/` | Build output (generated; never edit) |
| `*.vsix` | The installable package made by `npm run package` (ignored by git) |
| [docs/](README.md) | This course |

## Follow one click: Add Selection to Graph

You select a function in some file, right-click, and choose **Add Selection to Graph**. Every step, in
order. (Pressing Escape in any popup stops the whole thing at that point, and nothing has been created
yet, because no data is changed until step 9.)

1. **The menu entry.** [package.json](../package.json) declares the command `mindGraph.addSelectionToGraph`
   and puts it in `menus["editor/context"]` with `"when": "editorHasSelection"`, so VS Code only lists it
   while text is selected. Clicking it runs the command by its id. If the extension has not started yet,
   this also activates it.
2. **The command starts.** [`registerCommand`](../src/extension/commands/noteCommands.ts#L183) connected
   that id to our code earlier (in [`activate`](../src/extension/extension.ts#L50)). The callback runs
   [`addSelectionToGraph`](../src/extension/commands/noteCommands.ts#L135) inside
   [`runAction`](../src/extension/runAction.ts#L33), so any error becomes a friendly popup. No selection
   (or only blanks) shows "Select some code first." and stops.
3. **Copy the text.** [`selectedCode`](../src/extension/commands/noteCommands.ts#L66) reads the selected
   text from the editor. If only blanks stand before the selection on its first line, it starts at the
   beginning of the line, so the first line keeps its indentation.
4. **Where did it come from?** [`buildSourceContext`](../src/extension/gitContext.ts#L121) asks VS Code's
   built-in Git extension for the repository holding the file
   ([`findRepository`](../src/extension/gitContext.ts#L71)): repository folder name, first remote
   (cleaned by [`normalizeRemoteUrl`](../src/core/sourceContext.ts#L26) so no password or token is kept),
   branch, and the first 7 characters of the commit. Without a repository
   ([`describeWorkspace`](../src/extension/gitContext.ts#L107)) it falls back to the workspace folder, or
   just the file name for an untitled file or one outside every opened folder.
   [`selectionToLines`](../src/core/sourceContext.ts#L49) turns the selection into 1-based line numbers
   (a selection that ends at column 0 of a later line does not count that line). All of this is read
   **now**, before any popup, because the user could click into another editor while a popup is open.
5. **Open the store.** [`getStore()`](../src/extension/storeManager.ts#L122) opens the store folder (the
   very first time, it asks where to keep the notes).
6. **Question 1: which graph?** [`pickGraph`](../src/extension/pickers.ts#L88) shows "New graph…" first,
   then the graph used last (remembered in
   [`globalState`](../src/extension/pickers.ts#L90)), then the rest. Choosing "New graph…" only asks for a
   name; **the graph is not created yet**.
7. **Questions 2 and 3: tags, then what to connect to.**
   [`askTagsAndConnect`](../src/extension/commands/noteCommands.ts#L77) runs
   [`pickTags`](../src/extension/tagPicker.ts#L58) (a multi-select list; typing a new name offers
   "Create tag") and then [`pickConnectTarget`](../src/extension/pickers.ts#L152) ("Standalone", or one of
   the notes already on that graph). Both are skipped sensibly: a new or empty graph has nothing to
   connect to.
8. **Build the note text.** [`codeNoteBody`](../src/core/codeSnippet.ts#L112) removes the indentation all
   lines share, wraps the code in a fenced block tagged with the language (a longer fence if the code
   itself contains backticks), and leaves blank lines after it for the user's own thoughts.
9. **Create everything, in one go.**
   [`createAndPlace`](../src/extension/commands/noteCommands.ts#L101) runs inside
   [`runExclusive`](../src/extension/storeManager.ts#L143), so it cannot overlap a canvas save:
   - [`resolveGraphChoice`](../src/extension/pickers.ts#L124) creates the graph if it was new, and remembers
     it as the last used;
   - [`store.createNote`](../src/core/store.ts#L202) makes the note (unknown tags are created with it; the
     title becomes `retry.ts:40`) and [`saveNoteFile`](../src/core/storeFiles.ts) writes
     `notes/<id>.md` with [`writeFileSafely`](../src/core/safeWrite.ts#L73), the temp-file-then-rename
     trick;
   - [`choosePosition`](../src/core/placement.ts#L95) picks the spot: right of the note it connects to
     (sliding down 40px at a time while taken), or right of everything on the graph;
   - the whole group of changes is one **undo step**: a snapshot is taken before and
     `manager.history.record` stores it after (see "Follow one Ctrl+Z");
   - [`store.placeNote`](../src/core/store.ts#L290) writes the graph's `.json` file with that position;
   - if a target was chosen, [`store.connect`](../src/core/store.ts#L362) adds the arrow
     *existing note to new note* (same file again).
10. **Announce.** [`dataChanged()`](../src/extension/commands/noteCommands.ts#L124) fires
    `onDidChangeData`. The sidebar refreshes (note counts) and every open canvas queues a
    [`sync`](../src/extension/panels/GraphPanel.ts#L251).
11. **Show it.** [`showNewNote`](../src/extension/commands/noteCommands.ts#L129) calls
    [`GraphPanel.open`](../src/extension/panels/GraphPanel.ts#L126) (creates the tab, or brings the open one
    to the front) and then [`GraphPanel.focusNote`](../src/extension/panels/GraphPanel.ts#L171). If the
    page is not running yet, the request waits in `pendingFocus` until the page says `ready`
    (see [05](05-webviews-and-messages.md#telling-the-canvas-to-select-a-card-focusnote)).
12. **State to the canvas.** `sync` reads the graph and its notes and posts `graphState`; then the waiting
    `focusNote {noteId, startEditing: false}` follows.
13. **The card appears.** In the page, the
    [`graphState` branch](../src/webview/graph/useGraphMessages.ts#L107) builds nodes with
    [`buildNodes`](../src/webview/graph/graphToFlow.ts#L81). The
    [`focusNote` branch](../src/webview/graph/useGraphMessages.ts#L120) selects the card, and
    [an effect](../src/webview/graph/useGraphMessages.ts#L151) centres the view on it once it exists.
    [`NoteNode`](../src/webview/graph/NoteNode.tsx#L98) draws the rendered, highlighted code and, because the
    note has `source`, the origin line `repo · path:start–end · commit` with a language badge. Done.

*New Note* ([`newNote`](../src/extension/commands/noteCommands.ts#L163)) is the same path without steps
3, 4 and 8: it asks for graph, an optional first line of text, tags and connection, creates the note
the same way, and asks for `startEditing: true` so the card's editor opens ready for typing.

## Follow one click: Filter Canvas by Tag

A canvas "Retry loop / Where is the token refreshed? / ..." is open. In the **Tags** sidebar you hover the tag
`programming` and click the small **filter** icon.

1. **The button.** [package.json](../package.json) puts `mindGraph.filterCanvasByTag` in
   `menus["view/item/context"]` with `"group": "inline"` and `"when": "view == mindGraph.tags && viewItem ==
   tag"`: an icon button on every row whose `contextValue` is `tag` (set in
   [`TagTreeItem`](../src/extension/sidebar/TagsTree.ts#L45)). The icon `$(filter)` comes from the
   command's declaration.
2. **The command starts.** VS Code runs the command and passes the clicked row as the argument. The callback
   in [tagViewCommands.ts](../src/extension/commands/tagViewCommands.ts#L51) is wrapped in
   `runAction`.
3. **Which tag?** [`resolveTag`](../src/extension/commands/tagResolve.ts#L70) sees
   `item instanceof TagTreeItem`, looks the tag up in the store again, and returns it. (Run from the Command
   Palette there is no row, and it shows a QuickPick of tags instead.)
4. **Which canvas?** [`GraphPanel.filterByTag`](../src/extension/panels/GraphPanel.ts#L188) asks
   [`GraphPanel.current()`](../src/extension/panels/GraphPanel.ts#L179) for the canvas the
   user focused last (`GraphPanel.active`, kept up to date by `onDidChangeViewState`), or the only one open.
   None open: the command shows "Open a graph first, then filter it by a tag." and stops.
5. **The message.** The panel posts `{ type: "filterByTag", tagName: "programming" }`, immediately if its page
   is running, otherwise it keeps it in `pendingFilter` and sends it after the next `ready`.
6. **The page receives it.** The `message` listener in
   [`useGraphMessages`](../src/webview/graph/useGraphMessages.ts#L77) calls `changeTagFilter`, which
   stores the tag name in state **and** in the page's saved state (`setState({ tagFilter })`) so the filter
   survives the tab being hidden and shown.
7. **Which notes match?** `GraphApp` recomputes
   [`dimByTag`](../src/webview/graph/GraphApp.tsx#L127). It builds the set of tag keys
   `{programming + every descendant}` with
   [`tagKeysUnder`](../src/core/tagFilter.ts#L40) and keeps each card whose note has any
   of them; the rest get `className: "mg-dimmed"`, and so do arrows unless **both** ends match.
8. **Drawing.** React Flow puts that class on the card and arrow wrappers, and
   [tags.css](../src/webview/graph/tags.css#L44) fades them to 20% (still clickable).
   [`TagFilterControl`](../src/webview/graph/TagFilterControl.tsx#L39) shows the pill
   "Filtered by: programming ✕"; clicking the ✕ calls `changeTagFilter(null)` with the same effect in reverse.
   **Clear Canvas Tag Filter** from the palette sends `filterByTag {tagName: null}`.

## Follow one drag

You drag a card to a new place and let go. Every step, in order:

1. **Browser event.** React Flow listens for mouse events on the card. While you move, it emits
   `onNodesChange` with `position` changes; [`onNodesChange`](../src/webview/graph/GraphApp.tsx#L137)
   applies them to the `nodes` state and React redraws the card under your mouse. Nothing is sent yet.
2. **Release.** React Flow calls [`onNodeDragStop`](../src/webview/graph/GraphApp.tsx#L147) with the
   cards that were dragged. It builds `{ type: "moveNodes", moves: [{ noteId, x, y }] }` and calls
   `postMessage`.
3. **Across the wall.** [`postMessage`](../src/webview/shared/vscodeApi.ts#L56) forwards it to VS Code,
   which delivers it to the extension host.
4. **Extension receives.** [GraphPanel's `onDidReceiveMessage`](../src/extension/panels/GraphPanel.ts#L109)
   fires and calls [`dispatch`](../src/extension/panels/GraphPanel.ts#L217), wrapped in
   [`runAction`](../src/extension/runAction.ts#L33) for error handling. A plain data message like this one is
   queued with [`runExclusive`](../src/extension/storeManager.ts#L143) so it waits for any earlier message.
5. **Dispatch.** (A message that changes layout, like this one, is run inside `history.track(...)`, which
   takes a snapshot of the graph before and after so Ctrl+Z can undo it.) [`onMessage`](../src/extension/panels/GraphPanel.ts#L228) passes it to
   [`handleGraphMessage`](../src/extension/panels/graphMessages.ts#L41); its
   `switch` finds the `"moveNodes"` case and calls `store.moveNotes(graphId, moves)`.
6. **Core rules.** [`MindStore.moveNotes`](../src/core/store.ts#L299) checks every note is placed in
   that graph (else changes nothing), updates the in-memory placements, then saves **only that graph's
   file**.
7. **To disk.** [`saveGraphFile`](../src/core/storeFiles.ts) serialises the graph to JSON and
   [`writeFileSafely`](../src/core/safeWrite.ts#L73) writes `graphs/<id>.json.tmp-…` and renames it over
   the real file, so a crash cannot leave half a file.
8. **Announce.** Back in GraphPanel, [`dataChanged()`](../src/extension/panels/GraphPanel.ts#L246) fires
   `onDidChangeData`. The Graphs tree refreshes (note counts) and every open `GraphPanel` queues a
   [`sync`](../src/extension/panels/GraphPanel.ts#L251).
9. **Fresh state.** `sync` reads the graph and its notes from the store and posts
   `graphState` to the page.
10. **Canvas updates.** The page's [`message` listener](../src/webview/graph/useGraphMessages.ts#L104) calls
    `buildNodes`, merges with what is on screen, and React redraws. The card is where you put it (and,
    if you reopen the canvas tomorrow, it will be there too, because step 7 put it on disk).

## Follow one Ctrl+Z

You dragged a card, then press **Ctrl+Z** with the canvas focused (not inside a text box).

1. **Keyboard.** [`useUndoKeys`](../src/webview/graph/useUndoKeys.ts) has a `keydown` listener on `window`.
   It sees Ctrl+Z, checks that the focus is not in an input or textarea, calls `preventDefault()` and posts
   `{ type: "undo" }`. (The toolbar's Undo button posts the same message.)
2. **Extension.** `GraphPanel` queues it with `runExclusive` like any data message, and
   [`handleGraphMessage`](../src/extension/panels/graphMessages.ts) sees `"undo"` and calls
   `history.undo(store, graphId)`.
3. **Stacks.** [`UndoHistory.undo`](../src/extension/undoHistory.ts) takes a snapshot of the graph *as it is
   now*, and [`LayoutHistory.undo`](../src/core/history.ts) pops the newest snapshot off the undo stack (how the
   graph looked before your drag) while pushing the current one onto the redo stack. No snapshot: nothing happens.
4. **Restore.** `store.restoreGraphLayout(graphId, placements, edges)` replaces the graph's placements and
   edges (dropping anything whose note has been deleted since) and saves the graph file the safe way.
5. **Announce.** `dataChanged()` makes every canvas `sync`: a fresh `graphState` **and** a `historyState
   {canUndo, canRedo}` that greys the Undo/Redo buttons correctly.
6. **Canvas.** `buildNodes` puts the card at its old position. Ctrl+Y sends `redo`, which does the mirror image.

Note text, tags and note files are not in a snapshot, so they are never undone (see
[04](04-data-and-storage.md#10-undo-and-redo-of-layout-and-edges)).

Next: [04-data-and-storage.md](04-data-and-storage.md) for what the files look like, and
[05-webviews-and-messages.md](05-webviews-and-messages.md) for steps 3 to 9 in more depth.
