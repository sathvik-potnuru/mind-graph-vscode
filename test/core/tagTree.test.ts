// Tests for tagTree.ts (the sidebar tree), tagFilter.ts (which notes match a tag),
// tagColors.ts and tagHelpers.ts. All pure functions, so no store or files are needed.
import { describe, expect, it } from "vitest";
import { firstBodyLine } from "../../src/core/noteQueries";
import { COLOR_PRESETS, normalizeHexColor, validateHexColor } from "../../src/core/tagColors";
import { hasAnyTag, notesUnderTag, tagKeysUnder } from "../../src/core/tagFilter";
import { candidateParents, deleteTagMessage } from "../../src/core/tagHelpers";
import { notePathId, otherTagsText, tagPathId, tagTreeChildren, tagTreeRoots } from "../../src/core/tagTree";
import type { Note, Tag } from "../../src/core/types";

// programming -> concurrency, python;  async has BOTH as parents (a diamond). "lonely" has none.
const tags: Tag[] = [
  { name: "programming", parents: [] },
  { name: "concurrency", parents: ["programming"] },
  { name: "python", parents: ["programming"] },
  { name: "async", parents: ["python", "concurrency"] },
  { name: "lonely", parents: [] },
];

function note(id: string, created: string, noteTags: string[]): Note {
  return { id, title: "Note " + id, body: "", tags: noteTags, created, updated: created };
}

const notes: Note[] = [
  note("a", "2026-01-01T00:00:00Z", ["async"]),
  note("b", "2026-01-02T00:00:00Z", ["async", "python"]),
  note("c", "2026-01-03T00:00:00Z", ["programming"]),
  note("d", "2026-01-04T00:00:00Z", []),
];

describe("tag tree", () => {
  it("lists only tags without parents at the top, sorted by name", () => {
    const roots = tagTreeRoots(tags, notes);
    expect(roots.map((r) => r.name)).toEqual(["lonely", "programming"]);
  });

  it("counts a tag's notes including its sub-tags, without counting a note twice", () => {
    const programming = tagTreeRoots(tags, notes).find((r) => r.name === "programming");
    // a, b (via async/python) and c (direct); note b has two matching tags but counts once.
    expect(programming?.count).toBe(3);
  });

  it("shows child tags first (sorted), then directly tagged notes (newest first)", () => {
    const children = tagTreeChildren(tags, notes, ["programming"]);
    expect(children.map((c) => (c.kind === "tag" ? "tag:" + c.name : "note:" + c.note.id))).toEqual([
      "tag:concurrency",
      "tag:python",
      "note:c",
    ]);
    const python = tagTreeChildren(tags, notes, ["programming", "python"]);
    expect(python.map((c) => (c.kind === "tag" ? c.name : c.note.id))).toEqual(["async", "b"]);
  });

  it("shows a tag with two parents under both, with different ids", () => {
    const underPython = tagTreeChildren(tags, notes, ["programming", "python"]);
    const underConcurrency = tagTreeChildren(tags, notes, ["programming", "concurrency"]);
    const first = underPython.find((c) => c.kind === "tag" && c.name === "async");
    const second = underConcurrency.find((c) => c.kind === "tag" && c.name === "async");
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(first?.id).toBe("tag:programming/python/async");
    expect(second?.id).toBe("tag:programming/concurrency/async");
  });

  it("gives the same note a different id under each place it is listed", () => {
    expect(notePathId(["programming", "python", "async"], "a")).toBe("note:programming/python/async/a");
    expect(notePathId(["programming", "concurrency", "async"], "a")).not.toBe(
      notePathId(["programming", "python", "async"], "a"),
    );
  });

  it("escapes a slash inside a tag name so ids stay unique", () => {
    expect(tagPathId(["a/b"])).toBe("tag:a%2Fb");
    expect(tagPathId(["a", "b"])).toBe("tag:a/b");
  });

  it("marks a tag as expandable only when it has child tags or direct notes", () => {
    const roots = tagTreeRoots(tags, notes);
    expect(roots.find((r) => r.name === "lonely")?.hasChildren).toBe(false);
    expect(roots.find((r) => r.name === "programming")?.hasChildren).toBe(true);
  });

  it("returns nothing for an unknown tag path", () => {
    expect(tagTreeChildren(tags, notes, ["nope"])).toEqual([]);
  });

  it("lists a note's other tags, leaving out the tag it is shown under", () => {
    expect(otherTagsText(notes[1], "Async")).toBe("python");
  });
});

describe("tag filter matching", () => {
  it("matches a note tagged with a descendant of the filter tag", () => {
    const keys = tagKeysUnder(tags, "programming", true);
    expect(hasAnyTag({ tags: ["async"] }, keys)).toBe(true);
  });

  it("does not match sub-tags when descendants are switched off", () => {
    const keys = tagKeysUnder(tags, "programming", false);
    expect(hasAnyTag({ tags: ["async"] }, keys)).toBe(false);
    expect(hasAnyTag({ tags: ["Programming"] }, keys)).toBe(true); // case-insensitive
  });

  it("does not match notes that only carry unrelated tags", () => {
    expect(notesUnderTag(tags, notes, "python", true).map((n) => n.id)).toEqual(["a", "b"]);
    expect(notesUnderTag(tags, notes, "lonely", true)).toEqual([]);
  });
});

describe("tag colours", () => {
  it("accepts #rgb and #rrggbb in any case", () => {
    expect(validateHexColor("#4f9dde")).toBeUndefined();
    expect(validateHexColor("#ABC")).toBeUndefined();
  });

  it("rejects text that is not a hex colour", () => {
    expect(validateHexColor("blue")).toBeDefined();
    expect(validateHexColor("#12")).toBeDefined();
    expect(validateHexColor("#12345g")).toBeDefined();
    expect(validateHexColor("")).toBeDefined();
  });

  it("normalises a short or upper-case colour to lower-case long form", () => {
    expect(normalizeHexColor("#49D")).toBe("#4499dd");
    expect(normalizeHexColor(" #4F9DDE ")).toBe("#4f9dde");
  });

  it("offers about ten valid presets", () => {
    expect(COLOR_PRESETS.length).toBe(10);
    for (const preset of COLOR_PRESETS) {
      expect(validateHexColor(preset.hex)).toBeUndefined();
    }
  });
});

describe("tag command helpers", () => {
  it("does not offer a tag as its own parent, an existing parent, or a tag below it", () => {
    const names = candidateParents(tags, "python").map((t) => t.name);
    // python: not itself, not programming (already its parent), not async (below it).
    expect(names).toEqual(["concurrency", "lonely"]);
  });

  it("explains a delete with notes and sub-tags", () => {
    expect(deleteTagMessage("python", 3, 1, true)).toBe(
      'Delete tag "python"? It will be removed from 3 notes. Its sub-tags will move up to its parents.',
    );
  });

  it("leaves out the parts of the delete question that do not apply", () => {
    expect(deleteTagMessage("x", 1, 0, true)).toBe('Delete tag "x"? It will be removed from 1 note.');
    expect(deleteTagMessage("x", 0, 2, false)).toBe('Delete tag "x"? Its sub-tags will become top-level tags.');
    expect(deleteTagMessage("x", 0, 0, false)).toBe('Delete tag "x"?');
  });

  it("finds the first line of text, skipping blanks and code fences", () => {
    expect(firstBodyLine("\n```ts\ncode\n```\nHello")).toBe("code");
    expect(firstBodyLine("   ")).toBe("");
  });
});
