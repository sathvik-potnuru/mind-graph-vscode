/**
 * noteQueries.ts: small pure helpers for sorting and searching notes.
 *
 * Where it sits: `src/core/`. A helper for store.ts (split out to keep that
 * file shorter). No file access.
 * Talks to: types.ts.
 *
 * TypeScript ideas in this file:
 *  - a comparison function passed to `sort`
 *  - `string.includes` and `toLowerCase` for case-insensitive search
 */

import type { Note } from "./types";

/**
 * Sorts notes newest first, in place, and returns the same array.
 * `sort` calls our function with two notes; a negative result means
 * "first one goes first", positive means "second one goes first".
 */
export function sortNewestFirst(notes: Note[]): Note[] {
  return notes.sort((a, b) => {
    if (a.created !== b.created) {
      return a.created < b.created ? 1 : -1;
    }
    // Same time: ids are ULIDs, which sort by creation order.
    return a.id < b.id ? 1 : -1;
  });
}

/**
 * Does the note match the search text? The text is looked for (ignoring
 * upper/lower case) in the title, the body and the tag names.
 * An empty search matches every note.
 */
export function noteMatchesQuery(note: Note, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    return true;
  }
  if (note.title.toLowerCase().includes(needle)) {
    return true;
  }
  if (note.body.toLowerCase().includes(needle)) {
    return true;
  }
  for (const tag of note.tags) {
    if (tag.toLowerCase().includes(needle)) {
      return true;
    }
  }
  return false;
}

/**
 * The first line of a note body that is real text (not blank, not a ``` fence), cut to 100
 * characters. Used as the grey second line in pick lists and in the tag graph's note list.
 */
export function firstBodyLine(body: string): string {
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (trimmed !== "" && !trimmed.startsWith("```")) {
      return trimmed.length > 100 ? trimmed.slice(0, 100) + "…" : trimmed;
    }
  }
  return "";
}
