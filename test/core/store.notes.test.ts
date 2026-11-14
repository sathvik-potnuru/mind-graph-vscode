// Tests for MindStore: notes, searching and the "getters return copies" rule.
import { afterEach, describe, expect, it } from "vitest";
import { MindGraphError } from "../../src/core/errors";
import { createTestStore, readStoreFile, removeTestStores } from "./helpers";

afterEach(removeTestStores);

describe("creating notes", () => {
  it("creates a note with a default title taken from the body", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "# Where is the token refreshed?\nmore" });
    expect(note.title).toBe("Where is the token refreshed?");
    expect(note.id.length).toBeGreaterThan(10);
    expect(store.getNote(note.id)).toEqual(note);
  });

  it("uses a given title instead of the default one", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "text", title: "  My title " });
    expect(note.title).toBe("My title");
  });

  it("titles a code note as file name and first line", async () => {
    const store = await createTestStore();
    const note = await store.createNote({
      body: "```ts\nx\n```",
      source: { path: "src/net/retry.ts", lines: [40, 52], language: "typescript" },
    });
    expect(note.title).toBe("retry.ts:40");
    expect(note.source?.path).toBe("src/net/retry.ts");
  });

  it("titles an empty note Untitled", async () => {
    const store = await createTestStore();
    expect((await store.createNote({ body: "" })).title).toBe("Untitled");
  });

  it("saves the note as notes/<id>.md", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "hello", tags: ["greeting"] });
    const text = await readStoreFile(store, "notes", note.id + ".md");
    expect(text).toContain("tags: [greeting]");
    expect(text.endsWith("hello")).toBe(true);
  });

  it("creates unknown tags automatically and reuses the official spelling", async () => {
    const store = await createTestStore();
    await store.createTag("TypeScript");
    const note = await store.createNote({ body: "x", tags: ["typescript", "new-tag", "NEW-TAG"] });
    expect(note.tags).toEqual(["TypeScript", "new-tag"]);
    expect(store.getTag("new-tag")).toBeDefined();
    expect(await readStoreFile(store, "tags.json")).toContain("new-tag");
  });

  it("rejects an invalid tag name without creating the note", async () => {
    const store = await createTestStore();
    await expect(store.createNote({ body: "x", tags: ["fine", "bad,name"] })).rejects.toBeInstanceOf(MindGraphError);
    expect(store.listNotes()).toEqual([]);
    expect(store.getTag("fine")).toBeUndefined();
  });
});

describe("updating and deleting notes", () => {
  it("updates title, body and tags and moves the updated time forward", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "old" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const changed = await store.updateNote(note.id, { title: "New", body: "new body", tags: ["fresh"] });
    expect(changed.title).toBe("New");
    expect(changed.body).toBe("new body");
    expect(changed.tags).toEqual(["fresh"]);
    expect(changed.created).toBe(note.created);
    expect(changed.updated > note.updated).toBe(true);
    expect(store.getTag("fresh")).toBeDefined();
  });

  it("keeps fields that are not mentioned", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "keep me", tags: ["a"] });
    const changed = await store.updateNote(note.id, { title: "Only title" });
    expect(changed.body).toBe("keep me");
    expect(changed.tags).toEqual(["a"]);
  });

  it("falls back to the default title when the title is emptied", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "Some text", title: "Custom" });
    const changed = await store.updateNote(note.id, { title: "  " });
    expect(changed.title).toBe("Some text");
  });

  it("refuses to update a note that does not exist", async () => {
    const store = await createTestStore();
    await expect(store.updateNote("nope", { body: "x" })).rejects.toBeInstanceOf(MindGraphError);
  });

  it("deletes the note file", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "bye" });
    await store.deleteNote(note.id);
    expect(store.getNote(note.id)).toBeUndefined();
    await expect(readStoreFile(store, "notes", note.id + ".md")).rejects.toThrow();
  });

  it("removes the note's placements and edges from every graph", async () => {
    const store = await createTestStore();
    const a = await store.createNote({ body: "A" });
    const b = await store.createNote({ body: "B" });
    const c = await store.createNote({ body: "C" });
    const g1 = await store.createGraph("One");
    const g2 = await store.createGraph("Two");
    for (const g of [g1, g2]) {
      await store.placeNote(g.id, a.id, 0, 0);
      await store.placeNote(g.id, b.id, 100, 0);
    }
    await store.placeNote(g2.id, c.id, 200, 0);
    await store.connect(g1.id, a.id, b.id);
    await store.connect(g2.id, b.id, a.id);
    await store.connect(g2.id, b.id, c.id);

    await store.deleteNote(a.id);

    const after1 = store.getGraph(g1.id);
    const after2 = store.getGraph(g2.id);
    expect(after1?.placements.map((p) => p.noteId)).toEqual([b.id]);
    expect(after1?.edges).toEqual([]);
    expect(after2?.placements.map((p) => p.noteId).sort()).toEqual([b.id, c.id].sort());
    expect(after2?.edges.length).toBe(1);
    expect(after2?.edges[0].to).toBe(c.id);
  });
});

describe("listing and searching", () => {
  it("lists notes newest first", async () => {
    const store = await createTestStore();
    const first = await store.createNote({ body: "first" });
    await new Promise((resolve) => setTimeout(resolve, 3));
    const second = await store.createNote({ body: "second" });
    expect(store.listNotes().map((n) => n.id)).toEqual([second.id, first.id]);
  });

  it("searches title, body and tag names ignoring case", async () => {
    const store = await createTestStore();
    const a = await store.createNote({ body: "Exponential BACKOFF", title: "Retry" });
    const b = await store.createNote({ body: "unrelated", tags: ["Networking"] });
    await store.createNote({ body: "nothing" });
    expect(store.searchNotes("backoff").map((n) => n.id)).toEqual([a.id]);
    expect(store.searchNotes("retry").map((n) => n.id)).toEqual([a.id]);
    expect(store.searchNotes("network").map((n) => n.id)).toEqual([b.id]);
  });

  it("returns every note for an empty search", async () => {
    const store = await createTestStore();
    await store.createNote({ body: "a" });
    await store.createNote({ body: "b" });
    expect(store.searchNotes("").length).toBe(2);
    expect(store.searchNotes("   ").length).toBe(2);
  });

  it("finds the graphs that contain a note, sorted by name", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "x" });
    const zeta = await store.createGraph("Zeta");
    const alpha = await store.createGraph("Alpha");
    await store.createGraph("Empty");
    await store.placeNote(zeta.id, note.id, 0, 0);
    await store.placeNote(alpha.id, note.id, 0, 0);
    expect(store.graphsContainingNote(note.id).map((g) => g.name)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("getters return copies", () => {
  it("does not let callers change the store by editing a returned note", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "original", tags: ["t"] });
    const copy = store.getNote(note.id);
    if (!copy) throw new Error("note should exist");
    copy.body = "hacked";
    copy.tags.push("sneaky");
    expect(store.getNote(note.id)?.body).toBe("original");
    expect(store.getNote(note.id)?.tags).toEqual(["t"]);
  });

  it("does not let callers change the store by editing a returned graph or tag", async () => {
    const store = await createTestStore();
    const graph = await store.createGraph("G");
    graph.name = "hacked";
    graph.placements.push({ noteId: "x", x: 0, y: 0 });
    expect(store.getGraph(graph.id)?.name).toBe("G");
    expect(store.getGraph(graph.id)?.placements).toEqual([]);
    const tag = await store.createTag("t");
    tag.parents.push("zzz");
    expect(store.getTag("t")?.parents).toEqual([]);
  });
});
