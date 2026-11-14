# 7. Testing and debugging

How to run the automated tests, how to read and write one, and how to find out what is going on when
something does not work: in the extension, in the canvas page, and in the log.

## Part 1: automated tests (vitest)

### Running them

```
npm test              # run every test once and print the result
npm run test:watch    # keep running; re-run the affected tests whenever you save a file
npm run typecheck     # not a test, but it catches a whole class of mistakes: types only, no running
```

`npm test` is `vitest run --configLoader runner` (see `scripts` in [package.json](../package.json)).
[vitest](https://vitest.dev) is the test runner. The `--configLoader runner` flag only changes how it reads
[vitest.config.ts](../vitest.config.ts); you can ignore it. The config says: tests are the files ending in
`.test.ts` under `test/`, and they run in plain Node.js (the core reads and writes files, so it needs Node,
not a browser).

Only `src/core/` has automated tests. It has no VS Code code in it (see [DESIGN.md](../DESIGN.md) section 8),
so it can run outside VS Code. The extension and the canvas are checked by hand with
[manual-tests.md](manual-tests.md) and by the browser preview (below).

A passing run looks like this:

```
 Test Files  15 passed (15)
      Tests  190 passed (190)
```

If one fails, vitest prints the test's name, the line, and what it expected versus what it got.

### Reading one real test

Open [test/core/store.restore.test.ts](../test/core/store.restore.test.ts). It tests
`MindStore.restoreGraphLayout`, the store half of undo. Here is the third test, line by line:

```ts
it("silently drops placements whose note no longer exists, and the arrows that needed them", async () => {
  const store = await createTestStore();                       // 1
  const graph = await store.createGraph("G");                  // 2
  const a = await store.createNote({ body: "A" });
  const b = await store.createNote({ body: "B" });
  await store.placeNote(graph.id, a.id, 0, 0);                 // 3
  await store.placeNote(graph.id, b.id, 200, 0);
  await store.connect(graph.id, a.id, b.id);
  const before = snapshotOf(store.getGraph(graph.id)!);        // 4

  await store.deleteNote(b.id);                                // 5
  await store.restoreGraphLayout(graph.id, before.placements, before.edges); // 6

  const restored = store.getGraph(graph.id)!;                  // 7
  expect(restored.placements.map((p) => p.noteId)).toEqual([a.id]);
  expect(restored.edges).toEqual([]);
});
```

1. **Arrange.** `createTestStore()` (from [test/core/helpers.ts](../test/core/helpers.ts)) opens a brand new store in a
   throwaway folder under `temp/test-stores/`, so a test never touches your real notes. The file's
   `afterEach(removeTestStores)` deletes those folders after every test.
2. to 4. Build the situation: a graph with two notes joined by an arrow, then take a *snapshot* (a copy) of its
   layout. The `!` after `getGraph(...)` tells TypeScript "this is not `undefined`; I know the graph exists".
5. **Act.** Delete note `b` for good, as if the user had done it after taking the snapshot.
6. Ask the store to put the old layout back.
7. **Assert.** `expect(actual).toEqual(expected)` fails the test when they differ. Only note `a` may be left
   on the graph, and the arrow (which needed `b`) must be gone.

The shape *arrange, act, assert* is the same in every test. The test name is a sentence about the behaviour,
so the list of names reads as a specification. Notice also the tests that need **no store at all**, like
[history.test.ts](../test/core/history.test.ts): pure logic is the easiest thing to test, which is one reason the
undo stacks live in `core/` instead of inside VS Code code. That file passes fake times (`1000`, `1000 + 50`) so it
can test "changes less than 300 ms apart merge" without waiting.

### Writing a new test

1. Put a file ending in `.test.ts` in `test/core/` (copy a small one such as `placement.test.ts`).
2. Import `describe`, `it`, `expect` from `"vitest"` and the function under test from `../../src/core/...`.
3. If you need a store, `afterEach(removeTestStores)` and `createTestStore()` as above.
4. Write the test *before* the fix when you can: watch it fail with the right message, make the change, watch it pass.
5. Keep one behaviour per `it`, and name it as a sentence. Run `npm run test:watch` while you work.

## Part 2: debugging the extension with F5

Press **F5** in this folder (see [launch.json](../.vscode/launch.json)). VS Code builds, then opens a second window,
the **Extension Development Host**, with the extension loaded and **the debugger attached to the extension host
process**. The `outFiles` setting plus the `.map` files esbuild writes next to `dist/extension.js` let the debugger
show your **TypeScript** lines.

**Breakpoints.** Open a `.ts` file in the first window (for example
[graphMessages.ts](../src/extension/panels/graphMessages.ts)), click in the gutter left of a line number: a red dot.
In the second window do the thing that runs that line (drag a card). The first window jumps to the line and
stops. Now you can:

- hover a variable to see its value, or look at the **Variables** panel on the left;
- use **Step Over** (F10, run this line), **Step Into** (F11, go inside the function) and **Continue** (F5);
- type an expression in the **Debug Console** at the bottom (it can read variables in scope);
- right-click a breakpoint, **Edit Breakpoint**, to stop only when a condition is true (`message.type === "moveNodes"`).

Good places for a first breakpoint: the `switch` in `applyChange` in `graphMessages.ts` (see every canvas message
arrive), `UndoHistory.track` in [undoHistory.ts](../src/extension/undoHistory.ts), `StoreFileWatcher.onFileEvent` in
[fileWatcher.ts](../src/extension/fileWatcher.ts).

**After you change code**: with `npm run watch` running (or F5's build) save, then in the second window press
Ctrl+Shift+P, **Developer: Reload Window**. The debugger re-attaches by itself.

`console.log("text", value)` in extension code shows in the **Debug Console** of the *first* window. The
extension's own log is in the second window: **View > Output**, choose **Mind Graph** in the drop-down. It shows
errors the extension caught (`runAction` writes them there), and the watcher's messages
(`[watcher] watching ...`, `[watcher] files changed outside Mind Graph: reloaded.`). To log something yourself:
`output.appendLine("...")` (see `extension.ts`).

## Part 3: debugging the canvas (the webview)

The canvas is a web page, so it is debugged like one, with browser developer tools. In the **second** window:
Ctrl+Shift+P, **Developer: Open Webview Developer Tools**. A DevTools window opens (it may show the page in
an `iframe`; pick the one whose URL contains `vscode-webview`).

- **Console**: errors from our React code, `console.log` output, and CSP violations (red messages starting
  "Refused to ..."). The page also logs nothing by default; add a `console.log` in the `.tsx` file and rebuild.
- **Elements**: inspect the cards. Our class names start with `mg-`; React Flow's with `react-flow__`.
- **Sources**: with source maps (a normal, non-`--production` build) you can open the `.tsx` files and set breakpoints.
- **Network**: should be empty; the page loads two files from the extension and nothing from the internet.
- To see the messages: the extension never logs them, but in the preview page (below) every message is printed to the
  console as `[canvas -> extension] ...`.

You must rebuild (`npm run build`) after changing webview code, and re-open the canvas tab (or Reload Window) to load
the new bundle. A tab hidden in the background loses its page and recreates it on show (`retainContextWhenHidden:
false`), which is why a canvas that "stopped updating" sometimes just needs to be shown again.

## Part 4: the browser preview

You do not need VS Code to work on the canvas. `node temp/webview-preview/build.mjs` bundles the real webview code,
and `temp/webview-preview/index.html` (canvas) or `tag-graph.html` (tag graph) open in any browser, talking to a fake
extension that keeps sample data in memory ([README](../temp/webview-preview/README.md)). If your browser refuses scripts from
`file://` pages, run `node temp/webview-preview/serve.mjs` and open <http://localhost:5179>. Stop the server with Ctrl+C.
The fake canvas implements undo and redo, the arrow menu, Place note and "outside change" (`fakeExtension.refresh(...)`),
so most canvas work can be tried here, with the browser's normal DevTools and fast reloads. What it cannot show: real files,
VS Code's pickers and popups, and the VS Code theme.

## Part 5: common errors and what they mean

| What you see | Cause | Fix |
|---|---|---|
| `npm run build` stops with `error TS2322` or similar | A type error: the code and its types disagree. The message gives file, line and column. | Read the line. A common cause is a new message type missing from a `switch` (the `never` check reports it). Fix the code, not the types. |
| `npm run build` says it cannot resolve a module | A wrong import path, or `npm install` was not run | Check the path (case matters on Linux/macOS), run `npm install` |
| Canvas tab is blank, DevTools Console shows `Refused to execute inline script` or `Refused to load ...` | The **Content Security Policy** ([webviewHtml.ts](../src/extension/panels/webviewHtml.ts)) blocked something: an inline script without the nonce, a file outside `dist/webview`, or an external URL | Load only files from `dist/webview` through `asWebviewUri`; do not add inline scripts or web fonts. Read [05](05-webviews-and-messages.md) |
| Blank canvas, Console shows `Failed to load resource ... graph.js` | `dist/webview/graph.js` is missing or old (you never built, or the build failed) | `npm run build`, then reload |
| `command 'mindGraph.xyz' not found` | The command is declared in [package.json](../package.json) but never registered with `registerCommand` (or the other way round), or the extension failed to activate | Make the id identical in both places; open the Output panel > "Log (Extension Host)" for an activation error; reload the window |
| A new command or menu item does not appear | `package.json` changed but the window still has the old manifest | **Developer: Reload Window** in the test window (or reinstall the `.vsix`) |
| Your change has no effect | **Stale `dist/`**: the code you edited was not rebuilt, or you reloaded before the build finished | Run `npm run build` (or keep `npm run watch` running), wait for "built OK", then Reload Window. When in doubt, delete `dist/` and rebuild |
| The `.vsix` you installed behaves like old code | You installed an old package | `npm run package` again, install the new file, reload; check the version in the Extensions view |
| "Something went wrong - see the Mind Graph output panel" | A bug (not a broken rule); the details are in the output panel | Read the stack trace there; it points into `dist/extension.js` and maps back to the `.ts` file in the debugger |
| `getStore` asks again where to keep notes | The first-run question was cancelled, or the setting was removed | Run **Change Store Folder** |
| A rule message ("A graph called X already exists") | A `MindGraphError`: intended behaviour, written for people | Nothing to fix |
| Tests fail only on your machine with a folder error | Leftover `temp/test-stores/` from a crashed run | Delete that folder; the tests recreate it |
| Edits made in another program do not show up | The watcher ignores changes within 1 s of our own saves, or the folder is on a drive that does not report changes | Click Refresh; see the watcher's lines in the Output panel |

## Part 6: a debugging routine

1. **Reproduce** it and write down the exact steps.
2. **Find which side** it is on: extension (Output panel, F5 breakpoints) or canvas (Webview Developer Tools).
3. **Read the first error**, not the last: later errors are often consequences.
4. **Narrow it**: add a `console.log` or a breakpoint at the entry (the message arriving), then follow the data one
   step at a time, comparing what you *expected* with what you *see*.
5. **Write a test** if the bug was in `src/core/`, so it cannot come back.

Next: [08-exercises.md](08-exercises.md).
