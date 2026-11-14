/**
 * storeManager.ts: finds the store folder, opens ONE shared MindStore, and tells everyone
 * when the data changed.
 *
 * Where it sits: the extension side (`src/extension/`). It is the only place that creates a
 * MindStore. The Graphs tree, the commands and every canvas panel ask it for the store.
 * Talks to: src/core/store.ts (MindStore), src/core/errors.ts, the VS Code settings API.
 * Used by: extension.ts, sidebar/GraphsTree.ts, sidebar/NotesTree.ts, commands/*, panels/GraphPanel.ts, fileWatcher.ts.
 *
 * What it does:
 *  1. `getStore()` opens the store folder the first time it is needed (lazily), then reuses it.
 *  2. The folder comes from the setting `mindGraph.storePath`. If that is empty it uses
 *     ~/MindGraph when that folder already exists, otherwise it asks the user once.
 *  3. After ANY change to the data, code calls `dataChanged()`. That fires `onDidChangeData`, and
 *     everything that shows data (sidebar trees, open canvases) refreshes itself.
 *  4. It remembers WHEN we last wrote (`markWrite`, `isOwnWrite`) so fileWatcher.ts can tell our own
 *     file changes from changes made by other programs, and it announces each newly opened store
 *     (`onDidOpenStore`) so the watcher can start watching its folder.
 *  5. It owns the undo history (`history`, see undoHistory.ts), which is forgotten when the store changes.
 *
 * TypeScript ideas in this file:
 *  - classes with `private` fields and `readonly`
 *  - `Promise<T>` and async/await (a value that arrives later, such as the result of a dialog)
 *  - `T | undefined` (a value or "nothing") and checking for it
 *  - arrow functions as callbacks
 *  - a simple generic function (`runExclusive<T>`)
 *
 * VS Code ideas in this file:
 *  - `vscode.EventEmitter`: an object that lets us announce "something happened" so other
 *    code can subscribe. It must be disposed (cleaned up) when the extension stops.
 *  - `workspace.getConfiguration(...)`: reads and writes settings (settings.json).
 *  - `window.showInformationMessage(..., { modal: true })`: a popup that blocks until answered.
 *  - `window.showOpenDialog`: the operating system's "choose a folder" window.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";
import { MindGraphError } from "../core/errors";
import { MindStore } from "../core/store";
import { UndoHistory } from "./undoHistory";

/** The name of our setting without the prefix: the full name is "mindGraph.storePath". */
const SETTINGS_SECTION = "mindGraph";
const SETTINGS_KEY = "storePath";

/** Turns a leading "~" into the user's home folder: "~/MindGraph" -> "C:\Users\me\MindGraph". */
export function expandHome(folder: string): string {
  if (folder === "~") return os.homedir();
  if (folder.startsWith("~/") || folder.startsWith("~\\")) {
    return path.join(os.homedir(), folder.slice(2));
  }
  return folder;
}

/**
 * Changes to files that happen less than this many milliseconds after one of OUR writes are assumed
 * to be our own and do not make fileWatcher.ts reload.
 */
const OWN_WRITE_WINDOW_MS = 1000;

/** Owns the single MindStore for this VS Code window. */
export class StoreManager implements vscode.Disposable {
  // `Promise<MindStore> | undefined`: either we have started opening the store (and hold the
  // promise of the result), or we have not started yet. Keeping the PROMISE (not the store)
  // means two callers asking at the same moment share one open, and one dialog.
  private storePromise: Promise<MindStore> | undefined;

  // An EventEmitter is the "megaphone". `fire()` calls everyone who subscribed.
  private readonly changeEmitter = new vscode.EventEmitter<void>();

  /**
   * Subscribe with `manager.onDidChangeData(() => ...)`. It returns a Disposable; keep it in
   * `context.subscriptions` so the subscription ends when the extension stops.
   */
  readonly onDidChangeData: vscode.Event<void> = this.changeEmitter.event;

  // Announces "a store was just opened" (with the store). fileWatcher.ts listens to start watching.
  private readonly openEmitter = new vscode.EventEmitter<MindStore>();
  /** Fires each time a store folder has been opened (the first time, and again after a folder change). */
  readonly onDidOpenStore: vscode.Event<MindStore> = this.openEmitter.event;

  /** Undo and redo of layout and arrows, for every graph (see undoHistory.ts). */
  readonly history = new UndoHistory();

  // `Date.now()` of our latest write (milliseconds since 1970); 0 = we have not written yet.
  private lastWriteAt = 0;

  /** Remembers "we are writing files right now", so the file watcher ignores the changes this causes. */
  markWrite(): void {
    this.lastWriteAt = Date.now();
  }

  /** True when we wrote files very recently (so a file change seen now is most likely ours). */
  isOwnWrite(): boolean {
    return Date.now() - this.lastWriteAt < OWN_WRITE_WINDOW_MS;
  }

  /**
   * Announces that notes, graphs or tags changed. Every code path that changes data calls this, so
   * it also counts as "we wrote just now" (see markWrite).
   */
  dataChanged(): void {
    this.markWrite();
    this.changeEmitter.fire();
  }

  /**
   * Like dataChanged, but for changes that came from OUTSIDE (the file watcher): it does not mark a
   * write, otherwise a second outside change right after the first would be ignored as "ours".
   */
  externalChange(): void {
    this.changeEmitter.fire();
  }

