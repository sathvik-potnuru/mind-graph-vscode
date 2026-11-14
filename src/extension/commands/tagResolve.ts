/**
 * tagResolve.ts: "which tag (or note) is this command about?", for commands that can start from
 * the Tags sidebar OR from the Command Palette.
 *
 * Where it sits: the extension side (`src/extension/commands/`). Used by tagCommands.ts,
 * tagViewCommands.ts and showNotesInTag.ts.
 * Talks to: sidebar/TagsTree.ts (the row classes), pickers.ts (`pickNote`), src/core/store.ts.
 *
 * THE PATTERN. When you right-click a tag in the sidebar VS Code runs the command and passes the
 * clicked row as the first argument. When you run the same command from the palette there is no
 * argument. So every command calls `resolveTag(store, item, ...)`: if the argument is a tag row we
 * use it, otherwise we show a QuickPick (a searchable list) and ask.
 *
 * TypeScript ideas in this file:
 *  - a parameter typed `unknown` and then checked with `instanceof` (VS Code can pass us anything,
 *    so we do not just trust it)
 *  - optional fields in an options object
 *  - `Promise<Tag | undefined>`: "a tag, or nothing if the user cancelled"
 *
 * VS Code ideas in this file: `window.showQuickPick(items, options)` with `title` and
 * `placeHolder`, and `window.showInformationMessage` for "nothing to pick".
 */

import * as vscode from "vscode";
import type { MindStore } from "../../core/store";
import type { Note, Tag } from "../../core/types";
import { pickNote } from "../pickers";
import { NoteTreeItem, TagTreeItem } from "../sidebar/TagsTree";

/** One row of a tag list; remembers the tag it stands for. */
interface TagChoice extends vscode.QuickPickItem {
  tag: Tag;
}

/** Settings for `pickOneTag`. */
export interface PickTagOptions {
  title: string;
  placeholder: string;
  /** The tags to offer (default: every tag). */
  tags?: Tag[];
  /** Shown as a notification when there are no tags to offer. */
  emptyMessage?: string;
}

/** Shows a searchable list of tags. Returns the chosen tag, or undefined on Escape or an empty list. */
export async function pickOneTag(store: MindStore, options: PickTagOptions): Promise<Tag | undefined> {
  const tags = options.tags ?? store.listTags();
  if (tags.length === 0) {
    void vscode.window.showInformationMessage(options.emptyMessage ?? "There are no tags yet. Create one with “Mind Graph: New Tag”.");
    return undefined;
  }
  const choices: TagChoice[] = tags.map((tag) => ({
    label: tag.name,
    description: tag.parents.length > 0 ? `under ${tag.parents.join(", ")}` : "top level",
    tag,
  }));
  const picked = await vscode.window.showQuickPick(choices, {
    title: options.title,
    placeHolder: options.placeholder,
    matchOnDescription: true,
  });
  return picked?.tag;
}

/**
 * The tag a command is about: the clicked tree row if there is one, otherwise a tag chosen from a
 * list. The row's tag is looked up again in the store, in case it was renamed or deleted since the
 * tree was drawn (then the user gets a friendly message).
 */
export async function resolveTag(store: MindStore, item: unknown, title: string): Promise<Tag | undefined> {
  if (item instanceof TagTreeItem) {
    const tag = store.getTag(item.tagName);
    if (!tag) {
      void vscode.window.showInformationMessage(`The tag "${item.tagName}" no longer exists.`);
    }
    return tag;
  }
  return pickOneTag(store, { title, placeholder: "Choose a tag" });
}

/** The note a command is about: the clicked note row, otherwise one searched from all notes. */
export async function resolveNote(store: MindStore, item: unknown, placeholder: string): Promise<Note | undefined> {
  if (item instanceof NoteTreeItem) {
    const note = store.getNote(item.noteId);
    if (!note) {
      void vscode.window.showInformationMessage("That note no longer exists.");
    }
    return note;
  }
  const notes = store.listNotes();
  if (notes.length === 0) {
    void vscode.window.showInformationMessage("There are no notes yet.");
    return undefined;
  }
  return pickNote(store, notes, placeholder);
}
