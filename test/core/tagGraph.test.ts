// Tests for tagGraph.ts: the tag DAG rules. These functions are pure, so
// the tests just build small lists of tags and look at the results.
import { describe, expect, it } from "vitest";
import {
  addParent,
  findTag,
  getAncestors,
  getChildren,
  getDescendants,
  getParents,
  removeParent,
  removeTagFromList,
  renameTagInList,
  sameTagName,
  tagKey,
  validateTagName,
  wouldCreateCycle,
} from "../../src/core/tagGraph";
import type { Tag } from "../../src/core/types";

// programming -> concurrency, python;  async has BOTH as parents (a diamond).
function diamond(): Tag[] {
  return [
    { name: "programming", parents: [] },
    { name: "concurrency", parents: ["programming"] },
    { name: "python", parents: ["programming"] },
    { name: "async", parents: ["python", "concurrency"] },
  ];
}

function names(tags: Tag[]): string[] {
  return tags.map((t) => t.name).sort();
}

describe("tag names", () => {
  it("compares names ignoring case and outer spaces", () => {
    expect(tagKey("  Async ")).toBe("async");
    expect(sameTagName("Async", " async")).toBe(true);
    expect(sameTagName("async", "python")).toBe(false);
  });

  it("accepts a normal name", () => {
    expect(validateTagName("networking/retries")).toBeUndefined();
  });

  it("rejects empty, too long, multi-line and comma names", () => {
    expect(validateTagName("   ")).toBeDefined();
    expect(validateTagName("a".repeat(51))).toBeDefined();
    expect(validateTagName("a".repeat(50))).toBeUndefined();
    expect(validateTagName("two\nlines")).toBeDefined();
    expect(validateTagName("a,b")).toBeDefined();
  });

  it("finds a tag whatever its letter case", () => {
    expect(findTag(diamond(), "ASYNC")?.name).toBe("async");
    expect(findTag(diamond(), "nope")).toBeUndefined();
  });
});

describe("walking the tag graph", () => {
  it("lists children and parents one level away", () => {
    expect(names(getChildren(diamond(), "programming"))).toEqual(["concurrency", "python"]);
    expect(names(getParents(diamond(), "async"))).toEqual(["concurrency", "python"]);
    expect(getParents(diamond(), "programming")).toEqual([]);
  });

  it("lists descendants at all levels without duplicates, even in a diamond", () => {
    const result = getDescendants(diamond(), "programming");
    expect(names(result)).toEqual(["async", "concurrency", "python"]);
    expect(result.length).toBe(3);
  });

  it("lists ancestors at all levels without duplicates", () => {
    expect(names(getAncestors(diamond(), "async"))).toEqual(["concurrency", "programming", "python"]);
  });

  it("returns nothing for a leaf's descendants", () => {
    expect(getDescendants(diamond(), "async")).toEqual([]);
  });
});

describe("wouldCreateCycle", () => {
  it("is true when the parent is the tag itself", () => {
    expect(wouldCreateCycle(diamond(), "async", "async")).toBe(true);
  });

  it("is true when the parent is a descendant of the child", () => {
    expect(wouldCreateCycle(diamond(), "programming", "async")).toBe(true);
    expect(wouldCreateCycle(diamond(), "python", "async")).toBe(true);
  });

  it("is false for a harmless link", () => {
    expect(wouldCreateCycle(diamond(), "python", "concurrency")).toBe(false);
  });
});

describe("changing the tag list", () => {
  it("adds a parent without changing the original list", () => {
    const before = diamond();
    const after = addParent(before, "python", "concurrency");
    expect(findTag(after, "python")?.parents).toEqual(["programming", "concurrency"]);
    expect(findTag(before, "python")?.parents).toEqual(["programming"]);
  });

  it("does not add the same parent twice", () => {
    const after = addParent(diamond(), "python", "PROGRAMMING");
    expect(findTag(after, "python")?.parents).toEqual(["programming"]);
  });

  it("removes a parent", () => {
    const after = removeParent(diamond(), "async", "python");
    expect(findTag(after, "async")?.parents).toEqual(["concurrency"]);
  });

  it("renames a tag and every parents list that mentions it", () => {
    const after = renameTagInList(diamond(), "programming", "coding");
    expect(findTag(after, "coding")).toBeDefined();
    expect(findTag(after, "programming")).toBeUndefined();
    expect(findTag(after, "python")?.parents).toEqual(["coding"]);
  });

  it("deletes a tag and hands its children to its parents", () => {
    const after = removeTagFromList(diamond(), "python");
    expect(findTag(after, "python")).toBeUndefined();
    // async had [python, concurrency]; python is replaced by python's parent.
    expect(findTag(after, "async")?.parents).toEqual(["programming", "concurrency"]);
  });

  it("avoids duplicate parents when deleting a tag", () => {
    const tags: Tag[] = [
      { name: "a", parents: [] },
      { name: "b", parents: ["a"] },
      { name: "c", parents: ["a", "b"] },
    ];
    const after = removeTagFromList(tags, "b");
    expect(findTag(after, "c")?.parents).toEqual(["a"]);
  });

  it("deleting a top-level tag leaves its children without parents", () => {
    const after = removeTagFromList(diamond(), "programming");
    expect(findTag(after, "python")?.parents).toEqual([]);
  });
});
