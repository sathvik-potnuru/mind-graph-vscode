/**
 * tagPicker.ts: the multi-select popup for choosing a note's tags, where typing a name that does
 * not exist offers to create it.
 *
 * Where it sits: the extension side (`src/extension/`). Split out of pickers.ts because it is
 * the one popup that needs the "remote control" version of QuickPick. Called by
 * commands/noteCommands.ts, as the second question of "Add Selection to Graph" and "New Note".
 * Talks to: src/core/store.ts (the existing tags), src/core/tagGraph.ts (`tagKey`, name check).
 *
 * WHAT THE USER SEES: every existing tag with a checkbox. A tag that sits under others shows
 * them in grey ("under python, concurrency"). Typing filters the list; when the text is not
 * the exact name of a tag, an extra row `Create tag "text"` appears at the end. Checking that row
 * (or pressing Enter while it is highlighted) adds the new tag to the choice. Enter confirms.
 *
 * NOTHING IS SAVED HERE. The popup returns tag NAMES. A name that is not a tag yet is created
 * by `store.createNote`, which creates unknown tags together with the note. So pressing Escape
 * later in the wizard leaves no stray tags behind.
 *
 * TypeScript ideas in this file:
 *  - `interface X extends Y` for a list row with extra fields
 *  - `new Promise<T>((resolve) => ...)`: turning "events that happen later" into one value you
 *    can `await`. We call `resolve(value)` when the user is done.
 *  - closures: functions defined inside another function that keep using its variables
 *  - `Set` and `Date.now()`
 *
 * VS Code ideas in this file:
 *  - `window.createQuickPick()`: unlike `showQuickPick` (give a list, wait for one answer), this
 *    returns an OBJECT you control: you can change `items` whenever the typed text changes, read
 *    what is checked, and react to events (`onDidChangeValue` = text typed, `onDidChangeSelection`
 *    = a checkbox changed, `onDidAccept` = Enter, `onDidHide` = closed).
 *  - `canSelectMany = true` makes every row a checkbox.
 *  - `alwaysShow: true` on a row keeps it visible while the typed text filters the others out.
 *  - `selectedItems`: the checked rows. Setting `items` again forgets the checks, so after every
 *    rebuild we set `selectedItems` again.
 *  - `dispose()`: frees the popup's resources; always call it when done.
 */

import * as vscode from "vscode";
import type { MindStore } from "../core/store";
import { tagKey, validateTagName } from "../core/tagGraph";

/** A row in the tag list. */
interface TagItem extends vscode.QuickPickItem {
  /** The tag's name (for the "Create" row: the text that would become the name). */
  tagName: string;
  /** True for the `Create tag "…"` row. */
  isCreate: boolean;
}

/** After a rebuild, the popup may report an empty selection for a moment; see `onSelection`. */
const SETTLE_MILLISECONDS = 150;

/**
 * Shows the tag list. `preselected` tags start checked (names that are not tags yet are
 * treated as new tags). Returns the chosen names, an empty list for "no tags", or
 * undefined when the user pressed Escape.
 */
export function pickTags(store: MindStore, preselected: string[] = []): Promise<string[] | undefined> {
  // `new Promise` hands us `resolve`. The popup lives on after this function returns; when the
  // user finishes, we call `resolve(answer)` and the caller's `await` continues.
  return new Promise<string[] | undefined>((resolve) => {
    const quickPick = vscode.window.createQuickPick<TagItem>();
    quickPick.title = "Tags";
    quickPick.placeholder = "Check tags · type to search, or type a new tag name · Enter to confirm";
    quickPick.canSelectMany = true;

    // The rows for tags that exist. They are created ONCE and reused, so a rebuilt list contains
    // the very same row objects (which keeps their checkboxes steadier).
    const existingItems: TagItem[] = store.listTags().map((tag) => ({
      label: tag.name,
      description: tag.parents.length > 0 ? `under ${tag.parents.join(", ")}` : undefined,
      tagName: tag.name,
      isCreate: false,
    }));
    const knownKeys = new Set<string>(existingItems.map((item) => tagKey(item.tagName)));

    // Rows for tags the user chose to create during this popup (they are not saved yet).
    const newItems: TagItem[] = [];
    // Which tags are checked, by tagKey (lower case). `checked` is our own record, because the
    // popup forgets its checks whenever the list is rebuilt.
    let checked = new Set<string>();
    let lastRebuild = 0;

    function addNewTag(name: string): void {
      const key = tagKey(name);
      if (knownKeys.has(key)) return;
      knownKeys.add(key);
      newItems.push({ label: name.trim(), description: "new tag", tagName: name.trim(), isCreate: false });
    }

    for (const name of preselected) {
      if (validateTagName(name) === undefined) {
        addNewTag(name); // does nothing for a tag that already exists
        checked.add(tagKey(name));
      }
    }

    /** The `Create tag "text"` row, or undefined when the typed text is empty, invalid or taken. */
    function createRow(text: string): TagItem | undefined {
      const name = text.trim();
      if (name === "" || validateTagName(name) !== undefined || knownKeys.has(tagKey(name))) return undefined;
      return { label: `$(add) Create tag "${name}"`, tagName: name, isCreate: true, alwaysShow: true };
    }

    /** Rebuilds the list for the text typed so far, then ticks the rows that were checked. */
    function rebuild(): void {
      const items: TagItem[] = [...existingItems, ...newItems];
      const create = createRow(quickPick.value);
      if (create) items.push(create); // last, so Enter does not create by accident while searching
      lastRebuild = Date.now();
      quickPick.items = items;
      quickPick.selectedItems = items.filter((item) => !item.isCreate && checked.has(tagKey(item.tagName)));
    }

    /** A checkbox changed. Record what is checked; a checked "Create" row becomes a real new row. */
    function onSelection(selection: readonly TagItem[]): void {
      // Right after a rebuild the popup can briefly say "nothing is checked". Believing it would
      // wipe our record, so an empty report inside that moment is ignored.
      const justRebuilt = Date.now() - lastRebuild < SETTLE_MILLISECONDS;
      if (selection.length === 0 && justRebuilt && checked.size > 0) return;

      const next = new Set<string>();
      let createdOne = false;
      for (const item of selection) {
        if (item.isCreate) {
          addNewTag(item.tagName);
          createdOne = true;
        }
        next.add(tagKey(item.tagName));
      }
      checked = next;
      if (createdOne) rebuild(); // show the new tag as an ordinary checked row
    }

    /** The names to return: checked tags in list order, plus the highlighted "Create" row if any. */
    function chosenNames(): string[] {
      const names: string[] = [];
      for (const item of [...existingItems, ...newItems]) {
        if (checked.has(tagKey(item.tagName))) names.push(item.tagName);
      }
      // Enter while the "Create" row is highlighted (typed a new name, nothing else to pick) means yes.
      const active = quickPick.activeItems.find((item) => item.isCreate);
      if (active && !names.some((name) => tagKey(name) === tagKey(active.tagName))) {
        names.push(active.tagName);
      }
      return names;
    }

    quickPick.onDidChangeValue(() => rebuild());
    quickPick.onDidChangeSelection((selection) => onSelection(selection));
    quickPick.onDidAccept(() => {
      resolve(chosenNames());
      quickPick.hide();
    });
    // Closing without Enter (Escape, or clicking elsewhere) means "cancel the whole wizard".
    // If Enter came first, `resolve` was already called and this second call changes nothing.
    quickPick.onDidHide(() => {
      resolve(undefined);
      quickPick.dispose();
    });

    rebuild();
    quickPick.show();
  });
}
