// Tests for MindStore: tags, the tag DAG, and how tag changes reach note files on disk.
import { afterEach, describe, expect, it } from "vitest";
import { MindGraphError } from "../../src/core/errors";
import { MindStore } from "../../src/core/store";
import { createTestStore, readStoreFile, removeTestStores } from "./helpers";

afterEach(removeTestStores);

describe("creating tags", () => {
  it("creates a tag with existing parents", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    const tag = await store.createTag("python", ["Programming"]);
    expect(tag.parents).toEqual(["programming"]);
    expect(store.listTags().map((t) => t.name)).toEqual(["programming", "python"]);
  });

  it("rejects a duplicate name ignoring case", async () => {
    const store = await createTestStore();
    await store.createTag("async");
    await expect(store.createTag("ASYNC")).rejects.toThrow(/already exists/);
  });

  it("rejects invalid names", async () => {
    const store = await createTestStore();
    await expect(store.createTag("")).rejects.toBeInstanceOf(MindGraphError);
    await expect(store.createTag("a,b")).rejects.toBeInstanceOf(MindGraphError);
    await expect(store.createTag("x".repeat(51))).rejects.toBeInstanceOf(MindGraphError);
  });

  it("rejects a parent that does not exist", async () => {
    const store = await createTestStore();
    await expect(store.createTag("child", ["ghost"])).rejects.toThrow(/doesn't exist/);
    expect(store.getTag("child")).toBeUndefined();
  });

  it("sets and clears a colour", async () => {
    const store = await createTestStore();
    await store.createTag("t");
    expect((await store.setTagColor("t", "#4f9dde")).color).toBe("#4f9dde");
    expect("color" in (await store.setTagColor("t", undefined))).toBe(false);
  });
});

describe("tag parents and cycles", () => {
  it("adds and removes parents", async () => {
    const store = await createTestStore();
    await store.createTag("a");
    await store.createTag("b");
    expect((await store.addTagParent("b", "a")).parents).toEqual(["a"]);
    expect((await store.removeTagParent("b", "a")).parents).toEqual([]);
  });

  it("allows a tag with several parents (a diamond)", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    await store.createTag("python", ["programming"]);
    await store.createTag("concurrency", ["programming"]);
    await store.createTag("async", ["python"]);
    await store.addTagParent("async", "concurrency");
    expect(store.getTag("async")?.parents).toEqual(["python", "concurrency"]);
  });

  it("rejects a parent that would create a cycle, with a clear message", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    await store.createTag("async", ["programming"]);
    await expect(store.addTagParent("programming", "async")).rejects.toThrow(
      'Can\'t make "async" a parent of "programming": "programming" is already above "async".',
    );
    expect(store.getTag("programming")?.parents).toEqual([]);
  });

  it("rejects a cycle through several levels", async () => {
    const store = await createTestStore();
    await store.createTag("a");
    await store.createTag("b", ["a"]);
    await store.createTag("c", ["b"]);
    await expect(store.addTagParent("a", "c")).rejects.toBeInstanceOf(MindGraphError);
  });

  it("rejects making a tag its own parent", async () => {
    const store = await createTestStore();
    await store.createTag("a");
    await expect(store.addTagParent("a", "A")).rejects.toThrow(/itself/);
  });
});

describe("tags and notes together", () => {
  it("counts and lists notes by tag, with or without sub-tags", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    await store.createTag("python", ["programming"]);
    await store.createTag("async", ["python"]);
    const direct = await store.createNote({ body: "d", tags: ["programming"] });
    const mid = await store.createNote({ body: "m", tags: ["python"] });
    const deep = await store.createNote({ body: "x", tags: ["async"] });
    await store.createNote({ body: "untagged" });

    expect(store.notesWithTag("programming", false).map((n) => n.id)).toEqual([direct.id]);
    expect(store.countNotesWithTag("programming", false)).toBe(1);
    expect(store.countNotesWithTag("programming", true)).toBe(3);
    expect(store.notesWithTag("python", true).map((n) => n.id).sort()).toEqual([mid.id, deep.id].sort());
  });

  it("counts a note once even if it has several matching tags", async () => {
    const store = await createTestStore();
    await store.createTag("a");
    await store.createTag("b", ["a"]);
    await store.createNote({ body: "x", tags: ["a", "b"] });
    expect(store.countNotesWithTag("a", true)).toBe(1);
  });

  it("renaming a tag updates tags.json, parent lists and the note files on disk", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    await store.createTag("python", ["programming"]);
    const note = await store.createNote({ body: "x", tags: ["programming", "other"] });
    await store.renameTag("programming", "coding");

    expect(store.getTag("python")?.parents).toEqual(["coding"]);
    expect(store.getNote(note.id)?.tags).toEqual(["coding", "other"]);

    // Re-open from disk to prove the files were rewritten.
    const reopened = await MindStore.open(store.folder);
    expect(reopened.getTag("programming")).toBeUndefined();
    expect(reopened.getTag("python")?.parents).toEqual(["coding"]);
    expect(reopened.getNote(note.id)?.tags).toEqual(["coding", "other"]);
    expect(await readStoreFile(store, "notes", note.id + ".md")).toContain("tags: [coding, other]");
  });

  it("rejects renaming to a name that already exists but allows a case-only change", async () => {
    const store = await createTestStore();
    await store.createTag("a");
    await store.createTag("b");
    await expect(store.renameTag("a", "B")).rejects.toThrow(/already exists/);
    expect((await store.renameTag("a", "A")).name).toBe("A");
  });

  it("deleting a tag removes it from notes on disk and re-attaches its children", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    await store.createTag("python", ["programming"]);
    await store.createTag("async", ["python"]);
    const note = await store.createNote({ body: "x", tags: ["python", "async"] });
    await store.deleteTag("python");

    expect(store.getTag("python")).toBeUndefined();
    expect(store.getTag("async")?.parents).toEqual(["programming"]);

    const reopened = await MindStore.open(store.folder);
    expect(reopened.getTag("python")).toBeUndefined();
    expect(reopened.getTag("async")?.parents).toEqual(["programming"]);
    expect(reopened.getNote(note.id)?.tags).toEqual(["async"]);
  });

  it("refuses to delete or rename a tag that does not exist", async () => {
    const store = await createTestStore();
    await expect(store.deleteTag("ghost")).rejects.toBeInstanceOf(MindGraphError);
    await expect(store.renameTag("ghost", "x")).rejects.toBeInstanceOf(MindGraphError);
  });
});
