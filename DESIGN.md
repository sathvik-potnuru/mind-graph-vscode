# Mind Graph — final design (v1)

> **Status:** approved 2026-11-14. Building milestone by milestone (section 11).

---

## Contents

1. [What we're building](#1-what-were-building)
2. [Two goals: a tool and a lesson](#2-two-goals-a-tool-and-a-lesson)
3. [Decisions](#3-decisions)
4. [Concepts and data model](#4-concepts-and-data-model)
5. [Where data is saved](#5-where-data-is-saved)
6. [Rules that keep data consistent](#6-rules-that-keep-data-consistent)
7. [User interface](#7-user-interface)
8. [How the code is organised](#8-how-the-code-is-organised)
9. [Code and documentation standards](#9-code-and-documentation-standards)
10. [Every file in the project](#10-every-file-in-the-project)
11. [Build plan (milestones)](#11-build-plan-milestones)
12. [How the build will run](#12-how-the-build-will-run)
13. [Not in v1](#13-not-in-v1)
14. [Choices made for you](#14-choices-made-for-you)
15. [Working rules](#15-working-rules)

---

## 1. What we're building

A VS Code extension for building **graphs of notes** that you arrange by hand on a 2D canvas.

- A **note** is markdown text: a thought, a question, or a code snippet copied from the editor.
- Notes are joined by **directed edges** (arrows). An edge can have its own text, or none.
- Notes carry **tags**. Tags form their own graph: a tag can have several parents and several children.
- Everything is **global**. Graphs don't belong to a project, so notes from any project can go in any graph.

A typical moment of use: you select a function in some file, right-click → **Add Selection to Graph**,
pick the graph "Auth flow", tag it `security` and `typescript`, connect it to an existing note
"Where is the token refreshed?", and drag it into place on the canvas.

## 2. Two goals: a tool and a lesson

1. **A helper tool** for your daily work.
2. **A learning project.** You don't know TypeScript, React or VS Code extension development yet.
   The repository is written so that reading it teaches all three:
   - The code is simple and beginner-friendly, and avoids clever tricks.
   - Every file has detailed comments that explain TypeScript syntax, React ideas, VS Code APIs and
     the reasons behind the code.
   - A `docs/` folder is a guided course through the codebase (section 9).

When the two goals conflict, **clarity wins over cleverness**. Slightly longer code that's easy to
follow is preferred.

## 3. Decisions

| Topic | Decision |
|---|---|
| Link to source code | **None.** Adding a selection copies the text. The note never follows or updates from the file. |
| Code origin | Saved as **display-only context**: repo, remote, branch, commit, file path, lines, language. Never used to navigate or sync. |
| Kinds of note | One kind. A "code note" is a note whose body holds a fenced code block and that has origin context. Standalone notes are the normal case. |
| Note storage | One `.md` file per note (YAML frontmatter + markdown body). |
| Graph and tag storage | JSON files. |
| Scope | **Global**: one store folder shared by every VS Code window and project. |
| One note in many graphs | **Yes.** Notes live in a shared pool, and a graph is a view that places some of them. "Remove from graph" and "Delete note" are different actions. |
| Edges | Directed, optional text, belong to one graph. Edges can't connect to edges. **"Promote edge to note"** turns an edge into a real note. |
| Tags | Global DAG: many parents, many children, cycles rejected. Filtering by a tag includes its descendants. |
| View | 2D only, fully interactive: move, create, connect, edit and delete from the canvas. |
| Editing a note | Short edits inline on the canvas. **"Open in editor"** opens the `.md` in a normal VS Code tab. |
| Code style | Beginner-friendly, heavily commented, with a docs course (section 9). |

## 4. Concepts and data model

### The five things the extension knows about

| Thing | What it is | Saved in |
|---|---|---|
| **Note** | Title, markdown body, tags, optional code origin | `notes/<id>.md` |
| **Graph** | A named canvas | `graphs/<id>.json` |
| **Placement** | "This note sits at (x, y) in this graph" | inside the graph file |
| **Edge** | An arrow from one placed note to another, with optional text | inside the graph file |
| **Tag** | A name, a colour and a list of parent tags | `tags.json` |

### The same thing written as TypeScript types

Here `?` means "optional", and `string[]` means "a list of strings". The code explains this in
detail the first time it appears.

```ts
type Id = string;              // a ULID, e.g. "01JCX7KQ3V8T…": unique, and sorts by creation time

interface Note {
  id: Id;
  title: string;
  body: string;                // markdown; code notes contain a ```fenced``` block
  tags: string[];              // tag NAMES, e.g. ["typescript", "security"]
  created: string;             // ISO date-time, e.g. "2026-11-14T10:22:00Z"
  updated: string;
  source?: SourceContext;      // only on notes captured from the editor
}

interface SourceContext {      // a snapshot taken when the note was captured; display only
  repo?: string;               // "payments-service"
  remote?: string;             // "github.com/acme/payments-service"
  branch?: string;             // "main"
  commit?: string;             // "3f9c2ab"
  path: string;                // "src/net/retry.ts" (relative to the repo or workspace)
  lines: [number, number];     // [40, 52], 1-based, inclusive
  language: string;            // VS Code language id, e.g. "typescript"
}

interface Graph {
  id: Id;
  name: string;
  placements: Placement[];
  edges: Edge[];
  viewport?: { x: number; y: number; zoom: number };   // where you were looking last time
}

interface Placement { noteId: Id; x: number; y: number; width?: number; height?: number }

interface Edge {
  id: Id;
  from: Id;                    // note id; that note must be placed in this graph
  to: Id;
  text?: string;               // optional label (plain text or short markdown)
}

interface Tag {
  name: string;                // unique, compared case-insensitively; this is the tag's identity
  parents: string[];           // names of parent tags; must not create a cycle
  color?: string;              // e.g. "#4f9dde"
}
```

### Default titles

You never have to type a title.

- **Code note:** `<file name>:<first line>`, e.g. `retry.ts:40`.
- **Other notes:** the first non-empty line of the body with markdown symbols removed, cut to 60 characters.
- **Empty note:** `Untitled`.

You can edit a title at any time.

## 5. Where data is saved

The store folder is a setting, `mindGraph.storePath`, with the default `~/MindGraph`. On first use
the extension asks: **Use ~/MindGraph** or **Choose folder…**. You can put this folder under git or
OneDrive yourself.

```
~/MindGraph/
  notes/
    01JCX7KQ3V8TQ3.md
    01JCX9M2ZB44A1.md
  graphs/
    01JCX8F0D1C2B9.json
  tags.json
  .mindgraph.json           ← { "formatVersion": 1 }, for future upgrades
```

### A note file

````md
---
id: 01JCX7KQ3V8TQ3
title: retry.ts:40
tags: [typescript, networking/retries]
created: 2026-11-14T10:22:00Z
updated: 2026-11-14T10:22:00Z
source:
  repo: payments-service
  remote: github.com/acme/payments-service
  branch: main
  commit: 3f9c2ab
  path: src/net/retry.ts
  lines: [40, 52]
  language: typescript
---
```typescript
for (let attempt = 0; attempt < maxAttempts; attempt++) { … }
```

Why exponential backoff and not a fixed delay?
````

- **Tags are saved by name**, so the file stays readable in any editor and in Obsidian. Renaming a
  tag rewrites the notes that use it, which is fine at personal scale.
- **Filenames are ids**, so changing a title never renames a file.

### A graph file

```json
{
  "id": "01JCX8F0D1C2B9",
  "name": "Auth flow",
  "placements": [
    { "noteId": "01JCX7KQ3V8TQ3", "x": 120, "y": 80 },
    { "noteId": "01JCX9M2ZB44A1", "x": 480, "y": 80 }
  ],
  "edges": [
    { "id": "01JCXA…", "from": "01JCX7KQ3V8TQ3", "to": "01JCX9M2ZB44A1", "text": "called after login fails" }
  ],
  "viewport": { "x": 0, "y": 0, "zoom": 1 }
}
```

### The tags file

```json
{
  "tags": [
    { "name": "programming", "parents": [] },
    { "name": "concurrency", "parents": ["programming"] },
    { "name": "python",      "parents": ["programming"] },
    { "name": "async",       "parents": ["python", "concurrency"], "color": "#4f9dde" }
  ]
}
```

## 6. Rules that keep data consistent

| Situation | What happens |
|---|---|
| **Delete note** | Asks first: *"Delete 'retry.ts:40'? It is in 3 graphs."* Then removes the file, its placements and its edges everywhere. |
| **Remove from graph** | Removes the placement and that graph's edges touching the note. The note itself stays. |
| **New edge** | Both notes must be in the graph. No edge from a note to itself. No duplicate edge in the same direction. |
| **Add parent to tag** | Rejected with a message if it would create a cycle (e.g. making `programming` a child of `async`). |
| **Rename tag** | Updates `tags.json`, every note using it, and every tag listing it as a parent. Rejected if the new name already exists. |
| **Delete tag** | Removed from all notes. Its children are attached to its parents instead, so nothing is orphaned. |
| **Unknown tag in a note file** (typed by hand) | Created automatically with no parents. |
| **Note file missing** (deleted outside the extension) | Its card shows greyed out as "missing note" with a remove button. |
| **Files edited outside the extension** | A file watcher reloads them and refreshes open canvases. |
| **Saving** | Each write goes to a temporary file that is then renamed into place, so a crash never leaves a half-written file. |
| **Two VS Code windows on one graph** | Both reload on file changes. If both edit at the same moment, the last save wins. |

## 7. User interface

### Commands (Ctrl+Shift+P → type "Mind Graph")

| Command | Also available in | What it does |
|---|---|---|
| **Add Selection to Graph** | Editor right-click menu | 1) pick a graph or create one, 2) pick tags (multi-select, type to create a new tag), 3) pick "Standalone" or a note to connect to, 4) the graph opens with the new note placed and selected. |
| **New Note** | Canvas toolbar | Same steps without code. |
| **Place Existing Note** | Canvas toolbar | Search all notes and place one in the current graph. |
| **Find Note** | Sidebar | Search all notes by title, body or tag, and show the graphs each note is in. |
| **Show Notes in Tag** | Tags sidebar right-click | Lists every note with that tag **or any of its sub-tags**. Picking one offers: open in editor, place in the current graph, or open a graph that contains it. |
| **New Graph / Open Graph / Rename Graph / Delete Graph** | Sidebar | Manage graphs. Deleting a graph never deletes notes. |
| **Open Tag Graph** | Sidebar | Shows the tag DAG as a graph. |
| **Change Store Folder** | — | Points the extension at a different store folder. |

### Sidebar (its own icon in the activity bar)

- **Graphs**: list of graphs. Click to open, right-click to rename or delete.
- **Tags**: tree of the tag DAG. A tag with two parents appears under both. Each tag shows a note
  count, e.g. `async (7)`, counting its sub-tags too.
  - **Expanding a tag** shows its child tags first, then the notes tagged with it directly. Clicking
    a note opens it in the editor.
  - **Right-click** for: Show Notes in Tag (includes sub-tags), new child tag, add or remove parent,
    rename, change colour, delete.
  - **Filter icon** on a tag filters the open canvas by it.
- **Notes**: all notes, newest first. Right-click for open in editor, add to graph, or delete.

### The canvas (one editor tab per graph)

| Action | How |
|---|---|
| Pan and zoom | Drag empty space; mouse wheel |
| Move notes | Drag; box-select with Shift+drag to move several at once |
| Resize a card | Drag its corner |
| New note | Double-click empty space; type the text; click away to save |
| Connect two notes | Drag from a card's edge handle onto another card |
| New connected note | Drag from a handle onto empty space |
| Edit a note | Double-click the card for an inline editor (raw markdown); click away to save |
| Edit edge text | Double-click the edge |
| Note menu (right-click) | Edit, Open in editor, Edit tags, Add to another graph, Remove from graph, Delete note |
| Edge menu (right-click) | Edit text, Reverse direction, Promote to note, Delete |
| Remove selection from graph | Delete key |
| Undo / redo | Ctrl+Z / Ctrl+Y (layout and edges; see section 14) |
| Toolbar | + Note, Place existing note, Tag filter, Auto-arrange, Fit view |

**What a card shows:** title, tag chips, rendered markdown with highlighted code, and for code notes
a small origin line such as `payments-service · src/net/retry.ts:40–52 · 3f9c2ab`. Long notes
scroll inside the card.

**Promote to note:** you choose between two results:
- **Beside:** keep A→B and add the new note next to the edge.
- **Split:** replace A→B with A→N→B.

**Tag filter:** notes that don't match are **dimmed, not hidden**, so the layout stays readable.
Choosing a parent tag also matches notes tagged with any of its descendants.

**Auto-arrange** only runs when you click it. It never moves your cards on its own.

The canvas uses the active VS Code theme's colours, both light and dark.

## 8. How the code is organised

### Four parts

```
┌──────────────────────── VS Code ─────────────────────────────────────┐
│                                                                      │
│  Extension host (Node.js)              Webview (a small web page)    │
│  ┌──────────────────────────┐ messages ┌──────────────────────────┐  │
│  │ src/extension/           │◀────────▶│ src/webview/             │  │
│  │ commands, sidebar,       │          │ React + React Flow       │  │
│  │ pickers, panels, git     │          │ canvas, cards, edges     │  │
│  └────────────┬─────────────┘          └──────────────────────────┘  │
│               │ calls                    ▲ message shapes defined in │
│  ┌────────────▼─────────────┐            │ src/shared/messages.ts    │
│  │ src/core/                │            │                           │
│  │ data model, tag DAG,     │────────────┘                           │
│  │ store (reads/writes)     │                                        │
│  └────────────┬─────────────┘                                        │
└───────────────┼──────────────────────────────────────────────────────┘
                ▼
         ~/MindGraph/ (files on disk)
```

- **`core/`** is plain TypeScript with no VS Code code in it. It holds all the rules from section 6
  and is covered by automated tests. It could later power a standalone app.
- **`extension/`** is the VS Code side: commands, menus, sidebar, pickers, opening panels and
  reading git info. **It is the only part that writes files**, through `core/`.
- **`webview/`** is the canvas, a small React web page shown inside a VS Code tab. It can't touch
  files. It sends messages like *"user created a note at (200, 300)"* and receives the updated graph back.
- **`shared/`** holds the list of messages both sides agree on.

### Messages between canvas and extension

| Canvas → extension | Extension → canvas |
|---|---|
| `ready` | `graphState` (graph + its notes + all tags) |
| `createNote` {x, y, body} | `focusNote` {noteId} |
| `createConnectedNote` {fromId, x, y} | `filterByTag` {tagName} |
| `updateNote` {noteId, title?, body?} | `error` {message} |
| `moveNodes` [{noteId, x, y}] | |
| `resizeNode` {noteId, width, height} | |
| `connect` {fromId, toId} | |
| `updateEdge` {edgeId, text} | |
| `reverseEdge` / `deleteEdge` {edgeId} | |
| `promoteEdge` {edgeId, mode: "beside" \| "split"} | |
| `removeFromGraph` {noteIds} | |
| `deleteNote` {noteId} (the extension asks for confirmation) | |
| `openInEditor` / `editTags` / `addToOtherGraph` {noteId} | |
| `placeExistingNote` / `newNoteFromToolbar` | |
| `saveViewport` {x, y, zoom} | |
| `undo` / `redo` | |

### Libraries

| Need | Library | Why |
|---|---|---|
| Canvas | `@xyflow/react` (React Flow) | Draggable nodes and edges, custom cards, widely used |
| UI | `react`, `react-dom` | React Flow needs React |
| Markdown on cards | `markdown-it` | Simple and fast |
| Code highlighting | `highlight.js` | Plugs into markdown-it; small |
| Frontmatter | `yaml` | Reads and writes the `---` header in note files |
| IDs | `ulid` | Unique ids that sort by time |
| Auto-arrange | `elkjs` | Tidy layered layouts |
| Bundling | `esbuild` | One small, readable build script |
| Tests | `vitest` | Simple test runner for `core/` |
| VS Code types | `@types/vscode` | Autocomplete and checking for VS Code APIs |
| Git info | VS Code's built-in Git extension API | No extra dependency |

Your VS Code version is 1.146. The extension targets **VS Code 1.95 or newer**.

## 9. Code and documentation standards

These apply to every file and are part of each milestone's "done" check.

### In the code

1. **Header comment in every file**, covering:
   - what the file does,
   - where it sits in the four parts of section 8,
   - which other files it talks to,
   - a **"TypeScript ideas in this file"** list, e.g. *interfaces, optional properties, async/await*.
2. **Explain TypeScript syntax the first time it appears in a file**, in one or two plain sentences.
   For example: `// "export" lets other files import this function. "async" means it can wait for slow work like reading a file.`
3. **Explain every VS Code API call**: what it does and why we need it, with the API name so you can
   look it up.
4. **Explain React from zero in every webview file.** The first time each idea appears in a file,
   say what it is and why it's used here:
   - components as functions that return UI;
   - JSX (HTML-like syntax inside TypeScript) and `className` instead of `class`;
   - props, `children`, and lists rendered with `key`;
   - state with `useState`, and why you never change state directly;
   - side effects with `useEffect`, its dependency list and its cleanup function;
   - `useCallback`, `useMemo` and `useRef`, with what goes wrong without them;
   - event handlers;
   - how React re-renders.

   For React Flow, explain nodes, edges, custom node and edge types, handles and change events.
5. **Explain the "why", not just the "what"**, especially for rules like cycle checks and safe saving.
6. **A `/** … */` doc comment on every exported function, class and type.** VS Code shows these when
   you hover over a name anywhere in the project.
7. **Simple style:**
   - Small functions with descriptive names.
   - `function` declarations instead of chains of clever one-liners.
   - Plain `for` loops where they read more clearly than `map/filter/reduce` chains.
   - Explicit types on exported functions.
   - No `any`.
   - Generics only where unavoidable, and explained.
   - No extra frameworks or state libraries.
   - Files kept under about 250 lines.
   - In React files: one component per file where practical; plain `useState` and props, with no
     state libraries.
8. **Config files explained.**
   - `tsconfig.json` and `.vscode/*.json` allow comments, so they're commented line by line.
   - `package.json` can't contain comments, so `docs/01` walks through it field by field.
9. **Tests are readable too.** Each test's name is a sentence describing the behaviour, e.g.
   *"rejects a parent tag that would create a cycle"*.

### The docs course (`docs/`)

| File | What it teaches |
|---|---|
| `docs/README.md` | Reading order, and how to run the extension (F5) in five steps |
| `01-how-vscode-extensions-work.md` | Extension host, `package.json` "contributes", activation, commands, menus, settings, tree views, webviews; then `package.json` field by field |
| `02-typescript-primer.md` | Only the TypeScript this project uses, each idea linked to a real line in the repo: types, interfaces, unions, optional fields, modules/imports, classes, async/await and Promises, `Map`/`Set`, narrowing, `unknown` vs `any` |
| `03-project-tour.md` | Every file in one table, then "follow one click": what happens step by step from right-click → Add Selection to the card appearing |
| `04-data-and-storage.md` | The data model, file formats, safe saving, the tag DAG and its cycle check, with diagrams |
| `05-webviews-and-messages.md` | Why webviews are isolated, the security policy (CSP), and how messages flow both ways |
| `06-react-from-zero.md` | React for someone who has never used it. Builds up from a single component to a small interactive one: JSX, components, props, state, effects, refs, memo hooks, events, lists and keys, and how re-rendering works. Every idea links to the line in this repo that uses it, and the doc ends with common mistakes and how to spot them. |
| `06b-react-flow.md` | How the canvas is built on React Flow: nodes and edges as data, custom card and arrow components, handles, change events, viewport, and how a drag turns into a `moveNodes` message |
| `07-testing-and-debugging.md` | Running tests, breakpoints in the extension and in the webview, reading logs, common errors |
| `08-exercises.md` | Small changes to try yourself, with hints. E.g. add a "duplicate note" command, add a tag colour picker |
| `manual-tests.md` | A checklist per milestone for clicking through the features after pressing F5 |

Each milestone writes or extends the docs for the parts it builds, so the docs always match the code.

## 10. Every file in the project

```
knowledge-mind-graph-vs-code-extension/
├─ DESIGN.md                    this document
├─ README.md                    what the extension does + how to run it
├─ package.json                 extension manifest: commands, menus, settings, scripts, dependencies
├─ tsconfig.json                TypeScript settings (commented)
├─ esbuild.mjs                  build script: bundles extension + webviews (commented)
├─ vitest.config.ts             test settings
├─ .gitignore / .vscodeignore   what git / packaging should skip
├─ .vscode/
│  ├─ launch.json               "Run Extension" for F5 (commented)
│  └─ tasks.json                build-on-save task (commented)
├─ media/
│  └─ icon.svg                  activity bar icon
├─ docs/                        the course (section 9)
├─ src/
│  ├─ core/
│  │  ├─ types.ts               Note, Graph, Placement, Edge, Tag, SourceContext
│  │  ├─ errors.ts              MindGraphError: errors with messages safe to show the user
│  │  ├─ ids.ts                 makes new ids
│  │  ├─ titles.ts              default-title rules
│  │  ├─ tagGraph.ts            tag DAG: parents, children, descendants, cycle check, rename, delete
│  │  ├─ noteFile.ts            note ⇄ .md text (frontmatter)
│  │  ├─ safeWrite.ts           write-to-temp-then-rename
│  │  └─ store.ts               MindStore: loads the folder, every create/update/delete operation
│  ├─ shared/
│  │  └─ messages.ts            canvas ⇄ extension message types
│  ├─ extension/
│  │  ├─ extension.ts           entry point: activate() registers everything
│  │  ├─ storeManager.ts        finds/creates the store folder, first-run prompt, one shared MindStore
│  │  ├─ gitContext.ts          builds SourceContext from the editor selection
│  │  ├─ pickers.ts             QuickPicks: graph, tags, note
│  │  ├─ undoHistory.ts         per-graph undo/redo of layout and edges
│  │  ├─ fileWatcher.ts         reloads on outside changes
│  │  ├─ commands/
│  │  │  ├─ graphCommands.ts    new/open/rename/delete graph
│  │  │  ├─ noteCommands.ts     add selection, new note, place existing, find, delete
│  │  │  └─ tagCommands.ts      create/rename/colour/delete tag, add/remove parent
│  │  ├─ panels/
│  │  │  ├─ webviewHtml.ts      builds the HTML page + security policy for webviews
│  │  │  ├─ GraphPanel.ts       one canvas tab; handles its messages
│  │  │  └─ TagGraphPanel.ts    the tag graph tab
│  │  └─ sidebar/
│  │     ├─ GraphsTree.ts
│  │     ├─ TagsTree.ts
│  │     └─ NotesTree.ts
│  └─ webview/
│     ├─ shared/
│     │  ├─ vscodeApi.ts        wrapper around acquireVsCodeApi() for sending messages
│     │  ├─ markdown.ts         markdown-it + highlight.js setup
│     │  └─ theme.css           maps VS Code theme colours to the canvas
│     ├─ graph/
│     │  ├─ main.tsx            starts the React app
│     │  ├─ GraphApp.tsx        the canvas: state, React Flow, message handling
│     │  ├─ NoteNode.tsx        a note card (view + inline edit)
│     │  ├─ TextEdge.tsx        an arrow with an editable label
│     │  ├─ Toolbar.tsx
│     │  ├─ ContextMenu.tsx     right-click menus
│     │  └─ autoLayout.ts       elkjs auto-arrange
│     └─ tagGraph/
│        ├─ main.tsx
│        └─ TagGraphApp.tsx     read-only tag DAG view
├─ test/
│  └─ core/                     vitest tests for every core file
├─ dist/                        build output (generated, never edited)
└─ temp/                        scratch area: test stores, experiments, webview preview page
```

## 11. Build plan (milestones)

Each milestone ends in something you can run and try.

### Milestone 1: Core and store (no UI yet)

**Builds:**
- Project setup: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`.
- All of `src/core/`, plus `test/core/`.

**Details:**
- `MindStore.open(folder)` creates the folder layout if it's missing and loads everything into memory.
- Every operation from section 6 is a method that updates memory and saves the affected files:
  - notes: create, update, delete;
  - graphs: create, rename, delete;
  - placements: place, move, resize, remove;
  - edges: connect, update text, reverse, delete, promote;
  - tags: create, rename, recolour, delete, add/remove parent;
  - viewport: save.
- Query helpers:
  - `graphsContainingNote`,
  - `notesWithTag` (includes descendant tags),
  - `searchNotes`.
- Tests run against throwaway stores in `temp/test-stores/`.

**Docs:** `docs/README.md`, `02-typescript-primer.md` (first version), `04-data-and-storage.md`.

**Done when:**
- `npm test` passes.
- The tests cover every rule in section 6 that doesn't need a UI.
- Every file follows section 9.

### Milestone 2: Extension shell and first canvas

**Builds:**
- `esbuild.mjs`, `.vscode/launch.json` and `.vscode/tasks.json`.
- `package.json` contributions: commands, settings and the sidebar.
- `extension.ts` and `storeManager.ts` (first-run prompt).
- The Graphs sidebar, graph commands, `webviewHtml.ts` and `GraphPanel.ts`.
- `shared/messages.ts`.
- The webview: `main.tsx`, `GraphApp.tsx`, `NoteNode.tsx`, `TextEdge.tsx`, `Toolbar.tsx`,
  `markdown.ts`, `theme.css`.

**Canvas features:**
- pan and zoom;
- drag and resize;
- double-click to create a note;
- drag a handle to connect, or to create a connected note;
- inline note editing;
- edge text editing;
- Delete key removes from graph;
- positions and viewport are saved.

**Preview page:** a webview preview page in `temp/webview-preview/` uses a fake extension, so the
canvas can be checked in a normal browser without launching VS Code.

**Docs:** `01-how-vscode-extensions-work.md`, `03-project-tour.md` (first version),
`05-webviews-and-messages.md`, `06-react-from-zero.md`, `06b-react-flow.md`, `manual-tests.md` (M1–M2).

**Done when:**
- `npm run build` succeeds with no type errors.
- You press F5, create a graph, add and connect notes, close and reopen VS Code, and everything is
  where you left it.

### Milestone 3: Capture from code

**Builds:**
- `gitContext.ts`, `pickers.ts` and `noteCommands.ts`.
- The editor right-click menu entry.
- Code cards with highlighting and the origin line.
- The note right-click menu: open in editor, delete note (with confirmation), add to another graph.
- `focusNote` so the new card is selected and centred.

**Docs:** extend `03` with the "follow one click" walkthrough of Add Selection, and `manual-tests.md` (M3).

**Done when:** selecting code in any project and running Add Selection, with any combination of
graph, tags and connect target, produces the right card, file and edge.

### Milestone 4: Tags

**Builds:**
- `TagsTree.ts`, `tagCommands.ts`, `TagGraphPanel.ts` and the `tagGraph/` webview.
- Tag chips on cards, and Edit Tags on the note menu.
- The canvas tag filter (dimming, with descendants included).
- Notes listed under each tag in the Tags tree, note counts, and **Show Notes in Tag**.

**Docs:** extend `04` with the tag DAG in practice; `manual-tests.md` (M4).

**Done when:**
- Tags with several parents show correctly in the tree and in the tag graph.
- Show Notes in Tag lists notes from sub-tags too.
- Cycles are refused with a clear message.
- Renaming or deleting a tag updates notes and cards.

### Milestone 5: Polish

**Builds:**
- `NotesTree.ts`, Find Note and Place Existing Note.
- Edge menu: reverse, promote (beside and split).
- `autoLayout.ts`, `undoHistory.ts` and `fileWatcher.ts`.
- The "missing note" card, the Change Store Folder command, and `README.md`.

**Docs:** `07-testing-and-debugging.md`, `08-exercises.md`, and a final pass so every doc matches the code.

**Done when:** everything in `manual-tests.md` passes.

## 12. How the build will run

As you asked, **I plan and review, and a Sonnet agent writes the code** to save tokens.

For each milestone:

1. **I write a brief** for the Sonnet agent. It points to this document and lists that milestone's
   files, behaviour, standards and done-checks.
2. **The Sonnet agent builds it**:
   - installs packages inside this folder only;
   - writes the code, tests and docs;
   - runs `npm test` and `npm run build` until both pass.
3. **I review it:**
   - run the tests and build myself;
   - read the key files for correctness and comment quality;
   - check the webview in the preview page;
   - fix small issues myself or send larger ones back to the agent.
4. **You try it** with F5 using `manual-tests.md` (from milestone 2 on), and tell me anything to change.
5. Next milestone.

Nothing is committed or pushed at any step.

## 13. Not in v1

- Live links back to source code, or jumping to it.
- A 3D view.
- Edges between edges, or tags on edges.
- Edges shared across graphs.
- Real-time sync or collaboration.
- Export to JSON Canvas or Obsidian. The `.md` files are already readable by Obsidian.
- Publishing to the VS Code Marketplace. It's easy to add later, and `docs/01` explains how.

## 14. Choices made for you

These weren't discussed, so I picked what seemed best. Change any of them before we start:

| # | Choice | Alternative |
|---|---|---|
| 1 | **Tags saved by name** in note files (readable, Obsidian-friendly). Renaming a tag rewrites the notes that use it. | Save tag ids: cheap renames, but unreadable files |
| 2 | **Note filenames are ids** (`01JCX7….md`). | Readable names like `retry-loop-Q3.md`, renamed whenever the title changes |
| 3 | **Edges belong to one graph.** | Global edges that appear in every graph containing both notes |
| 4 | **Deleting a tag moves its children up** to its parents. | Block deleting a tag that has children |
| 5 | **The tag filter dims** non-matching notes. | Hide them, or a toggle |
| 6 | **Undo/redo covers layout and edges only**, not note text. Note text keeps VS Code's normal undo while you're typing. | Full undo of everything, which is a lot more code |
| 7 | **Last save wins** when two windows edit the same graph at once. | Real merging, which is complex |
| 8 | **Default store `~/MindGraph`**, asked on first run. | VS Code's hidden storage folder |
| 9 | **Default titles** as in section 4. | Always ask for a title |
| 10 | **Place Existing Note** is a search picker, not drag-and-drop from the sidebar. VS Code's support for dragging into webviews is unreliable. | Drag-and-drop (risky) |

## 15. Working rules

- Temporary dependencies, experiments, test stores and preview pages go under `./temp/`. Nothing
  leaves this folder.
- Project packages are installed in this folder's `node_modules/`.
- No commits or pushes.
- No code is written until you approve this design.
