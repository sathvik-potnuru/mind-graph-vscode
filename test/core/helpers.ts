/**
 * helpers.ts: small tools shared by the store tests (this file has no tests itself).
 *
 * Where it sits: `test/core/`. Every store test needs its own throwaway
 * store folder; these functions create one under `temp/test-stores/` and
 * delete it afterwards, so tests never touch real data or each other.
 *
 * TypeScript ideas in this file:
 *  - a module-level array that remembers what to clean up
 *  - async functions and `Promise`
 *  - rest parameters (`...parts`)
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { MindStore } from "../../src/core/store";

const ROOT = path.resolve(process.cwd(), "temp", "test-stores");
const createdFolders: string[] = [];
let counter = 0;

/** Returns the path of a fresh, unique, not-yet-created folder. */
export function uniqueFolder(): string {
  counter++;
  const name = `t${Date.now()}-${process.pid}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
  const folder = path.join(ROOT, name);
  createdFolders.push(folder);
  return folder;
}

/** Opens a brand new store in its own throwaway folder. */
export async function createTestStore(): Promise<MindStore> {
  return MindStore.open(uniqueFolder());
}

/** Deletes every folder made so far. Call it from `afterEach`. */
export async function removeTestStores(): Promise<void> {
  while (createdFolders.length > 0) {
    const folder = createdFolders.pop() as string;
    await fs.rm(folder, { recursive: true, force: true });
  }
}

// `...parts` is a "rest parameter": it collects all remaining arguments
// into one array, so callers can write readStoreFile(store, "notes", "a.md").
/** Reads a text file inside a store folder. */
export async function readStoreFile(store: MindStore, ...parts: string[]): Promise<string> {
  return fs.readFile(path.join(store.folder, ...parts), "utf8");
}
