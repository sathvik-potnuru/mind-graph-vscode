/**
 * TagsTree.ts: the "Tags" tree in the Mind Graph sidebar, below the Graphs list.
 *
 * Where it sits: the extension side (`src/extension/sidebar/`). VS Code draws the tree; we only
 * say WHAT is in it. The shape of the tree (which rows are under which) is worked out by pure,
 * tested functions in src/core/tagTree.ts; this file wraps each row in a VS Code TreeItem.
 * Talks to: storeManager.ts (data + "something changed" events), src/core/tagTree.ts, and two
 * commands that run on click: `mindGraph.openNoteFile` (commands/tagViewCommands.ts). The view is
 * declared in package.json under contributes.views ("mindGraph.tags"); its buttons and right-click
 * menu are in contributes.menus.
 *
 * A TREE DATA PROVIDER IN FIVE LINES. VS Code calls `getChildren(parent)` ("what is under this
 * row?": no parent = the top level) and `getTreeItem(row)` ("how does this row look?"). We never
 * draw anything ourselves. When the data changes we fire `onDidChangeTreeData` and VS Code asks
 * again for the rows it is showing.
 *
 * WHY EVERY ROW NEEDS A UNIQUE `id`. VS Code remembers which rows are expanded by their `id`. A tag
 * with two parents shows up in two places, so the tag NAME is not unique. The id is built from the
 * whole PATH (`tag:programming/python/async`; notes: `note:programming/python/<noteId>`), so each
 * place has its own id and expanding one copy does not expand the other. Without an id VS Code
 * uses the label, and two rows with the same label would break expand state and selection.
 *
 * WHY NO TAG COLOURS HERE. A tree icon is a `ThemeIcon`, which can only be tinted with a colour
 * NAME from the active theme (ThemeColor), not with an arbitrary "#4f9dde". So the tree shows every
 * tag with the same `tag` icon; colours appear on the canvas chips and in the tag graph.
 *
 * TypeScript ideas in this file:
 *  - `class X extends vscode.TreeItem` with extra fields (so commands know which tag/note a row is)
 *  - `implements` (promise to have the methods the interface needs)
 *  - a union of two row classes, and `instanceof` to tell them apart
 *  - `async` methods and `try / catch`
 */

import * as vscode from "vscode";
import { otherTagsText, tagTreeChildren, tagTreeRoots, type NoteEntry, type TagEntry } from "../../core/tagTree";
import type { Id } from "../../core/types";
import type { StoreManager } from "../storeManager";

/** "1 note" or "7 notes". */
function notesText(count: number): string {
  return count === 1 ? "1 note" : `${count} notes`;
}

/** A tag row. Remembers the tag's name and its path for the commands. */
export class TagTreeItem extends vscode.TreeItem {
  readonly tagName: string;
  readonly path: string[];

  constructor(entry: TagEntry) {
    super(
      entry.name,
      entry.hasChildren ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None,
    );
    this.tagName = entry.name;
    this.path = entry.path;
    this.id = entry.id; // unique per place in the tree (see the header)
    this.description = notesText(entry.count); // grey text after the label; counts sub-tags too
    this.iconPath = new vscode.ThemeIcon("tag");
    // package.json menus use this text in `when` clauses: "viewItem == tag".
    this.contextValue = "tag";
    const parents = entry.parents.length > 0 ? `Parents: ${entry.parents.join(", ")}` : "Top-level tag (no parents)";
    this.tooltip = `${entry.name}\n${parents}\n${notesText(entry.count)} (including sub-tags)`;
  }
}

/** A note row under a tag. Clicking it opens the note's file. */
export class NoteTreeItem extends vscode.TreeItem {
  readonly noteId: Id;

  constructor(entry: NoteEntry) {
    super(entry.note.title, vscode.TreeItemCollapsibleState.None);
    this.noteId = entry.note.id;
    this.id = entry.id;
    this.description = otherTagsText(entry.note, entry.underTag); // the note's OTHER tags
    this.iconPath = new vscode.ThemeIcon("note");
    this.contextValue = "note";
    this.tooltip = `${entry.note.title}\nTags: ${entry.note.tags.join(", ")}`;
    // What happens on click: run this command, handing it this row.
    this.command = { command: "mindGraph.openNoteFile", title: "Open Note", arguments: [this] };
  }
}

/** The tree's data source. */
export class TagsTree implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  /** VS Code subscribes to this. Firing it makes VS Code call getChildren again. */
  readonly onDidChangeTreeData: vscode.Event<void> = this.changeEmitter.event;

  private readonly subscription: vscode.Disposable;

  constructor(private readonly manager: StoreManager) {
    // Any data change (a tag renamed, a note retagged on a canvas...) redraws the tree.
    this.subscription = manager.onDidChangeData(() => this.refresh());
  }

  /** Asks VS Code to redraw the tree. */
  refresh(): void {
    this.changeEmitter.fire();
  }

  /** How one row looks. Our rows already are TreeItems, so we return them unchanged. */
  getTreeItem(element: vscode.TreeItem): vscode.TreeItem {
    return element;
  }

  /** The rows under `parent`, or the top level when `parent` is undefined. */
  async getChildren(parent?: vscode.TreeItem): Promise<vscode.TreeItem[]> {
    try {
      const store = await this.manager.getStore();
      const tags = store.listTags();
      const notes = store.listNotes();
      if (parent === undefined) {
        if (tags.length === 0) {
          return [this.messageItem("No tags yet. Use the + button above.")];
        }
        return tagTreeRoots(tags, notes).map((entry) => new TagTreeItem(entry));
      }
      if (!(parent instanceof TagTreeItem)) return []; // a note row has no children
      const result: vscode.TreeItem[] = [];
      for (const entry of tagTreeChildren(tags, notes, parent.path)) {
        result.push(entry.kind === "tag" ? new TagTreeItem(entry) : new NoteTreeItem(entry));
      }
      return result;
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
    item.contextValue = "message"; // not "tag", so the tag menus do not appear
    return item;
  }
}
