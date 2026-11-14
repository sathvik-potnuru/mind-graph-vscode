/**
 * graphCommands.ts: the commands for managing graphs: new, open, rename, delete (plus
 * "Change Store Folder" and "Refresh").
 *
 * Where it sits: the extension side (`src/extension/commands/`). A "command" is a named action
 * that VS Code can run from the Command Palette (Ctrl+Shift+P), a button, a menu or a click.
 * Talks to: storeManager.ts (data), sidebar/GraphsTree.ts (the item type), panels/GraphPanel.ts
 * (opening canvases), runAction.ts (error handling). The command names and where they appear
 * are declared in package.json (contributes.commands and contributes.menus).
 *
 * Commands that act on a graph accept an optional "argument": when you right-click a graph
 * in the sidebar VS Code passes that tree item. When you run the same command from the
 * Command Palette there is no argument, so we show a QuickPick (a searchable list) instead.
 *
 * TypeScript ideas in this file:
 *  - function parameters that may be missing: `item?: GraphTreeItem`
 *  - `async` / `await`
 *  - returning `undefined` for "nothing chosen"
 *  - callbacks (arrow functions) passed to registerCommand
 *  - `interface` for a bundle of dependencies
 *
 * VS Code ideas in this file:
 *  - `commands.registerCommand(id, callback)`: connects a command id to our code.
 *  - `window.showInputBox`: a one-line text prompt (with optional validation).
 *  - `window.showQuickPick`: a pick-from-a-list prompt.
 *  - `window.showWarningMessage(..., {modal: true}, "Button")`: a confirmation dialog.
 */

import * as vscode from "vscode";
import type { MindStore } from "../../core/store";
import type { Graph } from "../../core/types";
import { GraphPanel, type PanelContext } from "../panels/GraphPanel";
import { runAction } from "../runAction";
import { GraphTreeItem, type GraphsTree } from "../sidebar/GraphsTree";
import type { StoreManager } from "../storeManager";

/** Everything the commands need. Passed in once so this file has no global variables. */
export interface CommandDeps {
  manager: StoreManager;
  output: vscode.OutputChannel;
  panels: PanelContext;
  tree: GraphsTree;
}

/** Finds the graph the command is about: the clicked tree item, or a graph chosen from a list. */
async function resolveGraph(store: MindStore, item: GraphTreeItem | undefined, placeholder: string): Promise<Graph | undefined> {
  if (item instanceof GraphTreeItem) {
    return store.getGraph(item.graphId);
  }
  const graphs = store.listGraphs();
  if (graphs.length === 0) {
    void vscode.window.showInformationMessage("There are no graphs yet. Create one with “Mind Graph: New Graph”.");
    return undefined;
  }
  // QuickPick items are objects with a `label`; we add our own `graph` field to know which was picked.
  const choices = graphs.map((graph) => ({
    label: graph.name,
    description: `${graph.placements.length} notes`,
    graph,
  }));
  const picked = await vscode.window.showQuickPick(choices, { placeHolder: placeholder });
  return picked?.graph; // `?.` = "if picked exists, read .graph; otherwise undefined"
}

/** Registers every command in this file. Returns the Disposables for context.subscriptions. */
export function registerGraphCommands(deps: CommandDeps): vscode.Disposable[] {
  const { manager, output, panels, tree } = deps;

  const newGraph = vscode.commands.registerCommand("mindGraph.newGraph", () =>
    runAction(output, async () => {
      const store = await manager.getStore();
      const name = await vscode.window.showInputBox({
        title: "New graph",
        prompt: "Name of the new graph",
        placeHolder: "e.g. Auth flow",
        // validateInput runs on every keystroke; returning text shows it as an error.
        validateInput: (value) => (value.trim() === "" ? "Please type a name." : undefined),
      });
      if (name === undefined) return; // pressed Escape
      const graph = await store.createGraph(name);
      manager.dataChanged();
      await GraphPanel.open(panels, graph.id);
    }),
  );

  const openGraph = vscode.commands.registerCommand("mindGraph.openGraph", (item?: GraphTreeItem) =>
    runAction(output, async () => {
      const store = await manager.getStore();
      const graph = await resolveGraph(store, item, "Which graph do you want to open?");
      if (graph) await GraphPanel.open(panels, graph.id);
    }),
  );

  const renameGraph = vscode.commands.registerCommand("mindGraph.renameGraph", (item?: GraphTreeItem) =>
    runAction(output, async () => {
      const store = await manager.getStore();
      const graph = await resolveGraph(store, item, "Which graph do you want to rename?");
      if (!graph) return;
      const name = await vscode.window.showInputBox({
        title: "Rename graph",
        prompt: `New name for “${graph.name}”`,
        value: graph.name, // prefilled
        validateInput: (value) => (value.trim() === "" ? "Please type a name." : undefined),
      });
      if (name === undefined) return;
      await store.renameGraph(graph.id, name);
      manager.dataChanged(); // the tree and the canvas tab title update
    }),
  );

  const deleteGraph = vscode.commands.registerCommand("mindGraph.deleteGraph", (item?: GraphTreeItem) =>
    runAction(output, async () => {
      const store = await manager.getStore();
      const graph = await resolveGraph(store, item, "Which graph do you want to delete?");
      if (!graph) return;
      const deleteButton = "Delete";
      const answer = await vscode.window.showWarningMessage(
        `Delete graph “${graph.name}”? Its notes are kept.`,
        { modal: true },
        deleteButton,
      );
      if (answer !== deleteButton) return;
      await store.deleteGraph(graph.id);
      manager.dataChanged(); // open canvases of this graph close themselves
    }),
  );

  const changeStoreFolder = vscode.commands.registerCommand("mindGraph.changeStoreFolder", () =>
    runAction(output, () => manager.changeStoreFolder()),
  );

  const refresh = vscode.commands.registerCommand("mindGraph.refresh", () =>
    runAction(output, async () => {
      // Re-read the files from disk (useful after editing them outside VS Code), then redraw.
      const store = await manager.getStore();
      await store.reload();
      manager.dataChanged();
      tree.refresh();
    }),
  );

  return [newGraph, openGraph, renameGraph, deleteGraph, changeStoreFolder, refresh];
}
