# 8. Exercises

Ten small changes to try yourself, easiest first. Each one lists the files to touch and some hints, not the
answer. For every exercise the loop is the same:

1. Make the change. 2. `npm run typecheck` (the compiler often tells you what you forgot). 3. `npm test`.
4. Press F5 and try it by hand (`npm run watch` plus **Developer: Reload Window** is faster).
Use [07-testing-and-debugging.md](07-testing-and-debugging.md) when something does not work. Keep to the style of the
files you edit: a header comment, the "why" in comments, small functions, no `any`.

---

## 1. A new preset tag colour (very easy)

Add "Lime" to the colour picker.

- **Files:** [tagColors.ts](../src/core/tagColors.ts); a test in `test/core/` if you like.
- **Hints:** the presets are the array `COLOR_PRESETS`. Pick a hex colour that reads on light and dark themes. The doc
  comment says "Ten colours": keep it true. Run **Set Tag Colour** to see it.
- **You learn:** how a core constant flows to a VS Code picker (find where `COLOR_PRESETS` is used).

## 2. Show the note count in the Graphs tree tooltip (easy)

Hovering a graph should say `Open the graph "Auth flow": 5 notes, 3 arrows`.

- **Files:** [GraphsTree.ts](../src/extension/sidebar/GraphsTree.ts).
- **Hints:** `GraphTreeItem` already sets `this.tooltip` and `this.description` from the `Graph` it receives. A graph has
  `placements` and `edges` arrays. There is an existing `"1 note"` / `"3 notes"` pattern in the same file to copy
  (`TagsTree.ts` and `pickers.ts` have similar helpers: could you share one?).
- **You learn:** `TreeItem` properties, template strings.

## 3. A keyboard shortcut for Add Selection to Graph (easy)

Make Ctrl+Alt+G run **Mind Graph: Add Selection to Graph** when text is selected.

- **Files:** [package.json](../package.json) only.
- **Hints:** add a `contributes.keybindings` array: `{ "command": "mindGraph.addSelectionToGraph", "key":
  "ctrl+alt+g", "mac": "cmd+alt+g", "when": "editorHasSelection" }`. Look up "keybindings contribution point" in the VS Code
  docs. Open **Preferences: Open Keyboard Shortcuts** in the test window to see whether your key is already taken.
  The reload picks the manifest change up; no TypeScript needed.
