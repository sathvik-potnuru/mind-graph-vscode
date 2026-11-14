# Mind Graph: the course

This folder is a guided tour of the code. The extension is a tool, but the repository is also a
lesson: if you read the docs in order and then open the files they link to, you learn TypeScript,
React and VS Code extension development on a real project.

## Reading order

| # | Doc | What it teaches | Status |
|---|---|---|---|
| 1 | [README.md](README.md) (this file) | Reading order, how to install and run tests | Written (Milestone 1, install and packaging added in 5) |
| 2 | [01-how-vscode-extensions-work.md](01-how-vscode-extensions-work.md) | Extension host, `package.json` contributions, activation, commands, menus, settings, tree views, webviews; `package.json` field by field | Written (Milestone 2, extended in 3, 4 and 5) |
| 3 | [02-typescript-primer.md](02-typescript-primer.md) | Only the TypeScript this project uses, each idea linked to a real line | Written (Milestone 1, extended in 3, 4 and 5) |
| 4 | [03-project-tour.md](03-project-tour.md) | Every file in one table, then "follow one click" | Written (Milestone 2; follow-one-click traces added in 3, 4 and 5) |
| 5 | [04-data-and-storage.md](04-data-and-storage.md) | Data model, file formats, safe saving, the tag DAG and its cycle check | Written (Milestone 1, extended in 4 and 5: watcher, undo) |
| 6 | [05-webviews-and-messages.md](05-webviews-and-messages.md) | Why webviews are isolated, the security policy, messages in both directions, the second webview | Written (Milestone 2, extended in 3, 4 and 5) |
| 7 | [06-react-from-zero.md](06-react-from-zero.md) | React for someone who has never used it | Written (Milestone 2, extended in 3, 4 and 5) |
| 8 | [06b-react-flow.md](06b-react-flow.md) | How the canvas is built on React Flow, and the tag graph with ELK | Written (Milestone 2, extended in 3, 4 and 5) |
| 9 | [07-testing-and-debugging.md](07-testing-and-debugging.md) | Running tests, breakpoints, logs, common errors | Written (Milestone 5) |
| 10 | [08-exercises.md](08-exercises.md) | Small changes to try yourself | Written (Milestone 5) |
| - | [manual-tests.md](manual-tests.md) | A click-through checklist per milestone | Written for Milestones 1-5 |

All docs exist now. The project's own [README](../README.md) (in the root folder) is the user guide: what the extension does, how to
install it for daily use, commands, settings and troubleshooting.

A good path: `02-typescript-primer.md`, then `04-data-and-storage.md` (with `src/core/types.ts` and
`src/core/store.ts` open next to them), then `01-how-vscode-extensions-work.md`, `03-project-tour.md`,
`05-webviews-and-messages.md`, `06-react-from-zero.md` and `06b-react-flow.md` (with the files in
`src/extension/` and `src/webview/` open). Then read `07-testing-and-debugging.md`, run the extension and tick
through `manual-tests.md`, and finish with the changes in `08-exercises.md`.

## Install

You need Node.js (version 22 or newer) and npm. In the project folder run:

```
npm install
```

This downloads the libraries listed in `package.json` into a `node_modules/` folder inside the
project. It does not install anything anywhere else on your computer.

## Run the tests

```
npm test
```

This runs every file in `test/` once with [vitest](https://vitest.dev). Each test name is a
sentence, for example *"rejects a parent that would create a cycle, with a clear message"*, so the
test files double as a description of how the code behaves. While you are changing code you can use
`npm run test:watch`, which re-runs the tests every time you save a file.

To check the types without running anything:

```
npm run typecheck
```

The tests create throwaway stores under `temp/test-stores/` and delete them afterwards.

## Run the extension (F5)

1. **Install** the libraries (once): `npm install`.
2. **Build**: `npm run build`. This type-checks the code and bundles it into `dist/` (the extension
   in `dist/extension.js`, the canvas in `dist/webview/`). Pressing F5 also does this for you.
3. **Open this folder in VS Code** and press **F5** (or Run > Start Debugging).
4. In the dropdown choose **Run Mind Graph Extension** if VS Code asks. A **second VS Code window**
   (the "Extension Development Host") opens with the extension loaded. Your normal window stays as
   it is; the new one is the test bench.
5. In the new window click the **Mind Graph icon** (three joined dots) in the activity bar. The first
   time it asks where to keep your notes; then use the **+** button to create a graph, and
   double-click the canvas to add notes.

Then follow `manual-tests.md` to try every feature.

Tips: while developing run `npm run watch` in a terminal (it rebuilds on every save), and in the test
window use **Developer: Reload Window** (Ctrl+Shift+P) to load the new code. `console.log` in the
extension shows in the debug console of your normal window; errors the extension catches are written
to View > Output > "Mind Graph" in the test window.

## Install it in your everyday VS Code

F5 only runs the extension in a test window. To use it in your normal window, package it once:

```
npm run package
code --install-extension mind-graph-0.0.1.vsix
```

(or Extensions view, the `...` menu, **Install from VSIX...**). `npm run package` type-checks, builds a minified bundle and
writes the `.vsix` file in the project folder. How it works, and why `--no-dependencies`:
[01](01-how-vscode-extensions-work.md#packaging-and-installing-a-vsix-milestone-5).

### The webviews without VS Code

To work on the canvas or the tag graph in a normal browser (no VS Code needed), build the preview with
`node temp/webview-preview/build.mjs` and open `temp/webview-preview/index.html` (canvas) or
`tag-graph.html` (tag graph); see the README in that folder.
