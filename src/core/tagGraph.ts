/**
 * tagGraph.ts: all the rules about how tags relate to each other.
 *
 * Where it sits: `src/core/`. These are PURE functions: they only look at
 * the list of tags you give them and return a NEW list. They never read or
 * write files and never change the list you passed in. store.ts calls them
 * and then saves the result.
 * Talks to: types.ts (Tag).
 *
 * What is a DAG? Tags form a "directed acyclic graph". Directed: a parent
 * points to its children. Acyclic: following the arrows never leads back to
 * where you started. A tag may have SEVERAL parents (a "diamond" is fine):
 *
 *            programming
 *             /       \
 *      concurrency   python        <- "async" has two parents
 *             \       /
 *               async
 *
 * A CYCLE is the forbidden thing: making "programming" a child of "async"
 * would give programming -> concurrency -> async -> programming -> ...
 * forever. "All notes under programming" would never finish counting, so we
 * refuse such links (see wouldCreateCycle).
 *
 * TypeScript ideas in this file:
 *  - functions with typed parameters and return types
 *  - `Set` (a collection with no duplicates) and arrays
 *  - the spread syntax `{ ...tag }` for copying
 *  - `T | undefined` return types
 */

import type { Tag } from "./types";

const MAX_TAG_NAME_LENGTH = 50;

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/**
 * Turns a name into its comparison key: trimmed and lower-case.
 * "  Async " and "async" have the same key, so they are the same tag.
 */
export function tagKey(name: string): string {
  return name.trim().toLowerCase();
}

/** True when two names are the same tag (ignoring case and outer spaces). */
export function sameTagName(a: string, b: string): boolean {
  return tagKey(a) === tagKey(b);
}

/**
 * Checks a tag name. Returns a friendly problem description, or
 * `undefined` when the name is fine.
 */