  /**
   * Returns the shared store, opening it on first use. Throws a MindGraphError (friendly
   * message) if the user cancels the first-run question. A failed attempt is forgotten, so the
   * next call asks again.
   */
  getStore(): Promise<MindStore> {
    if (!this.storePromise) {
      const attempt = this.openStore();
      this.storePromise = attempt;
      // If opening failed, forget it so we can try again later. `.catch` runs on failure.
      attempt.catch(() => {
        if (this.storePromise === attempt) this.storePromise = undefined;
      });
    }
    return this.storePromise;
  }

  // The end of the "line" of exclusive jobs (see runExclusive).
  private lock: Promise<unknown> = Promise.resolve();

  /**
   * Runs `task` only after every earlier exclusive task has finished ("take a number and wait").
   * Without this, two quick messages (say, a resize and a move) could both start saving the same
   * graph file at once and the older version might land last. `<T>` is a generic: "whatever type
   * the task returns, this returns the same".
   */
  runExclusive<T>(task: () => Promise<T>, countsAsWrite = true): Promise<T> {
    // Mark before AND after: a slow task may write for a while, and the file changes it causes
    // must all fall inside the "own write" window. (The file watcher passes `false`: its reload
    // only READS, and marking would make it ignore the next real outside change.)
    const result = this.lock.then(async () => {
      if (countsAsWrite) this.markWrite();
      try {
        return await task();
      } finally {
        if (countsAsWrite) this.markWrite();
      }
    });
    // The next job waits for this one whether it succeeded or failed.
    this.lock = result.catch(() => undefined);
    return result;
  }

  /** Forgets the open store (it is re-opened on the next getStore) and refreshes every view. */
  reset(): void {
    this.storePromise = undefined;
    this.history.clear(); // layouts of the old store mean nothing in a new one
    this.dataChanged();
  }

  /**
   * Like getStore, but NEVER asks questions or opens anything: gives the store only if it is
   * already open (or opening), otherwise undefined. For code that runs on events we did not cause,
   * such as "any file was saved", where a first-run popup would be out of place.
   */
  peekStore(): Promise<MindStore> | undefined {
    return this.storePromise;
  }

  /** Lets the user pick another folder, saves it as the global setting and switches to it. */
  async changeStoreFolder(): Promise<void> {
    const folder = await this.askForFolder("Use this folder");
    if (!folder) return;
    await this.saveSetting(folder);
    // The configuration listener in extension.ts also calls reset(); calling it here too is harmless.
    this.reset();
  }

  /** Part of vscode.Disposable: called when the extension stops. */
  dispose(): void {
    this.changeEmitter.dispose();
    this.openEmitter.dispose();
  }

  // ---------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------

  private async openStore(): Promise<MindStore> {
    const folder = await this.resolveFolder();
    const store = await MindStore.open(folder);
    this.openEmitter.fire(store); // lets the file watcher start watching this folder
    return store;
  }

  /** Works out which folder to use, asking the user if there is no answer yet. */
  private async resolveFolder(): Promise<string> {
    // getConfiguration("mindGraph").get("storePath") reads the setting; "" if unset.
    const configured = vscode.workspace.getConfiguration(SETTINGS_SECTION).get<string>(SETTINGS_KEY, "").trim();
    if (configured !== "") return path.resolve(expandHome(configured));

    const defaultFolder = path.join(os.homedir(), "MindGraph");
    if (fs.existsSync(defaultFolder)) return defaultFolder; // used before: no need to ask again

    // First run: a modal popup (the user must answer before doing anything else).
    const useDefault = "Use ~/MindGraph";
    const choose = "Choose folder…";
    const answer = await vscode.window.showInformationMessage(
      "Where should Mind Graph keep your notes?",
      { modal: true, detail: "Notes are plain files in this folder. You can change it later with “Mind Graph: Change Store Folder”." },
      useDefault,
      choose,
    );
    if (answer === useDefault) {
      await this.saveSetting("~/MindGraph");
      return defaultFolder;
    }
    if (answer === choose) {
      const picked = await this.askForFolder("Use this folder");
      if (picked) {
        await this.saveSetting(picked);
        return picked;
      }
    }
    // Cancelled (Escape, or closed the folder dialog).
    throw new MindGraphError("Mind Graph needs a folder for your notes. Run “Mind Graph: Change Store Folder” to choose one.");
  }

  /** Shows the folder chooser. Returns the chosen path, or undefined if cancelled. */
  private async askForFolder(buttonText: string): Promise<string | undefined> {
    const picked = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      openLabel: buttonText,
      title: "Choose the Mind Graph store folder",
    });
    // `picked` is an array of Uri objects, or undefined when cancelled. `fsPath` is the
    // normal file-system path of a Uri.
    return picked && picked.length > 0 ? picked[0].fsPath : undefined;
  }

  /** Saves the folder in the GLOBAL (user) settings, so every window and project shares it. */
  private async saveSetting(folder: string): Promise<void> {
    await vscode.workspace
      .getConfiguration(SETTINGS_SECTION)
      .update(SETTINGS_KEY, folder, vscode.ConfigurationTarget.Global);
  }
}
