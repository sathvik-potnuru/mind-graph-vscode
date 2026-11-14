/**
 * GraphsTree.ts: the "Graphs" list in the Mind Graph sidebar.
 *
 * Where it sits: the extension side (`src/extension/sidebar/`). VS Code draws the list; we
 * only say WHAT is in it.
 * Talks to: storeManager.ts (to read graphs and to learn when data changed), and the
 * `mindGraph.openGraph` command (registered in commands/graphCommands.ts) which runs on click.
 * Declared in package.json under contributes.views ("mindGraph.graphs").
 *
 * How a tree view works in VS Code: you write a TreeDataProvider with two jobs:
 *  - getChildren(parent): "which items are under this one?" (no parent = the top level)
 *  - getTreeItem(element): "how should this item look?" (label, icon, description, click action)
 * When your data changes you fire `onDidChangeTreeData` and VS Code asks again.
 *
 * TypeScript ideas in this file:
 *  - `class X extends Y` (a TreeItem with extra properties)
 *  - `implements` (promising a class has everything an interface requires)
 *  - `readonly` properties
 *  - `T | undefined` and checking `instanceof`
 *  - `async` methods returning Promise
 *  - generics in `TreeDataProvider<GraphTreeItem>` (read: "a provider of GraphTreeItem items")
 */

import * as vscode from "vscode";
import type { Graph, Id } from "../../core/types";
import type { StoreManager } from "../storeManager";

/** One row in the Graphs list. Remembers which graph it stands for. */
export class GraphTreeItem extends vscode.TreeItem {
  readonly graphId: Id;

  constructor(graph: Graph) {
    // `super(label, collapsibleState)` sets up the TreeItem. "None" = no children, no arrow.
    super(graph.name, vscode.TreeItemCollapsibleState.None);
    this.graphId = graph.id;
    // Shown in grey after the label, e.g. "3 notes".
    this.description = graph.placements.length === 1 ? "1 note" : `${graph.placements.length} notes`;
    // A "codicon" is one of VS Code's built-in icons. See the list at https://code.visualstudio.com/api/references/icons-in-labels
    this.iconPath = new vscode.ThemeIcon("type-hierarchy");
    // package.json menus use this text in `when` clauses: "viewItem == graph".
    this.contextValue = "graph";
    this.tooltip = `Open the graph "${graph.name}"`;
    // What happens on click: run this command with these arguments.
    this.command = { command: "mindGraph.openGraph", title: "Open Graph", arguments: [this] };
  }
}

/** The tree's data source. */
export class GraphsTree implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  /** VS Code subscribes to this. Firing it makes VS Code call getChildren again. */
  readonly onDidChangeTreeData: vscode.Event<void> = this.changeEmitter.event;

  private readonly subscription: vscode.Disposable;

  constructor(private readonly manager: StoreManager) {
    // Refresh whenever any data changes anywhere (a rename, a new note in a canvas, ...).
    this.subscription = manager.onDidChangeData(() => this.refresh());
  }

  /** Asks VS Code to redraw the list. */
  refresh(): void {
    this.changeEmitter.fire();
  }

  /** How one row looks. Our items already are TreeItems, so we return them unchanged. */
  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  /** The rows of the list. We only have one level, so `parent` is ignored. */
  async getChildren(parent?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
    if (parent) return [];
    try {
      const store = await this.manager.getStore();
      const graphs = store.listGraphs();
      if (graphs.length === 0) {
        return [this.messageItem("No graphs yet. Use the + button above.")];
      }
      return graphs.map((graph) => new GraphTreeItem(graph));
    } catch {
      // The user declined to choose a folder (or it cannot be opened). Show a clickable hint
      // instead of an error popup every time the sidebar redraws.
      const item = this.messageItem("Choose where to keep your notes…");
      item.command = { command: "mindGraph.changeStoreFolder", title: "Change Store Folder" };
      return [item];
    }
  }

  /** Part of vscode.Disposable. */
  dispose(): void {
    this.subscription.dispose();
    this.changeEmitter.dispose();
  }

  private messageItem(text: string): vscode.TreeItem {
    const item = new vscode.TreeItem(text, vscode.TreeItemCollapsibleState.None);
    item.contextValue = "message"; // not "graph", so the rename/delete menu does not appear
    return item;
  }
}