- **You learn:** that a lot of VS Code is declarative, and that `when` clauses are shared by menus and keys
  ([01](01-how-vscode-extensions-work.md#menus)).

## 4. A "Duplicate note" command (medium)

Right-click a note in the **Notes** view, **Duplicate Note**: a copy with the same title (add " (copy)"), body, tags and
code origin appears at the top of the list.

- **Files:** [package.json](../package.json) (command, and an entry in `view/item/context` for `view == mindGraph.notes`);
  [noteViewCommands.ts](../src/extension/commands/noteViewCommands.ts) (a `register("mindGraph.duplicateNote", ...)` next to
  the others); maybe a test in [store.notes.test.ts](../test/core/store.notes.test.ts).
- **Hints:** the note comes from `resolveNote(store, item, ...)` like the other commands. A copy is `store.createNote({ title,
  body, tags, source })` (see `NewNoteInput` in [types.ts](../src/core/types.ts); `source` is optional, so add it only when the note has one,
  as `createAndPlace` does). Do the write inside `manager.runExclusive(...)` and finish with `manager.dataChanged()`.
  Should the copy go into the same graphs? (No: keep it simple.)
- **You learn:** the whole path from menu to store, and why every write goes through the queue.

## 5. "Copy note as Markdown" (medium)

A Notes-view menu item that puts the note's text, with its `# title` on top, on the clipboard.

- **Files:** [package.json](../package.json); [noteViewCommands.ts](../src/extension/commands/noteViewCommands.ts); optionally
  a small pure function in `src/core/` (and a test) that builds the text: `# ${title}\n\n${body}`.
- **Hints:** `vscode.env.clipboard.writeText(text)` returns a Promise. `await` it, then show
  `vscode.window.showInformationMessage("Copied.")`. [noteFile.ts](../src/core/noteFile.ts) shows how the full file text
  (with the YAML header) is made: decide which version you want, and whether tags should appear as `#tags` at the end.
- **You learn:** the clipboard API; separating a pure text-building function (testable) from the VS Code part.

## 6. A status bar item showing the current graph (medium)

At the bottom left of VS Code show `$(type-hierarchy) Auth flow` while a canvas is the active tab; click it to run
**Open Graph**. Hide it when no canvas is open.

- **Files:** [extension.ts](../src/extension/extension.ts); [GraphPanel.ts](../src/extension/panels/GraphPanel.ts).
- **Hints:** `vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left)` gives an object with `text`, `command`,
  `show()` and `hide()`; it is a Disposable, so push it to `context.subscriptions`. `GraphPanel.active` already knows the
  last focused canvas and is updated in `onDidChangeViewState`: you need a way to be *told* when it changes (an
  `EventEmitter`, like `onDidChangeData` in [storeManager.ts](../src/extension/storeManager.ts)). The graph name comes
  from `store.getGraph(panel.graphId)`. Remember renames: refresh on `manager.onDidChangeData` too.
- **You learn:** status bar API, events and emitters, and why UI that depends on state needs an update signal.

## 7. A test for a new rule (medium)

Add the rule "a graph name may be at most 80 characters" and test it.

- **Files:** [store.ts](../src/core/store.ts) (`checkGraphName`); [store.graphs.test.ts](../test/core/store.graphs.test.ts).
- **Hints:** write the **test first** (copy "rejects empty graph names"; name it as a sentence: *"rejects graph names longer
  than 80 characters"*) and watch it fail. Then make it pass by throwing a `MindGraphError` in `checkGraphName`: the message
  is shown to the user as is, so make it friendly. Check that renaming a graph hits the same rule (both methods call the
  helper). Mention the rule in [04](04-data-and-storage.md) section 5.
- **You learn:** test-first development, and that rules belong in `core/`, where they are tested without VS Code.

## 8. Show when a note was last edited (medium)

Hovering a card's title on the canvas should show `Edited 14 Nov 2026, 10:22`.

- **Files:** [NoteNode.tsx](../src/webview/graph/NoteNode.tsx) only (the `Note` the card receives already has `updated`).
- **Hints:** `title="..."` on an HTML element is the browser tooltip; the origin line below the title already uses it.
  `new Date(note.updated).toLocaleString()` formats an ISO date for the viewer's locale. Rebuild the preview
  (`node temp/webview-preview/build.mjs`) to check it without VS Code.
- **You learn:** props and JSX (see [06](06-react-from-zero.md)), reading what a component is given.

## 9. Let the user choose the auto-arrange direction (harder)

Right now Auto-arrange always lays cards out left to right. Add a second toolbar button (or a drop-down) for
top to bottom.

- **Files:** [autoLayout.ts](../src/webview/graph/autoLayout.ts) (the direction is currently the literal `"RIGHT"`);
  [Toolbar.tsx](../src/webview/graph/Toolbar.tsx); [GraphApp.tsx](../src/webview/graph/GraphApp.tsx) (`autoArrange`).
- **Hints:** `layoutLayered` in [elkLayout.ts](../src/webview/shared/elkLayout.ts) already takes a `LayoutDirection`
  (`"DOWN" | "RIGHT"`): give `arrangeCards` a third parameter and pass it through. In the toolbar add a prop like
  `onAutoArrange: (direction: LayoutDirection) => void`. The extension needs no change, because Auto-arrange is just a
  `moveNodes` message. Check in the preview that Ctrl+Z puts the cards back.
- **You learn:** how a feature that touches only the webview is wired, and how one function can serve two features.

## 10. A setting for the default card width (hardest)

Add `mindGraph.defaultCardWidth` (default 260) so new cards, and cards that were never resized, use it.

- **Files:** [package.json](../package.json) (`contributes.configuration`); [GraphPanel.ts](../src/extension/panels/GraphPanel.ts) and
  [messages.ts](../src/shared/messages.ts) (to send the number to the page); [graphToFlow.ts](../src/webview/graph/graphToFlow.ts) and
  [useGraphMessages.ts](../src/webview/graph/useGraphMessages.ts) (to use it); [placement.ts](../src/core/placement.ts) (it has
  its own `DEFAULT_CARD_WIDTH` for placing new cards).
- **Hints:** read the setting with `vscode.workspace.getConfiguration("mindGraph").get<number>("defaultCardWidth", 260)`
  as [storeManager.ts](../src/extension/storeManager.ts) does for the store path. The page is a separate process: the number must
  travel in a message, so add a field to `GraphStateMessage` (and the fake extension in `temp/webview-preview/fake-vscode.js`
  to match). `buildNodes` uses `DEFAULT_CARD_WIDTH` as a fallback: make it a parameter instead of a constant. Decide what
  happens when the setting changes while a canvas is open (`onDidChangeConfiguration` in `extension.ts`). Validate the value:
  a width of `-5` must not break the canvas. `core/placement.ts` has no VS Code code, so pass the width in rather than reading
  the setting there.
- **You learn:** the full loop settings, extension, message, page, and the discipline of keeping `core/` free of VS Code.

---

## When you finish

Pick something from your own daily use that annoys you and fix it. The two lists to look at first are
[DESIGN.md section 13](../DESIGN.md#13-not-in-v1) (what v1 deliberately left out) and the "Known limitations" in
[README.md](../README.md).

Back to the [course index](README.md).
