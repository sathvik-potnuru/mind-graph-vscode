/**
 * showNotesInTag.ts: the "Show Notes in Tag" command: list every note that has a tag OR any of its
 * sub-tags, then offer what to do with the one you pick.
 *
 * Where it sits: the extension side (`src/extension/commands/`). Registered by tagViewCommands.ts
 * as `mindGraph.showNotesInTag` (Tags tree right-click menu and Command Palette).
 * Talks to: pickers.ts (`pickNote`), pickNoteAction.ts (the second step), src/core/store.ts
 * (`notesWithTag`).
 *
 * THE TWO STEPS (DESIGN.md section 7):
 *  1. A list of the notes (title, its tags, first line of text). The popup's title says how many
 *     there are and that sub-tags are included.
 *  2. After picking a note, the action list (open in editor, place in the current graph, open a
 *     graph that contains it). That step is the same one "Find Note" uses, so it lives in
 *     pickNoteAction.ts and is only called from here.
 *
 * TypeScript ideas in this file: none beyond the basics (this file is now small): `async`
 * functions, an early `return` when the user cancels.
 *
 * VS Code ideas in this file: `window.showInformationMessage` for the "nothing found" case.
 */

import * as vscode from "vscode";
import type { MindStore } from "../../core/store";
import type { Tag } from "../../core/types";
import type { PanelContext } from "../panels/GraphPanel";
import { pickNote } from "../pickers";
import { pickNoteAction } from "../pickNoteAction";

/** "1 note" or "5 notes". */
function notesText(count: number): string {
  return count === 1 ? "1 note" : `${count} notes`;
}

/** Runs the whole command for `tag`. */
export async function showNotesInTag(panels: PanelContext, store: MindStore, tag: Tag): Promise<void> {
  const notes = store.notesWithTag(tag.name, true); // `true` = include sub-tags
  if (notes.length === 0) {
    void vscode.window.showInformationMessage(`No notes have the tag "${tag.name}" or any of its sub-tags.`);
    return;
  }
  // `pickNote` shows each note's title, tags and first line of text.
  const note = await pickNote(store, notes, "Pick a note (type to search)", `${notesText(notes.length)} in ${tag.name} (including sub-tags)`);
  if (!note) return;
  await pickNoteAction(panels, store, note);
}
