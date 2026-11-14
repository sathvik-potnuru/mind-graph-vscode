# Mind Graph

Build **graphs of notes** inside VS Code and arrange them by hand on a 2D canvas.

- A **note** is markdown text: a thought, a question, or a code snippet copied from the editor.
- Notes are joined by **arrows** (directed, with optional text).
- Notes carry **tags**, and tags form their own graph: a tag can have several parents and children.
- Everything is **global**: one folder of plain files, shared by every VS Code window and project.
  One note can appear in many graphs.

This repository is also a **course**: the code is written for someone learning TypeScript, React and
VS Code extension development, and [docs/](docs/README.md) walks through it step by step.

## Features

- **Canvas** (one editor tab per graph): pan, zoom, drag, resize, box-select with Shift+drag.
  Double-click empty space to make a note; double-click a card to edit it inline (raw markdown, click
  away to save). Drag from a card's dot onto another card to connect, or onto empty space for a new
  connected note. Double-click an arrow to edit its text. Delete removes the selection from the graph.
- **Add Selection to Graph**: right-click selected code in any editor. Pick a graph, tags and what to
  connect to; the note keeps the code, highlighted, plus where it came from (repo, file, lines, commit).
  The note never follows or updates from the source file.
- **Tags**: a tag tree in the sidebar (a tag with two parents appears under both), tag colours, a tag
  graph tab, "Show Notes in Tag" (includes sub-tags), and a canvas filter that dims cards that do not match.
- **Notes view**: every note, newest first, with tags, a hover preview and the graphs it is in. Click to
  open the `.md` file. Right-click: Edit Tags, Add to Graph, Show Graphs Containing, Delete Note.
- **Find Note**: search all notes by title, tag or text, then open it, place it in the current graph, or
  open a graph that contains it.
- **Place Existing Note** (toolbar): search the notes that are not in this graph yet and put one in the
  middle of the view.
- **Arrow menu** (right-click an arrow): Edit text, Reverse direction, **Promote to note** (keep the arrow
  and add the note beside it, or split A to B into A to note to B), Delete arrow.
- **Auto-arrange** (toolbar): tidy columns by arrow direction, only when you click it.
- **Undo / redo** (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z, or the toolbar) for card positions, sizes and arrows.
- **Outside changes are picked up**: edit a note in Notepad, `git pull` the store, or use two VS Code
  windows, and the open canvases refresh by themselves.
- Uses the colours of your VS Code theme, light and dark.

## Install for daily use