export function validateTagName(name: string): string | undefined {
  const trimmed = name.trim();
  if (trimmed === "") {
    return "A tag name can't be empty.";
  }
  if (trimmed.length > MAX_TAG_NAME_LENGTH) {
    return `A tag name can be at most ${MAX_TAG_NAME_LENGTH} characters long.`;
  }
  // Newlines would break the one-line list in a note file; commas would
  // break the "tags: a, b" style someone might type by hand.
  if (trimmed.includes("\n") || trimmed.includes("\r")) {
    return "A tag name can't contain a line break.";
  }
  if (trimmed.includes(",")) {
    return "A tag name can't contain a comma.";
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Looking things up
// ---------------------------------------------------------------------------

/** Finds a tag by name (case-insensitive). Returns undefined if there is none. */
export function findTag(tags: Tag[], name: string): Tag | undefined {
  const key = tagKey(name);
  for (const tag of tags) {
    if (tagKey(tag.name) === key) {
      return tag;
    }
  }
  return undefined;
}

/** The tags that list `name` as a parent (one level down). */
export function getChildren(tags: Tag[], name: string): Tag[] {
  const key = tagKey(name);
  const result: Tag[] = [];
  for (const tag of tags) {
    for (const parent of tag.parents) {
      if (tagKey(parent) === key) {
        result.push(tag);
        break;
      }
    }
  }
  return result;
}

/** The parents of the tag called `name` (one level up). */
export function getParents(tags: Tag[], name: string): Tag[] {
  const tag = findTag(tags, name);
  if (!tag) {
    return [];
  }
  const result: Tag[] = [];
  for (const parentName of tag.parents) {
    const parent = findTag(tags, parentName);
    if (parent) {
      result.push(parent);
    }
  }
  return result;
}

/**
 * Every tag below `name`, at all levels, each listed once. In a diamond
 * the bottom tag is reachable by two paths, so we remember which we have
 * seen (`seen`) and skip repeats.
 */
export function getDescendants(tags: Tag[], name: string): Tag[] {
  const result: Tag[] = [];
  const seen = new Set<string>([tagKey(name)]);
  // A "to do" list of tags whose children we still have to visit.
  const todo: string[] = [name];
  while (todo.length > 0) {
    // `pop()` may return undefined in TypeScript's eyes; we just checked
    // that the list is not empty, so `as string` tells it "trust me".
    const current = todo.pop() as string;
    for (const child of getChildren(tags, current)) {
      const key = tagKey(child.name);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(child);
        todo.push(child.name);
      }
    }
  }
  return result;
}

/** Every tag above `name`, at all levels, each listed once. */
export function getAncestors(tags: Tag[], name: string): Tag[] {
  const result: Tag[] = [];
  const seen = new Set<string>([tagKey(name)]);
  const todo: string[] = [name];
  while (todo.length > 0) {
    const current = todo.pop() as string;
    for (const parent of getParents(tags, current)) {
      const key = tagKey(parent.name);
      if (!seen.has(key)) {
        seen.add(key);
        result.push(parent);
        todo.push(parent.name);
      }
    }
  }
  return result;
}

/**
 * Would making `parentName` a parent of `childName` create a cycle?
 * Yes when the "parent" is the child itself, or is already somewhere BELOW
 * the child (then the child would end up above itself).
 */
export function wouldCreateCycle(tags: Tag[], childName: string, parentName: string): boolean {
  if (sameTagName(childName, parentName)) {
    return true;
  }
  const below = getDescendants(tags, childName);
  for (const tag of below) {
    if (sameTagName(tag.name, parentName)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Changing the list (always returns a NEW list)
// ---------------------------------------------------------------------------

// `{ ...tag }` is the "spread" syntax: it copies all properties of `tag`
// into a new object. We copy the parents array too, otherwise the copy and
// the original would secretly share one array.
function copyTag(tag: Tag): Tag {
  return { ...tag, parents: [...tag.parents] };
}

function copyAll(tags: Tag[]): Tag[] {
  return tags.map(copyTag);
}

/**
 * Returns a new list where `parentName` is added as a parent of
 * `childName`. It does NOT check for cycles: call wouldCreateCycle first.
 * Unknown tags or an existing link leave the list unchanged.
 */
export function addParent(tags: Tag[], childName: string, parentName: string): Tag[] {
  const result = copyAll(tags);
  const child = findTag(result, childName);
  const parent = findTag(result, parentName);
  if (!child || !parent) {
    return result;
  }
  // `(p) => ...` is an arrow function (a tiny nameless function); `some`
  // asks "does it say yes for at least one parent?".
  if (!child.parents.some((p) => sameTagName(p, parent.name))) {
    // Store the parent's real spelling, not what the caller typed.
    child.parents.push(parent.name);
  }
  return result;
}

/** Returns a new list where `parentName` is no longer a parent of `childName`. */
export function removeParent(tags: Tag[], childName: string, parentName: string): Tag[] {
  const result = copyAll(tags);
  const child = findTag(result, childName);
  if (child) {
    child.parents = child.parents.filter((p) => !sameTagName(p, parentName));
  }
  return result;
}

/** Returns a new list where tag `oldName` is called `newName`, also inside every parents list. */
export function renameTagInList(tags: Tag[], oldName: string, newName: string): Tag[] {
  const result = copyAll(tags);
  const finalName = newName.trim();
  for (const tag of result) {
    if (sameTagName(tag.name, oldName)) {
      tag.name = finalName;
    }
    tag.parents = tag.parents.map((p) => (sameTagName(p, oldName) ? finalName : p));
  }
  return result;
}

/**
 * Returns a new list without the tag `name`. Its children get the deleted
 * tag's parents instead, so they are not cut off from the tree.
 * (`programming -> python -> async`: delete python, and async now sits
 * directly under programming.) Duplicates are avoided.
 */
export function removeTagFromList(tags: Tag[], name: string): Tag[] {
  const doomed = findTag(tags, name);
  const grandParents = doomed ? doomed.parents : [];
  const result: Tag[] = [];
  for (const tag of tags) {
    if (sameTagName(tag.name, name)) {
      continue;
    }
    const copy = copyTag(tag);
    const newParents: string[] = [];
    for (const parent of copy.parents) {
      if (sameTagName(parent, name)) {
        // Replace the deleted parent with ITS parents.
        newParents.push(...grandParents);
      } else {
        newParents.push(parent);
      }
    }
    copy.parents = removeDuplicateNames(newParents);
    result.push(copy);
  }
  return result;
}

/** Keeps the first of each name (compared case-insensitively). */
function removeDuplicateNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    const key = tagKey(name);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
  }
  return result;
}
