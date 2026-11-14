/**
 * safeWrite.ts: saving files in a way that can't leave a half-written file.
 *
 * Where it sits: `src/core/`. Every file the store saves goes through
 * `writeFileSafely`.
 * Talks to: Node's `fs` (file system) and `path` modules, ids.ts.
 *
 * Why not just `fs.writeFile(path, text)`? If VS Code or the computer
 * crashes in the MIDDLE of that write, the note is left cut off and the old
 * content is gone. Instead we:
 *   1. write the new text to a temporary file next to the target,
 *   2. rename the temporary file over the target.
 * A rename is (practically) instant and all-or-nothing, so the target is
 * always either the complete old version or the complete new version.
 *
 * TypeScript ideas in this file:
 *  - async functions and `await`; `Promise<void>`
 *  - try/catch/finally and rethrowing
 *  - `unknown` errors and narrowing with `typeof` / `in`
 *  - a constant `Set` of allowed values
 */

import * as fs from "node:fs/promises";
import { newId } from "./ids";

// On Windows, antivirus programs and file watchers sometimes hold a file
// open for a split second, so the rename fails with one of these codes.
// Trying again a moment later almost always works.
const RETRYABLE_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const MAX_ATTEMPTS = 5;
const DELAY_MS = 40;

/** Waits for the given number of milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Errors caught in `catch` have the type `unknown`. Node errors carry a
// `code` string like "EPERM"; this function checks for it safely.
function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === "string") {
      return code;
    }
  }
  return undefined;
}

/** Renames `from` over `to`, retrying a few times if Windows says the file is busy. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (error) {
      const code = errorCode(error);
      const canRetry = code !== undefined && RETRYABLE_CODES.has(code);
      if (!canRetry || attempt >= MAX_ATTEMPTS) {
        throw error;
      }
      await sleep(DELAY_MS * attempt);
    }
  }
}

/**
 * Saves `text` to `path` safely (temporary file, then rename).
 * The folder of `path` must already exist.
 * If the rename keeps failing, the temporary file is deleted and the
 * error is thrown again.
 */
export async function writeFileSafely(path: string, text: string): Promise<void> {
  const tempPath = path + ".tmp-" + newId();
  await fs.writeFile(tempPath, text, "utf8");
  try {
    await renameWithRetry(tempPath, path);
  } catch (error) {
    // Clean up our temporary file, then pass the original problem on.
    await deleteFileIfExists(tempPath);
    throw error;
  }
}

/** Deletes a file. If it is already gone, that is fine (no error). */
export async function deleteFileIfExists(path: string): Promise<void> {
  try {
    await fs.unlink(path);
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      throw error;
    }
  }
}
