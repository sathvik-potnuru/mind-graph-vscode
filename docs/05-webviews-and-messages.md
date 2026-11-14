# 5. Webviews and messages

The canvas is a **webview**: a web page (HTML, CSS, JavaScript) shown inside a VS Code tab. This doc
explains why it is walled off from the rest of the extension, how we make it safe, and how the two
sides talk. Since Milestone 4 there are **two** webviews (the note canvas and the tag graph); the
last sections cover the second one and how the two share code.

## Why a webview is isolated

The extension host (Node.js) can read and write files. The canvas is a browser page that renders
user-written text (note markdown, which could contain anything). To limit the damage if something
went wrong, VS Code runs a webview as a separate, sandboxed page:

- It **cannot** use the `vscode` API, Node.js, or your files.
- It can only load files from folders the extension allows (`localResourceRoots`).
- It can only **send and receive messages** to and from its extension.

That is why `src/core/` (which writes files) is used only by the extension side, and why the canvas
sends requests like "move this card" instead of saving anything itself.

## Building the page: `webviewHtml.ts`

[webviewHtml.ts](../src/extension/panels/webviewHtml.ts) builds one HTML string (VS Code gives a
webview no file to load; we hand it text). It is nearly empty: a `<div id="root">`, a stylesheet and
one script. React fills the div in.

### `asWebviewUri`

