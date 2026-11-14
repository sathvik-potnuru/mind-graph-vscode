/**
 * tagTree.ts: turns the tag DAG into the TREE the sidebar shows.
 *
 * Where it sits: `src/core/`. Pure functions (no VS Code, no files), tested in
 * test/core/tagTree.test.ts. src/extension/sidebar/TagsTree.ts asks them "what is under this
 * item?" and wraps each answer in a VS Code TreeItem.
 * Talks to: tagGraph.ts (children), tagFilter.ts (counts), noteQueries.ts (sorting), types.ts.
 *
 * A DAG is not a tree: a tag with two parents must show up under BOTH. So an item is identified by
 * its PATH from the top, not by the tag alone:
 *
 *   programming
 *     python
 *       async          path: programming / python / async
 *     concurrency
 *       async          path: programming / concurrency / async   (same tag, second place)
 *
 * Under a tag, child tags come first (sorted by name), then the notes tagged with that tag
 * DIRECTLY, newest first. The count shown next to a tag includes its sub-tags.
 *
 * TypeScript ideas in this file:
 *  - a discriminated union again (`kind: "tag" | "note"`): the `kind` field tells the two
 *    entry shapes apart
 *  - `string[]` paths and the spread `[...path, child.name]` to copy an array and add one item
 *  - `localeCompare` for sorting names
 */

import { sortNewestFirst } from "./noteQueries";
import { notesUnderTag } from "./tagFilter";
import { findTag, getChildren, tagKey } from "./tagGraph";
import type { Note, Tag } from "./types";

/** A tag row. */
export interface TagEntry {
  kind: "tag";
  /** Unique id of this place in the tree (see `tagPathId`). */
  id: string;
  name: string;
  /** Names from a top-level tag down to this one, e.g. ["programming", "python", "async"]. */
  path: string[];
  parents: string[];
  /** Notes with this tag or any sub-tag. */
  count: number;
  /** True when it has child tags or directly tagged notes (so it gets an expand arrow). */
  hasChildren: boolean;
}

/** A note row under a tag. */
export interface NoteEntry {
  kind: "note";
  id: string;
  note: Note;
  /** The tag it is listed under (so the row can show the note's OTHER tags). */
  underTag: string;
}

/** One row of the tree. */
export type TagTreeEntry = TagEntry | NoteEntry;

/** "/" separates path pieces, so a "/" or "%" inside a tag name is escaped first. */
function encodeSegment(segment: string): string {
  return segment.replace(/%/g, "%25").replace(/\//g, "%2F");
}

/** The unique tree id of a tag at `path`: `tag:programming/python/async`. */
export function tagPathId(path: string[]): string {
  return "tag:" + path.map(encodeSegment).join("/");
}

/** The unique tree id of a note listed under the tag at `path`: `note:programming/python/<noteId>`. */
export function notePathId(path: string[], noteId: string): string {
  return "note:" + path.map(encodeSegment).join("/") + "/" + noteId;
}

function sortByName(list: Tag[]): Tag[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

/** True when the tag lists at least one parent that really exists. */
function hasExistingParent(tags: Tag[], tag: Tag): boolean {
  for (const parentName of tag.parents) {
    if (findTag(tags, parentName)) {
      return true;
    }
  }
  return false;
}

function makeTagEntry(tags: Tag[], notes: Note[], tag: Tag, path: string[]): TagEntry {
  const direct = notesUnderTag(tags, notes, tag.name, false);
  return {
    kind: "tag",
    id: tagPathId(path),
    name: tag.name,
    path,
    parents: tag.parents,
    count: notesUnderTag(tags, notes, tag.name, true).length,
    hasChildren: getChildren(tags, tag.name).length > 0 || direct.length > 0,
  };
}

/** The top level: tags with no parents, sorted by name. */
export function tagTreeRoots(tags: Tag[], notes: Note[]): TagEntry[] {
  const roots: TagEntry[] = [];
  for (const tag of sortByName(tags)) {
    if (!hasExistingParent(tags, tag)) {
      roots.push(makeTagEntry(tags, notes, tag, [tag.name]));
    }
  }
  return roots;
}

/**
 * What is under the tag at `path`: child tags (sorted), then its directly tagged notes (newest
 * first). Returns an empty list for an unknown tag.
 */
export function tagTreeChildren(tags: Tag[], notes: Note[], path: string[]): TagTreeEntry[] {
  const name = path[path.length - 1];
  if (name === undefined || !findTag(tags, name)) {
    return [];
  }
  const result: TagTreeEntry[] = [];
  for (const child of sortByName(getChildren(tags, name))) {
    result.push(makeTagEntry(tags, notes, child, [...path, child.name]));
  }
  const direct = sortNewestFirst(notesUnderTag(tags, notes, name, false));
  for (const note of direct) {
    result.push({ kind: "note", id: notePathId(path, note.id), note, underTag: name });
  }
  return result;
}

/** The note's tags except `exceptTag`, as "a, b" (empty text when there are none). */
export function otherTagsText(note: Note, exceptTag: string): string {
  const others = note.tags.filter((name) => tagKey(name) !== tagKey(exceptTag));
  return others.join(", ");
}
