/**
 * NotesTree.ts: the "Notes" list in the Mind Graph sidebar, below Tags: every note, newest first.
 *
 * Where it sits: the extension side (`src/extension/sidebar/`). VS Code draws the list; we only say
 * WHAT is in it. Declared in package.json under contributes.views ("mindGraph.notes"); its buttons
 * (Find Note, Refresh) and right-click menu are in contributes.menus.
 * Talks to: storeManager.ts (data + "something changed" events), sidebar/TagsTree.ts (`NoteTreeItem`,
 * the row class that the note commands already know how to read), src/core/noteQueries.ts.
 * The commands that run from its menu are in commands/noteViewCommands.ts.
 *
 * ONE ROW = ONE NOTE.
 *  - label: the title; description (grey text): the tags;
 *  - tooltip (hover): the first few lines of the note and "In graphs: ...";
 *  - icon: `note`, or `code` for a note captured from code (one that has a `source`);
 *  - click: opens the note's `.md` file (the `mindGraph.openNoteFile` command, same as in the Tags tree).
 *
 * This list is flat (no children), so `getChildren` only has a top level. Like the other trees it
 * redraws itself whenever `manager.onDidChangeData` fires.
 *
 * TypeScript ideas in this file:
 *  - `class X extends Y`: a row class that REUSES NoteTreeItem and changes how it looks. Because it
 *    still is a NoteTreeItem, `instanceof NoteTreeItem` (used by the commands) accepts it
 *  - `Map<string, string[]>` to look up "which graphs is this note in" quickly
 *  - `implements` (promising a class has everything an interface requires)
 */

import * as vscode from "vscode";
import type { Graph, Note } from "../../core/types";
import type { StoreManager } from "../storeManager";
import { NoteTreeItem } from "./TagsTree";

/** How many lines of the note body the hover text shows. */
const TOOLTIP_LINES = 6;

/** For each note id, the names of the graphs it is placed in. One pass over all graphs. */
function graphNamesByNote(graphs: Graph[]): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const graph of graphs) {
    for (const placement of graph.placements) {
      const names = result.get(placement.noteId) ?? [];
      names.push(graph.name);
      result.set(placement.noteId, names);
    }
  }
  return result;
}

/** The hover text: the first few lines of the body, then the graphs the note is in. */
function tooltipFor(note: Note, graphNames: string[]): string {
  const lines = note.body.split("\n").filter((line) => line.trim() !== "");
  const preview = lines.slice(0, TOOLTIP_LINES).join("\n");
  const where = graphNames.length > 0 ? `In graphs: ${graphNames.join(", ")}` : "In graphs: none yet";
  return preview === "" ? `${note.title}\n\n${where}` : `${preview}\n\n${where}`;
}

/** A row of the Notes list. */
export class NotesViewItem extends NoteTreeItem {
  constructor(note: Note, graphNames: string[]) {
    // The id must be unique in THIS view; `notes:` keeps it apart from the rows in the Tags tree.
    super({ kind: "note", id: `notes:${note.id}`, note, underTag: "" });
    this.description = note.tags.join(", ");
    this.iconPath = new vscode.ThemeIcon(note.source ? "code" : "note");
    this.tooltip = tooltipFor(note, graphNames);
    // contextValue stays "note" (set by NoteTreeItem); package.json menus also check `view == mindGraph.notes`.
  }
}

/** The tree's data source. */
export class NotesTree implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  /** VS Code subscribes to this. Firing it makes VS Code call getChildren again. */
  readonly onDidChangeTreeData: vscode.Event<void> = this.changeEmitter.event;

  private readonly subscription: vscode.Disposable;

  constructor(private readonly manager: StoreManager) {
    this.subscription = manager.onDidChangeData(() => this.refresh());
  }

  /** Asks VS Code to redraw the list. */
  refresh(): void {
    this.changeEmitter.fire();
  }

  /** How one row looks. Our rows already are TreeItems, so we return them unchanged. */
  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  /** The rows: every note, newest first. A note row has no children. */
  async getChildren(parent?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
    if (parent) return [];
    try {
      const store = await this.manager.getStore();
      const notes = store.listNotes(); // already newest first
      if (notes.length === 0) {
        return [this.messageItem("No notes yet. Double-click a canvas to make one.")];
      }
      const graphNames = graphNamesByNote(store.listGraphs());
      return notes.map((note) => new NotesViewItem(note, graphNames.get(note.id) ?? []));
    } catch {
      // The user declined to choose a folder. A hint row instead of an error popup on every redraw.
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
    item.contextValue = "message"; // not "note", so the note menus do not appear
    return item;
  }
}
