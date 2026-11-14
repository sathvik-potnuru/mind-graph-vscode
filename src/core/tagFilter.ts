/**
 * tagFilter.ts: "which notes belong under this tag?", answered in one place for everyone.
 *
 * Where it sits: `src/core/`. PURE functions (no files, no VS Code). They are used by the
 * Tags sidebar (counts), by the canvas tag filter and by the tag graph. The last two run in the
 * WEBVIEW, a browser page. That works because core code is plain TypeScript: esbuild can bundle
 * it for the browser exactly as it does for Node. (Only code that imports `vscode` or `node:fs`
 * could never run in a webview, and none of core does.)
 * Talks to: tagGraph.ts (descendants, tagKey), types.ts.
 *
 * THE RULE (DESIGN.md section 7): choosing a tag also matches notes tagged with any of its
 * DESCENDANTS. With  programming -> python -> async,  filtering by `programming` matches a note
 * tagged only `async`:
 *
 *      programming  <- filter
 *          |
 *        python
 *          |
 *        async   <- the note has this tag, so it matches
 *
 * TypeScript ideas in this file:
 *  - a GENERIC function `<N extends HasTags>`: "works for any type N that has at least a `tags`
 *    list". The same code then handles full `Note` objects (sidebar) and the small note summaries
 *    the tag graph receives, and gives back the SAME kind of object it was given.
 *  - `Set<string>` for fast "is this in the group?" checks
 */

import { getDescendants, tagKey } from "./tagGraph";
import type { Tag } from "./types";

/** The only thing these functions need to know about a note: its tag names. */
export interface HasTags {
  tags: string[];
}

/**
 * The comparison keys (see `tagKey`) of a tag and, when `includeDescendants` is true, of every tag
 * below it. A note matches when ONE of its tags has a key in this set.
 */
export function tagKeysUnder(tags: Tag[], name: string, includeDescendants: boolean): Set<string> {
  const keys = new Set<string>([tagKey(name)]);
  if (includeDescendants) {
    for (const child of getDescendants(tags, name)) {
      keys.add(tagKey(child.name));
    }
  }
  return keys;
}

/** True when the note carries at least one tag whose key is in `keys`. */
export function hasAnyTag(note: HasTags, keys: Set<string>): boolean {
  for (const name of note.tags) {
    if (keys.has(tagKey(name))) {
      return true;
    }
  }
  return false;
}

/** The notes (in their given order) that carry the tag, or any sub-tag when asked. */
export function notesUnderTag<N extends HasTags>(tags: Tag[], notes: N[], name: string, includeDescendants: boolean): N[] {
  const keys = tagKeysUnder(tags, name, includeDescendants);
  const result: N[] = [];
  for (const note of notes) {
    if (hasAnyTag(note, keys)) {
      result.push(note);
    }
  }
  return result;
}
