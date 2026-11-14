/**
 * tagCommands.ts: the commands that manage tags: new, new child, rename, colour, add or remove a
 * parent, delete.
 *
 * Where it sits: the extension side (`src/extension/commands/`). Names, titles and where they
 * appear (Tags view buttons, right-click menu, palette) are declared in package.json. The
 * commands about SHOWING things (Show Notes in Tag, canvas filter, Edit Tags, tag graph) are in
 * tagViewCommands.ts to keep both files short.
 * Talks to: storeManager.ts (data, write queue), tagResolve.ts (tree row OR picker), runAction.ts
 * (error handling), and from src/core: tagGraph.ts (name check), tagColors.ts, tagHelpers.ts.
 * All real changes go through MindStore (`createTag`, `renameTag`, ...), which enforces the rules
 * of DESIGN.md section 6 (no cycles, no duplicate names); a broken rule arrives as a friendly
 * MindGraphError that `runAction` shows in a popup.
 *
 * EVERY COMMAND HAS TWO ENTRANCES: a right-click on a tag (VS Code passes the tree row) or the
 * Command Palette (no argument, so we ask with a list first). See tagResolve.ts.
 *
 * CANCEL RULE (same as pickers.ts): Escape at any question stops the command; nothing has been
 * changed yet because we only write after the last answer.
 *
 * TypeScript ideas in this file:
 *  - a small `interface` for a QuickPick row that carries our own data
 *  - a union type for the colour choice (`"preset" | "custom" | "none"`)
 *  - `string | undefined` answers and early `return` on cancel
 *  - `void promise` (start something and deliberately not wait for it)
 *
 * VS Code ideas in this file:
 *  - `window.showInputBox({ value, validateInput })`: a question with a prefilled answer and a
 *    check on every keystroke.
 *  - `window.showQuickPick(items, { canPickMany: true })`: a list with checkboxes; Enter with
 *    nothing ticked returns an empty list.
 *  - `QuickPickItemKind.Separator`: a thin heading line inside a list.
 *  - `window.showWarningMessage(text, { modal: true }, "Button")`: a blocking confirmation.
 */

import * as vscode from "vscode";
import type { MindStore } from "../../core/store";
import { COLOR_PRESETS, normalizeHexColor, validateHexColor } from "../../core/tagColors";
import { findTag, getChildren, sameTagName, validateTagName } from "../../core/tagGraph";
import { candidateParents, deleteTagMessage } from "../../core/tagHelpers";
import type { Tag } from "../../core/types";
import { runAction } from "../runAction";
import type { StoreManager } from "../storeManager";
import { pickOneTag, resolveTag } from "./tagResolve";

/** Everything the tag commands need. */
export interface TagCommandDeps {
  manager: StoreManager;
  output: vscode.OutputChannel;
}

/**
 * Asks for a tag name. `ownName` is the tag being renamed (it may keep its own name, which makes a
 * change of letter case possible). Returns undefined on Escape.
 */
async function askTagName(store: MindStore, title: string, prompt: string, ownName?: string): Promise<string | undefined> {
  const answer = await vscode.window.showInputBox({
    title,
    prompt,
    value: ownName, // prefilled when renaming
    validateInput: (value) => {
      const problem = validateTagName(value);
      if (problem) return problem;
      const existing = findTag(store.listTags(), value);
      if (existing && !(ownName !== undefined && sameTagName(ownName, value))) {
        return `A tag called "${existing.name}" already exists.`;
      }
      return undefined;
    },
  });
  return answer?.trim();
}

/** Optional second question of "New Tag": which tags it goes under. Undefined = Escape. */
async function askParents(store: MindStore, newName: string): Promise<string[] | undefined> {
  const tags = store.listTags();
  if (tags.length === 0) return [];
  const items = tags.map((tag) => ({
    label: tag.name,
    description: tag.parents.length > 0 ? `under ${tag.parents.join(", ")}` : undefined,
  }));
  const picked = await vscode.window.showQuickPick(items, {
    title: `Parents of "${newName}" (optional)`,
    placeHolder: "Tick the tags it belongs under, then press Enter. Press Enter with nothing ticked to skip.",
    canPickMany: true,
  });
  return picked?.map((item) => item.label);
}

/** One row of the colour list. */
interface ColorChoice extends vscode.QuickPickItem {
  action: "preset" | "custom" | "none";
  hex?: string;
}

