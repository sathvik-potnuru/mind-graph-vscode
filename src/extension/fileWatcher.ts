/**
 * fileWatcher.ts: notices changes made to the store folder OUTSIDE this VS Code window (another
 * editor such as Notepad or Obsidian, `git pull`, a sync tool like OneDrive, a second VS Code
 * window) and refreshes everything that shows data.
 *
 * Where it sits: the extension side (`src/extension/`). Created once in extension.ts.
 * Talks to: storeManager.ts (when a store opens, when WE wrote, the write queue, the "data
 * changed" announcement), src/core/store.ts (`reload`), Node's `fs.watch`.
 *
 * HOW IT WORKS.
 *  1. When StoreManager opens a store, we start `fs.watch` on its folder (including sub-folders).
 *     When the folder changes (or `mindGraph.storePath` points somewhere else) we stop the old watcher
 *     and start a new one.
 *  2. Every file event is checked. We ignore (a) the temporary files our own safe saving creates
 *     (their names contain ".tmp-", see core/safeWrite.ts) and (b) any event within about one
 *     second after one of OUR writes (`manager.isOwnWrite()`), because we already know about those
 *     changes. Anything else came from outside.
 *  3. Several events usually arrive together (one save can raise two or three). We wait 300 ms of
 *     quiet (a "debounce": every new event restarts the timer), then call `store.reload()` through
 *     the write queue and `manager.externalChange()`. Every canvas and the sidebar redraw.
 *  4. If watching fails (for example the folder was deleted) we write a line to the "Mind Graph"
 *     output panel. The refresh button in the sidebar still re-reads everything by hand.
 *
 * WHY NOT `vscode.workspace.createFileSystemWatcher`? That VS Code API only reports files inside the
 * folders of the open workspace (or, with a special pattern, a few other places). Our store folder is
 * usually OUTSIDE the workspace (the default is ~/MindGraph), so VS Code would tell us nothing. Node's
 * own `fs.watch(folder, { recursive: true })` watches any folder. Recursive watching works on Windows
 * and macOS, and on Linux since Node 20 (VS Code 1.95 ships Node 20 or newer).
 *
 * WHAT HAPPENED TO noteFileSync.ts. Earlier milestones had a second listener that reloaded the store
 * when a note's `.md` was SAVED inside VS Code (`onDidSaveTextDocument`). That is just one kind of
 * outside change: VS Code writes the file to disk, so this watcher sees it too. Keeping both would
 * reload twice for one save, so noteFileSync.ts was deleted in Milestone 5.
 *
 * KNOWN LIMITS. An outside change within a second of one of our own writes is taken for ours and
 * missed (use the refresh button). Some network drives and sync folders do not report changes to
 * `fs.watch` at all. Two windows editing at the same moment: the last save wins (DESIGN.md section 6).
 *
 * TypeScript ideas in this file:
 *  - a class that `implements vscode.Disposable` and cleans up its watcher and timer
 *  - `ReturnType<typeof setTimeout>`: "whatever type setTimeout hands back" (differs between Node and browsers)
 *  - `string | null` for a file name that may be missing, narrowed with an early `return`
 *  - arrow functions as callbacks, and `try / catch` around code that may throw
 */

import * as fs from "node:fs";
import * as vscode from "vscode";
import type { MindStore } from "../core/store";
import type { StoreManager } from "./storeManager";

/** How long to wait after the last file event before reloading. */
const DEBOUNCE_MS = 300;

/** Watches the open store's folder for changes made by other programs. */
export class StoreFileWatcher implements vscode.Disposable {
  private watcher: fs.FSWatcher | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly subscription: vscode.Disposable;

  constructor(
    private readonly manager: StoreManager,
    private readonly output: vscode.OutputChannel,
  ) {
    // Start (or restart) watching every time a store folder is opened.
    this.subscription = manager.onDidOpenStore((store) => this.watch(store));
  }

  /** Stops watching and cancels a reload that was waiting for the debounce timer. */
  dispose(): void {
    this.subscription.dispose();
    this.stop();
  }

  private stop(): void {
    this.watcher?.close(); // `?.` = only if there is a watcher
    this.watcher = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** (Re)starts watching the folder of `store`. */
  private watch(store: MindStore): void {
    this.stop();
    try {
      // The callback gets the kind of event ("change" or "rename") and the file name relative to the folder.
      this.watcher = fs.watch(store.folder, { recursive: true }, (_event, filename) => this.onFileEvent(store, filename));
      // `error` fires later, e.g. when the folder is deleted while we watch it.
      this.watcher.on("error", (error) => {
        this.output.appendLine(`[watcher] stopped watching ${store.folder}: ${error.message}`);
        this.stop();
      });
      this.output.appendLine(`[watcher] watching ${store.folder} for outside changes.`);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      this.output.appendLine(`[watcher] cannot watch ${store.folder}: ${reason}. Use the refresh button to re-read files.`);
    }
  }

  private onFileEvent(store: MindStore, filename: string | null): void {
    if (filename !== null && filename.includes(".tmp-")) return; // our own safe-save temp file
    if (this.manager.isOwnWrite()) return; // we caused this change ourselves
    // Debounce: each new event restarts the countdown, so a burst causes ONE reload.
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.reload(store), DEBOUNCE_MS);
  }

  private async reload(store: MindStore): Promise<void> {
    try {
      // Ignore a late event for a store that is no longer the current one (the folder was changed).
      const current = await this.manager.peekStore()?.catch(() => undefined);
      if (current !== store) return;
      // `runExclusive` so the reload cannot land in the middle of a change being saved.
      // `false`: this task only reads, so it must not count as one of OUR writes.
      await this.manager.runExclusive(() => store.reload(), false);
      this.output.appendLine("[watcher] files changed outside Mind Graph: reloaded.");
      this.manager.externalChange(); // cards and the sidebar redraw
    } catch (error: unknown) {
      // For example another program was half way through writing a file. The next event retries.
      const reason = error instanceof Error ? error.message : String(error);
      this.output.appendLine(`[watcher] reload failed: ${reason}`);
    }
  }
}