You need [Node.js](https://nodejs.org) 22 or newer and VS Code 1.95 or newer.

```
npm install
npm run package
code --install-extension mind-graph-0.0.1.vsix
```

`npm run package` type-checks, builds a small minified bundle and writes `mind-graph-0.0.1.vsix` in the
project folder. You can also install it from VS Code: **Extensions view, the "..." menu, Install from
VSIX...**, then pick the file. Reload the window afterwards. To update, run `npm run package` again and
install the new file over the old one (raise `version` in `package.json` if you want to tell them apart).

The extension needs nothing from `node_modules` at run time: esbuild bundles every library into
`dist/`, which is why the package is built with `--no-dependencies`.

## Run it in development (F5)

1. `npm install` (once).
2. Open this folder in VS Code and press **F5** (Run > Start Debugging, "Run Mind Graph Extension").
   It builds first, then opens a second VS Code window with the extension loaded.
3. In that window click the Mind Graph icon in the activity bar. The first time it asks where to keep
   your notes. Create a graph with the **+** button and double-click the canvas.

While developing, `npm run watch` rebuilds on every save; use **Developer: Reload Window** in the test
window to load the new code. `npm test` runs the unit tests, `npm run typecheck` checks the types.
Breakpoints, webview debugging and common errors: [docs/07-testing-and-debugging.md](docs/07-testing-and-debugging.md).
To click through every feature, use [docs/manual-tests.md](docs/manual-tests.md).

## Commands

All are in the Command Palette (Ctrl+Shift+P, type "Mind Graph").

| Command | What it does |
|---|---|
| New Graph / Open Graph / Rename Graph / Delete Graph | Manage graphs. Deleting a graph never deletes notes. |
| Add Selection to Graph | (Also in the editor right-click menu.) Selected code becomes a note in a graph. |
| New Note | A note without code: pick a graph, optional first line, tags, connection. |
| Find Note | Search all notes, then open / place / show graphs. |
| Add Note to Graph... | Place a note in another graph (Notes view right-click). |
| Show Graphs Containing Note | List the graphs a note is in and open one (Notes view right-click). |
| Delete Note... | Delete a note from every graph, after asking (Notes view right-click). |
| Edit Tags | Tick tags for a note, or type a new one. |
| New Tag / New Child Tag / Rename Tag / Set Tag Colour / Delete Tag | Manage tags (Tags view). |
| Add Parent to Tag / Remove Parent from Tag | Build the tag graph; cycles are refused. |
| Show Notes in Tag | Notes with a tag or any sub-tag; then open / place / show graphs. |
| Filter Canvas by Tag / Clear Canvas Tag Filter | Dim cards that do not match. |
| Open Tag Graph | The tag graph as a picture you can edit. |
| Change Store Folder | Point the extension at a different notes folder. |
| Refresh | Re-read every file from disk. |

On the canvas toolbar: **+ Note**, **Place note**, tag filter, **Auto-arrange**, **Undo**, **Redo**, **Fit view**.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `mindGraph.storePath` | empty | Folder for notes, graphs and tags. Empty means `~/MindGraph`. The first-run question saves your answer here. `~` means your home folder. |

## Where your data lives

Everything is plain files in the **store folder** (default `~/MindGraph`). You can put it under git,
OneDrive or Dropbox, and edit the files with any editor.

```
~/MindGraph/
  notes/<id>.md         one file per note: YAML header (title, tags, dates, code origin) + markdown
  graphs/<id>.json      one file per graph: card positions, sizes, arrows, last view
  tags.json             every tag with its colour and parent tags
  .mindgraph.json       { "formatVersion": 1 }
```

Notes keep tags by **name**, so the files stay readable (and open in Obsidian). Every save goes to a
temporary file that is then renamed into place, so a crash never leaves a half-written file. Details:
[docs/04-data-and-storage.md](docs/04-data-and-storage.md).

If you edit the files outside VS Code while it is open, the extension reloads them after a moment (a file
watcher). An outside change within a second of one of the extension's own saves can be missed; the
**Refresh** button re-reads everything.

## Undo and redo: what it covers

Undo and redo cover **layout and arrows**: card positions and sizes, auto-arrange, adding or removing
cards from a graph, and creating, editing, reversing, promoting or deleting arrows. Up to 50 steps per
graph are remembered, in memory only (closing VS Code forgets them). They do **not** cover:

- note text, titles and tags (while typing in a card, the normal text undo works);
- creating or deleting note files. If you create a note and then undo, the card leaves the graph but the
  note stays in the **Notes** list (place it again from there). Deleting a note for good, or a graph,
  cannot be undone.

## Known limitations

- Undo covers layout and arrows only (see above), keeps 50 steps per graph and forgets them when VS Code closes.
- Auto-arrange puts cards without arrows in one column; a graph of many unconnected notes becomes tall.
- Outside changes made within a second of one of the extension's own saves are not noticed until the next change
  (use Refresh). Some network drives do not report changes at all. Two windows editing at the same moment: the last
  save wins.
- The Notes list shows every note (no paging); a store of many thousands of notes will make it slow.
- Place Existing Note is a toolbar button on the canvas, not a Command Palette command (it needs to know which canvas
  and where its middle is).
- Not in v1: links back to the source code, a 3D view, edges between edges, export to other formats, publishing to the
  Marketplace (`docs/01` explains how).

## The learning course

Start at [docs/README.md](docs/README.md): reading order, one doc per topic (VS Code extensions,
TypeScript, project tour, data and storage, webviews and messages, React, React Flow, testing and
debugging), and [exercises](docs/08-exercises.md) to try yourself. `DESIGN.md` is the approved design.

## Troubleshooting

Open **View > Output** and choose **Mind Graph** in the drop-down. The extension writes its log there:
errors it caught, and what the file watcher is doing.

| Problem | Try |
|---|---|
| "command not found" for a Mind Graph command | The extension is not installed or not activated. Reload the window; with F5 check the second window, not the first. |
| The canvas is blank | Run **Developer: Open Webview Developer Tools** and read the Console. After code changes rebuild (`npm run build`) and reload. |
| Notes are not where you expect | Check the setting `mindGraph.storePath` (or run **Change Store Folder**). Different folders mean different notes. |
| A change made outside VS Code does not show | Click the Refresh button in the Graphs view. Some network drives never report changes. |
| A card says "Missing note" | Its file was deleted outside the extension. Use **Remove from graph** on the card. |
| "Something went wrong" popup | The details are in the Mind Graph output panel. |