/** Asks for a colour. Returns a "#rrggbb" text, `null` for "no colour", or undefined on Escape. */
async function askColor(tag: Tag): Promise<string | null | undefined> {
  const items: ColorChoice[] = [];
  for (const preset of COLOR_PRESETS) {
    items.push({ label: `$(circle-filled) ${preset.name}`, description: preset.hex, action: "preset", hex: preset.hex });
  }
  items.push({ label: "", kind: vscode.QuickPickItemKind.Separator, action: "none" });
  items.push({ label: "$(edit) Custom hex…", description: "type #rgb or #rrggbb", action: "custom" });
  items.push({ label: "$(circle-slash) No colour", action: "none" });

  const picked = await vscode.window.showQuickPick(items, {
    title: `Colour of "${tag.name}"` + (tag.color ? ` (now ${tag.color})` : ""),
    placeHolder: "Choose a colour",
  });
  if (!picked) return undefined;
  if (picked.action === "none") return null;
  if (picked.action === "preset" && picked.hex) return picked.hex;

  const typed = await vscode.window.showInputBox({
    title: `Custom colour for "${tag.name}"`,
    prompt: "A hex colour such as #4f9dde or #49d",
    value: tag.color,
    validateInput: (value) => validateHexColor(value),
  });
  return typed === undefined ? undefined : normalizeHexColor(typed);
}

/** Registers every command in this file. Returns the Disposables for context.subscriptions. */
export function registerTagCommands(deps: TagCommandDeps): vscode.Disposable[] {
  const { manager, output } = deps;
  const register = (id: string, run: (item?: unknown) => Promise<void>): vscode.Disposable =>
    vscode.commands.registerCommand(id, (item?: unknown) => runAction(output, () => run(item)));

  const newTag = register("mindGraph.newTag", async () => {
    const store = await manager.getStore();
    const name = await askTagName(store, "New tag", "Name of the new tag");
    if (name === undefined) return;
    const parents = await askParents(store, name);
    if (parents === undefined) return;
    await manager.runExclusive(() => store.createTag(name, parents));
    manager.dataChanged();
  });

  const newChildTag = register("mindGraph.newChildTag", async (item) => {
    const store = await manager.getStore();
    const parent = await resolveTag(store, item, "New child tag: which parent?");
    if (!parent) return;
    const name = await askTagName(store, "New child tag", `Name of the new tag under "${parent.name}"`);
    if (name === undefined) return;
    await manager.runExclusive(() => store.createTag(name, [parent.name]));
    manager.dataChanged();
  });

  const renameTag = register("mindGraph.renameTag", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Rename which tag?");
    if (!tag) return;
    const name = await askTagName(store, "Rename tag", `New name for "${tag.name}". Notes and sub-tags are updated too.`, tag.name);
    if (name === undefined || name === tag.name) return;
    await manager.runExclusive(() => store.renameTag(tag.name, name));
    manager.dataChanged();
  });

  const setTagColor = register("mindGraph.setTagColor", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Set the colour of which tag?");
    if (!tag) return;
    const color = await askColor(tag);
    if (color === undefined) return;
    await manager.runExclusive(() => store.setTagColor(tag.name, color === null ? undefined : color));
    manager.dataChanged();
  });

  const addTagParent = register("mindGraph.addTagParent", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Add a parent to which tag?");
    if (!tag) return;
    const candidates = candidateParents(store.listTags(), tag.name);
    const parent = await pickOneTag(store, {
      title: `Add a parent to "${tag.name}"`,
      // Explain the missing ones: people wonder why a tag they know is not listed.
      placeholder: "Not listed: this tag itself, its current parents, and any tag below it (that would make a loop)",
      tags: candidates,
      emptyMessage: `There is no tag that can become a parent of "${tag.name}".`,
    });
    if (!parent) return;
    await manager.runExclusive(() => store.addTagParent(tag.name, parent.name));
    manager.dataChanged();
  });

  const removeTagParent = register("mindGraph.removeTagParent", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Remove a parent from which tag?");
    if (!tag) return;
    const parents: Tag[] = [];
    for (const name of tag.parents) {
      const parent = findTag(store.listTags(), name);
      if (parent) parents.push(parent);
    }
    const parent = await pickOneTag(store, {
      title: `Remove a parent of "${tag.name}"`,
      placeholder: "Choose the parent to remove (the tag itself stays)",
      tags: parents,
      emptyMessage: `"${tag.name}" has no parents.`,
    });
    if (!parent) return;
    await manager.runExclusive(() => store.removeTagParent(tag.name, parent.name));
    manager.dataChanged();
  });

  const deleteTag = register("mindGraph.deleteTag", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Delete which tag?");
    if (!tag) return;
    const noteCount = store.countNotesWithTag(tag.name, false); // notes that carry THIS tag
    const childCount = getChildren(store.listTags(), tag.name).length;
    const deleteButton = "Delete";
    const answer = await vscode.window.showWarningMessage(
      deleteTagMessage(tag.name, noteCount, childCount, tag.parents.length > 0),
      { modal: true },
      deleteButton,
    );
    if (answer !== deleteButton) return;
    await manager.runExclusive(() => store.deleteTag(tag.name));
    manager.dataChanged();
  });

  return [newTag, newChildTag, renameTag, setTagColor, addTagParent, removeTagParent, deleteTag];
}