A webview cannot open `file:///C:/Users/me/...`. VS Code serves our files at special addresses that
only work inside that webview. `webview.asWebviewUri(uri)` converts a normal location to one
([webviewHtml.ts:66](../src/extension/panels/webviewHtml.ts#L66)). We use it for `graph.js` and
`graph.css`.

### `localResourceRoots`

The list of folders the page may load from ([webviewHtml.ts:51](../src/extension/panels/webviewHtml.ts#L51)).
We allow only `dist/webview`. Even a bug could not make the page read `src/` or your home folder.

### The Content Security Policy (CSP)

A CSP is a list of rules sent to the browser in a `<meta>` tag; the browser then refuses anything
the rules do not allow ([webviewHtml.ts:71](../src/extension/panels/webviewHtml.ts#L71)):

| Rule | Meaning |
|---|---|
| `default-src 'none'` | Nothing is allowed unless a later rule allows it. There is no `connect-src`, so the page cannot call the internet. |
| `style-src ${cspSource} 'unsafe-inline'` | CSS only from our own files, **plus inline styles**. React Flow positions every card and arrow with `style="transform: translate(...)"` attributes, so inline styles must be allowed. Styles cannot run code, so this is an acceptable compromise. |
| `script-src 'nonce-XYZ'` | **Only** `<script>` tags carrying our secret nonce may run. |
| `img-src ${cspSource} data:` | Images from our files or inline `data:` images. |
| `font-src ${cspSource}` | Fonts from our files (React Flow does not need any, but codicon-style fonts would). |

`cspSource` is VS Code's name for "the address space of files served to this webview".

### The nonce

A **nonce** ("number used once") is a random string generated for every page load
([webviewHtml.ts:43](../src/extension/panels/webviewHtml.ts#L43)), written in both the CSP and the
`<script nonce="...">` tag. If a note somehow injected `<script>alert(1)</script>`, it would not know
the nonce and the browser would refuse to run it. This is the second wall: the first is
`html: false` in [markdown.ts](../src/webview/shared/markdown.ts#L48), which turns raw HTML in notes
into plain text before it ever reaches the page.

## The messages

Both sides agree on message shapes in [messages.ts](../src/shared/messages.ts). A message is a plain
object (it is copied as JSON, so no functions) with a `type` field:

```ts
{ type: "moveNodes", moves: [{ noteId: "01J…", x: 120, y: 80 }] }
```

TypeScript turns the list of messages into a **discriminated union**:
[`WebviewToExtension`](../src/shared/messages.ts#L190) and
[`ExtensionToWebview`](../src/shared/messages.ts#L270). Because each message has a unique `type`, a
`switch (message.type)` lets TypeScript know exactly which fields exist in each branch. See
[graphMessages.ts](../src/extension/panels/graphMessages.ts#L63), and the `never` check at its end
that makes forgetting a message a compile error.

| Canvas to extension | Meaning |
|---|---|
| `ready` | The page started; send me the state |
| `createNote` {x, y} | Empty note at that spot (then the canvas starts editing it) |
| `createConnectedNote` {fromId, x, y} | Same, plus an arrow from `fromId` |
| `updateNote` {noteId, title?, body?} | Inline edit saved |
| `moveNodes` {moves[]} | One or more cards finished moving |
| `resizeNode` {noteId, width, height} | A card was resized |
| `connect` {fromId, toId} | New arrow |
| `updateEdge` {edgeId, text} | New arrow text (empty = none) |
| `deleteEdges` {edgeIds[]} | Arrows deleted |
| `reverseEdge` {edgeId} | Flip an arrow's direction (arrow right-click menu) |
| `promoteEdge` {edgeId, mode} | Turn an arrow into a note: `"beside"` keeps the arrow, `"split"` makes A to note to B. The extension answers with `focusNote {startEditing: true}` on the new note |
| `undo` / `redo` | Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z or the toolbar buttons (layout and arrows only; see [04](04-data-and-storage.md#10-undo-and-redo-of-layout-and-edges)) |
| `removeFromGraph` {noteIds[]} | Cards removed (notes kept) |
| `saveViewport` {x, y, zoom} | Where the user is looking |
| `openInEditor` {noteId} | Open the note's `.md` file in an editor tab (right-click menu) |
| `addToOtherGraph` {noteId} | Ask the user for another graph and place the note there |
| `editTags` {noteId} | Show the tag picker for this note and save the answer (card right-click menu, "Edit tags…") |
| `deleteNote` {noteId} | Delete the note everywhere. The canvas only *asks*: the extension shows the confirmation |
| `placeExistingNote` {x, y} | Toolbar "Place note": the extension lists the notes that are not on this graph, then places the chosen one with its top-left corner at (x, y) (the canvas sends the middle of the view) and answers with `focusNote` |

| Extension to canvas | Meaning |
|---|---|
| `graphState` {graph, notes, tags} | The full current picture; replaces what the canvas shows |
| `focusNote` {noteId, startEditing} | Select and centre a card, maybe open its editor |
| `filterByTag` {tagName} | Dim the cards that do not match this tag or its sub-tags; `null` clears the filter |
| `historyState` {canUndo, canRedo} | Sent after every `graphState`: enables or greys out the Undo and Redo buttons |
| `error` {message} | A small toast |

There is no message for **Auto-arrange**: the canvas works out the new positions itself (ELK, in
[autoLayout.ts](../src/webview/graph/autoLayout.ts)) and sends one ordinary `moveNodes` with every card, so the whole
rearrangement is a single undo step. All the tables above are also summarised in the header of
[messages.ts](../src/shared/messages.ts).

### Sending and receiving

- Webview to extension: the page calls `acquireVsCodeApi().postMessage(msg)`. VS Code only lets a
  page call `acquireVsCodeApi()` **once**, so [vscodeApi.ts](../src/webview/shared/vscodeApi.ts#L53)
  calls it at load time and exports a typed `postMessage`. The extension receives it with
  `panel.webview.onDidReceiveMessage` ([GraphPanel.ts:109](../src/extension/panels/GraphPanel.ts#L109)).
- Extension to webview: `panel.webview.postMessage(msg)`
  ([GraphPanel.ts](../src/extension/panels/GraphPanel.ts#L269)). The page receives it as a normal
  browser `message` event on `window` ([useGraphMessages.ts:145](../src/webview/graph/useGraphMessages.ts#L145)).

## The `ready` / `graphState` handshake

The page cannot ask for data before it is running, and the extension cannot know when the page is
ready. So the page announces itself: as its first act it adds the `message` listener, **then** posts
`ready` ([useGraphMessages.ts:145-146](../src/webview/graph/useGraphMessages.ts#L145)). The extension answers with
`graphState` ([GraphPanel.ts:230](../src/extension/panels/GraphPanel.ts#L230) and
[sync](../src/extension/panels/GraphPanel.ts#L251)). Listener first, then `ready`, so the answer can
never arrive before we are listening.

Because `retainContextWhenHidden` is `false`, VS Code destroys a hidden page and rebuilds it later.
The new page just says `ready` again and receives fresh state; nothing special is needed.

## A message sequence: drag a card

```
 Canvas (React)                 GraphPanel (extension)              MindStore / disk
      │                                  │                                │
      │  user releases the mouse         │                                │
      │── moveNodes {moves} ───────────▶ │                                │
      │                                  │ runExclusive: one at a time    │
      │                                  │── store.moveNotes(...) ──────▶ │ write graphs/<id>.json
      │                                  │◀───────────── done ───────────│  (temp file, then rename)
      │                                  │ manager.dataChanged()          │
      │                                  │   ├─▶ GraphsTree.refresh()     │
      │                                  │   └─▶ every GraphPanel.sync()  │
      │◀── graphState {graph,notes,…} ───│                                │
      │  rebuild nodes and edges         │                                │
```

Creating a note adds one step at the end: after `graphState`, the panel sends
`focusNote {startEditing: true}`. The panel's internal queue
([GraphPanel.ts:273](../src/extension/panels/GraphPanel.ts#L273)) guarantees `graphState` leaves
first, so the new card already exists when the focus message arrives.

Two more details that keep this robust:

- **One at a time.** [`runExclusive`](../src/extension/storeManager.ts#L143) makes messages wait their
  turn. Without it, two quick messages (resize plus move) could both be writing the same graph file at
  once and the older version might land last.
- **Errors.** Everything runs inside [`runAction`](../src/extension/runAction.ts#L33): a rule broken
  by the user (a `MindGraphError`, e.g. "connect a note to itself") becomes a normal VS Code error
  popup; a real bug is logged to the "Mind Graph" Output panel.

## Messages that ask the user something (Milestone 3, extended in 5)

Five messages (`openInEditor`, `addToOtherGraph`, `editTags`, `deleteNote`, and in Milestone 5
`placeExistingNote`) cannot be answered by just changing
data: they open a tab, show a list (the graph list, the tag picker), or ask "Delete…? This can't be undone." The page never shows
that popup itself. It sends the message, and the **extension** asks, because only the extension
can use VS Code's popups and only the extension may change files. The delete message is the
important example of a rule: **the canvas only asks, the extension confirms**. Even a buggy or
hostile page could not delete a note without the VS Code popup.

These messages are handled in [interactiveMessages.ts](../src/extension/panels/interactiveMessages.ts#L90),
not in `graphMessages.ts`, for one reason: the write queue. All data messages run one at a time through
`runExclusive`. A popup waiting for the user *inside* that queue would freeze every other message
(dragging a card, say) until it was answered. So [`dispatch`](../src/extension/panels/GraphPanel.ts#L217)
checks [`isInteractive`](../src/extension/panels/interactiveMessages.ts#L43) first and sends these five
down a different road: ask the questions with no lock held, then take the lock only for the short saving
step (`runExclusive(() => store.deleteNote(...))`).

## Telling the canvas to select a card (`focusNote`)

After "Add Selection to Graph" the command (not the canvas) knows which card is new, so the extension
tells the canvas: `focusNote {noteId, startEditing}`. The canvas then selects that card and centres it
(`startEditing: true` also opens its editor, which "New Note" uses). The catch is **timing**. If the
command has just *created* the tab, the page has not started yet, and a message sent to a page that
is not listening is lost. [`GraphPanel.focusNote`](../src/extension/panels/GraphPanel.ts#L171) therefore
checks whether the page is running (`pageReady`, set when `ready` arrives and cleared when the tab is
hidden); if not, it keeps the request in `pendingFocus` and sends it right after the next
`graphState`, in [the `ready` branch](../src/extension/panels/GraphPanel.ts#L230). The queue keeps the order:
`graphState` first (the card exists), `focusNote` second.

## The tag filter message and saved page state (Milestone 4)

`filterByTag {tagName}` goes the "wrong" way for a command: the user clicks the filter icon on a tag in
the **sidebar**, which lives in the extension, and the extension must tell the **canvas** to dim cards.
The path is `mindGraph.filterCanvasByTag` ([tagViewCommands.ts](../src/extension/commands/tagViewCommands.ts#L51)) ->
[`GraphPanel.filterByTag`](../src/extension/panels/GraphPanel.ts#L188) -> a `filterByTag`
message to the canvas you used last (`GraphPanel.active`, or the only open one; if none is open the
user gets an info message). Like `focusNote`, a filter requested while the page is not running waits in
`pendingFilter` until the next `ready`.

The page also keeps the filter in its **saved state** (`setState({ tagFilter })`,
[useGraphMessages.ts](../src/webview/graph/useGraphMessages.ts#L99)). A hidden tab loses its page,
and a new page would otherwise forget the filter. `setState` now **merges** (`{ ...getState(), ...changes }`
in [vscodeApi.ts](../src/webview/shared/vscodeApi.ts#L81)), so saving the filter does
not erase the `graphId` the serializer needs. If a `graphState` arrives and the filtered tag no longer
exists (renamed or deleted), the page clears the filter itself.

## The tag graph: a second webview with its own messages (Milestone 4)

The tag graph tab ([TagGraphPanel.ts](../src/extension/panels/TagGraphPanel.ts#L42))
uses the same machinery: [`buildWebviewHtml`](../src/extension/panels/webviewHtml.ts#L64)
with the name `"tagGraph"` loads `dist/webview/tagGraph.js` and `tagGraph.css`, with the same security
policy. esbuild builds a **third entry point** next to the canvas
([esbuild.mjs](../esbuild.mjs#L52)): each page is its own bundle and its own copy of
`vscodeApi.ts`, so the two pages share code but not memory.

It has its **own message unions** in [messages.ts](../src/shared/messages.ts#L326),
so the compiler stops a page from sending the other page's messages:

| Tag graph to extension | Meaning |
|---|---|
| `ready` | Page started; send the state (same message as the canvas's) |
| `openInEditor` {noteId} | Open a note's file (clicked a note in the side panel; same message as the canvas's) |
| `addTagParent` {tagName, parentName} | The user dragged from the parent onto the child |
| `removeTagParent` {tagName, parentName} | An arrow was selected and deleted |

| Extension to tag graph | Meaning |
|---|---|
| `tagGraphState` {tags, notes[]} | Every tag, and for every note its id, title, tags and first line of text |
| `error` {message} | A small toast (reused) |

`vscodeApi.ts` therefore has **two typed senders**: `postMessage` takes only canvas messages and
[`postTagGraphMessage`](../src/webview/shared/vscodeApi.ts#L61) only tag
graph ones. Both call the same raw handle (typed `unknown` inside the file); the wrappers do the
checking. A typo such as sending `moveNodes` from the tag graph is a compile error.

**A refused drag.** The tag graph never adds an arrow itself. A drag only sends `addTagParent`. If the
link would create a cycle, `store.addTagParent` throws, `runAction` shows the message as a VS Code
error popup, and the panel sends the unchanged state anyway (it re-sends in a `finally` block), so the
page simply redraws what it had. On success the new state contains the new link and the page lays the
graph out again: **positions are not saved**; every state update runs ELK
([elkLayout.ts](../src/webview/shared/elkLayout.ts#L66)) on the whole graph.

**Why `elk.bundled.js`?** ELK normally computes in a Web Worker, which needs an extra script file that
our strict CSP does not allow. The "bundled" build contains the worker's code and runs it on the page's
main thread; no worker file, no policy change, and instant for a few dozen tags.

## What the canvas keeps locally

The extension is the single source of truth, but a few things must feel instant and stay in the
page: card positions *during* a drag (only the final position is sent), the selection, and a card
being edited. [graphToFlow.ts](../src/webview/graph/graphToFlow.ts#L81) merges an incoming
`graphState` with what is on screen so an update never makes a card jump while it is dragged or wipes
what you are typing (the editor's text lives in the card's own state).

### A `graphState` that arrives while you type

Since Milestone 5 the file watcher refreshes the canvas whenever another program changes a file, so a
`graphState` can arrive at any moment, including while a card or an arrow label is open for editing. Nothing
you typed is lost, for two reasons: the draft text lives in the editing component's *own* state
(`titleDraft` / `bodyDraft` in [NoteNode.tsx](../src/webview/graph/NoteNode.tsx), `draft` in
[TextEdge.tsx](../src/webview/graph/TextEdge.tsx)), not in the data that was just replaced; and React keeps
those components alive because the card or arrow keeps its `id`. Only the *saved* text behind the editor
changes. If the saved note text changed meanwhile, the card editor shows an orange line, "This note changed
outside the canvas. Saving will replace that newer text." (last save wins). You can try it in the browser
preview: open a card for editing, type, then run `fakeExtension.refresh("n2", "changed outside")` in the console.

## Trying the pages without VS Code

`temp/webview-preview/` contains fake extensions, so both pages can be opened in a normal browser:
`index.html` (the canvas, fed by `fake-vscode.js`) and `tag-graph.html` (the tag graph, fed by
`fake-tag-graph.js`). See [its README](../temp/webview-preview/README.md). They implement the message
tables above in a couple of hundred lines of JavaScript; reading them is a good way to see the
protocol from the other side.

Next: [06-react-from-zero.md](06-react-from-zero.md).
