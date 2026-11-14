/**
 * extension.ts: the entry point of the extension. VS Code calls `activate` once, when the
 * extension is first needed.
 *
 * Where it sits: the extension side (`src/extension/`). esbuild.mjs bundles this file and
 * everything it imports into dist/extension.js, which package.json points to with
 * `"main": "./dist/extension.js"`.
 * Talks to: storeManager.ts, fileWatcher.ts, sidebar/GraphsTree.ts, sidebar/TagsTree.ts,
 * sidebar/NotesTree.ts, commands/graphCommands.ts, commands/noteCommands.ts, commands/noteViewCommands.ts,
 * commands/tagCommands.ts, commands/tagViewCommands.ts, panels/GraphPanel.ts, panels/TagGraphPanel.ts.
 * It wires them together and registers them with VS Code.
 *
 * ACTIVATION. VS Code does not load every extension at startup (that would be slow). An
 * extension wakes up on an "activation event". Since VS Code 1.74 most events are implied by
 * package.json: opening our sidebar view (contributes.views) or running one of our commands
 * (contributes.commands) activates us. The ones we add by hand, `onWebviewPanel:mindGraph.graph` and
 * `onWebviewPanel:mindGraph.tagGraph`, wake us when VS Code restores a canvas tab or the tag graph
 * tab after a restart.
 *
 * DISPOSABLES. Many VS Code APIs return a "Disposable": an object with a `dispose()` method that
 * undoes the registration (removes the command, stops the listener...). We push each one into
 * `context.subscriptions`. When the extension stops, VS Code disposes everything in that list,
 * so nothing is left running.
 *
 * TypeScript ideas in this file:
 *  - `export function` (visible to VS Code, which calls it by name)
 *  - `import * as vscode from "vscode"` (everything from a module under one name)
 *  - spreading an array into another: `push(...list)`
 *  - `void` and functions that return nothing
 */

import * as vscode from "vscode";
import { registerGraphCommands } from "./commands/graphCommands";
import { registerNoteCommands } from "./commands/noteCommands";
import { registerNoteViewCommands } from "./commands/noteViewCommands";
import { registerTagCommands } from "./commands/tagCommands";
import { registerTagViewCommands } from "./commands/tagViewCommands";
import { StoreFileWatcher } from "./fileWatcher";
import { GRAPH_VIEW_TYPE, GraphPanel, type PanelContext } from "./panels/GraphPanel";
import { TAG_GRAPH_VIEW_TYPE, TagGraphPanel } from "./panels/TagGraphPanel";
import { GraphsTree } from "./sidebar/GraphsTree";
import { NotesTree } from "./sidebar/NotesTree";
import { TagsTree } from "./sidebar/TagsTree";
import { StoreManager } from "./storeManager";

/**
 * Called by VS Code when the extension starts. `context` is VS Code's handle for us:
 * `context.subscriptions` (cleanup list) and `context.extensionUri` (where we are installed).
 */
export function activate(context: vscode.ExtensionContext): void {
  // An OutputChannel is a log panel (View > Output, choose "Mind Graph").
  const output = vscode.window.createOutputChannel("Mind Graph");
  output.appendLine("Mind Graph activated.");

  // The one object that owns the store folder and announces data changes.
  const manager = new StoreManager();

  // The sidebar list. `registerTreeDataProvider(viewId, provider)` connects our provider to the
  // view declared in package.json under contributes.views.
  const tree = new GraphsTree(manager);
  const treeRegistration = vscode.window.registerTreeDataProvider("mindGraph.graphs", tree);

  // The Tags tree, below Graphs (declared in package.json as "mindGraph.tags").
  const tagsTree = new TagsTree(manager);
  const tagsRegistration = vscode.window.registerTreeDataProvider("mindGraph.tags", tagsTree);

  // The Notes list, below Tags (declared in package.json as "mindGraph.notes").
  const notesTree = new NotesTree(manager);
  const notesRegistration = vscode.window.registerTreeDataProvider("mindGraph.notes", notesTree);

  // Watches the store folder for changes made by other programs and reloads (see fileWatcher.ts).
  const watcher = new StoreFileWatcher(manager, output);

  // `context.globalState` is a small key/value box VS Code keeps for us between sessions
  // (used to remember the graph chosen last).
  const panels: PanelContext = { extensionUri: context.extensionUri, manager, output, state: context.globalState };

  // Restore canvas tabs after VS Code restarts. A "serializer" is asked to rebuild a tab from
  // the state the page saved (`setState({graphId})`).
  const serializer = vscode.window.registerWebviewPanelSerializer(GRAPH_VIEW_TYPE, {
    deserializeWebviewPanel(panel: vscode.WebviewPanel, state: unknown): Promise<void> {
      return GraphPanel.restore(panels, panel, state);
    },
  });

  // Same for the tag graph tab. Its page keeps no state of its own, so there is nothing to read.
  const tagGraphSerializer = vscode.window.registerWebviewPanelSerializer(TAG_GRAPH_VIEW_TYPE, {
    async deserializeWebviewPanel(panel: vscode.WebviewPanel): Promise<void> {
      TagGraphPanel.restore(panels, panel);
    },
  });

  // If the user edits the `mindGraph.storePath` setting by hand, switch stores.
  // `affectsConfiguration` asks "did this event change that setting?".
  const configListener = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("mindGraph.storePath")) {
      manager.reset();
    }
  });

  // Hand everything to VS Code for cleanup when the extension stops.
  context.subscriptions.push(
    output,
    manager,
    tree,
    treeRegistration,
    tagsTree,
    tagsRegistration,
    notesTree,
    notesRegistration,
    watcher,
    serializer,
    tagGraphSerializer,
    configListener,
    ...registerGraphCommands({ manager, output, panels, tree }),
    ...registerNoteCommands({ manager, output, panels }),
    ...registerNoteViewCommands({ output, panels }),
    ...registerTagCommands({ manager, output }),
    ...registerTagViewCommands({ output, panels }),
  );
}

/**
 * Called by VS Code when it shuts the extension down. Our disposables already clean up: this
 * includes the file watcher (it closes its `fs.watch` handle and its timer in `dispose`).
 */
export function deactivate(): void {
  // Nothing extra to do: everything is in context.subscriptions.
}
