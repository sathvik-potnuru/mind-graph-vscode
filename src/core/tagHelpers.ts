/**
 * tagHelpers.ts: two small pure helpers for the tag commands: which tags may become a parent, and
 * the wording of the "delete tag" question.
 *
 * Where it sits: `src/core/`. Pure, tested in test/core/tagHelpers.test.ts. Used by
 * src/extension/commands/tagCommands.ts.
 * Talks to: tagGraph.ts (cycle check), types.ts.
 *
 * TypeScript ideas in this file: `for ... of` loops with `continue`, template strings, and
 * building a sentence from pieces that are only added when they apply.
 */

import { sameTagName, wouldCreateCycle } from "./tagGraph";
import type { Tag } from "./types";

/**
 * The tags that may be added as a parent of `name`: not itself, not a parent already, and not a
 * tag below it (that would make a loop: the child would sit above itself).
 */
export function candidateParents(tags: Tag[], name: string): Tag[] {
  const self = tags.find((tag) => sameTagName(tag.name, name));
  const currentParents = self ? self.parents : [];
  const result: Tag[] = [];
  for (const tag of tags) {
    if (currentParents.some((parent) => sameTagName(parent, tag.name))) continue;
    if (wouldCreateCycle(tags, name, tag.name)) continue; // also covers "itself"
    result.push(tag);
  }
  return result;
}

function plural(count: number, word: string): string {
  return count === 1 ? `1 ${word}` : `${count} ${word}s`;
}

/**
 * The text of the confirmation popup. `noteCount` = notes that carry the tag directly,
 * `childCount` = its direct sub-tags, `hasParents` = whether it sits under another tag.
 */
export function deleteTagMessage(name: string, noteCount: number, childCount: number, hasParents: boolean): string {
  const parts: string[] = [];
  if (noteCount > 0) {
    parts.push(`It will be removed from ${plural(noteCount, "note")}.`);
  }
  if (childCount > 0) {
    parts.push(hasParents ? "Its sub-tags will move up to its parents." : "Its sub-tags will become top-level tags.");
  }
  return [`Delete tag "${name}"?`, ...parts].join(" ");
}
