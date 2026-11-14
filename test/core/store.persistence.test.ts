// Tests for MindStore: opening a folder, loading from disk, hand-edited files and reload.
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MindGraphError } from "../../src/core/errors";
import { MindStore } from "../../src/core/store";
import { createTestStore, readStoreFile, removeTestStores, uniqueFolder } from "./helpers";

afterEach(removeTestStores);

describe("opening a store", () => {
  it("creates the folder layout when it is missing", async () => {
    const folder = uniqueFolder();
    await MindStore.open(folder);
    expect((await fs.stat(path.join(folder, "notes"))).isDirectory()).toBe(true);
    expect((await fs.stat(path.join(folder, "graphs"))).isDirectory()).toBe(true);
    expect(JSON.parse(await fs.readFile(path.join(folder, "tags.json"), "utf8"))).toEqual({ tags: [] });
    expect(JSON.parse(await fs.readFile(path.join(folder, ".mindgraph.json"), "utf8"))).toEqual({ formatVersion: 1 });
  });

  it("exposes the folder it was opened with", async () => {
    const store = await createTestStore();
    expect((await fs.stat(store.folder)).isDirectory()).toBe(true);
  });

  it("refuses a store made by a newer format version", async () => {
    const folder = uniqueFolder();
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, ".mindgraph.json"), '{"formatVersion": 99}');
    await expect(MindStore.open(folder)).rejects.toBeInstanceOf(MindGraphError);
  });

  it("explains which file is broken instead of overwriting it", async () => {
    const folder = uniqueFolder();
    await MindStore.open(folder);
    await fs.writeFile(path.join(folder, "tags.json"), "{ not json");
    await expect(MindStore.open(folder)).rejects.toThrow(/tags\.json/);
    expect(await fs.readFile(path.join(folder, "tags.json"), "utf8")).toBe("{ not json");
  });
});

describe("data survives closing and reopening", () => {
  it("keeps notes, graphs, placements, edges, viewport and tags", async () => {
    const store = await createTestStore();
    await store.createTag("programming");
    const note = await store.createNote({
      body: "```ts\ncode\n```",
      tags: ["programming", "extra"],
      source: { repo: "r", path: "src/a.ts", lines: [3, 9], language: "typescript" },
    });
    const other = await store.createNote({ body: "other" });
    const graph = await store.createGraph("My graph");
    await store.placeNote(graph.id, note.id, 10, 20);
    await store.placeNote(graph.id, other.id, 300, 20);
    await store.resizeNote(graph.id, note.id, 250, 150);
    const edge = await store.connect(graph.id, note.id, other.id, "leads to");
    await store.saveViewport(graph.id, { x: 5, y: 6, zoom: 2 });

    const reopened = await MindStore.open(store.folder);
    expect(reopened.getNote(note.id)).toEqual(store.getNote(note.id));
    expect(reopened.getGraph(graph.id)).toEqual(store.getGraph(graph.id));
    expect(reopened.getGraph(graph.id)?.edges[0]).toEqual(edge);
    expect(reopened.listTags()).toEqual(store.listTags());
    expect(reopened.getNote(note.id)?.source?.lines).toEqual([3, 9]);
  });
});

describe("hand-edited files", () => {
  it("creates tags found in a note file but missing from tags.json, and saves tags.json", async () => {
    const folder = uniqueFolder();
    await MindStore.open(folder);
    await fs.writeFile(
      path.join(folder, "notes", "01HANDMADE.md"),
      "---\nid: 01HANDMADE\ntitle: By hand\ntags: [surprise, other]\n---\nHello",
    );
    const store = await MindStore.open(folder);
    expect(store.getTag("surprise")).toEqual({ name: "surprise", parents: [] });
    expect(store.getTag("other")).toBeDefined();
    const saved = JSON.parse(await fs.readFile(path.join(folder, "tags.json"), "utf8"));
    expect(saved.tags.map((t: { name: string }) => t.name).sort()).toEqual(["other", "surprise"]);
  });

  it("loads a note file with no frontmatter, using its file name as id", async () => {
    const folder = uniqueFolder();
    await MindStore.open(folder);
    await fs.writeFile(path.join(folder, "notes", "plain.md"), "Just text");
    const store = await MindStore.open(folder);
    expect(store.getNote("plain")?.body).toBe("Just text");
    expect(store.getNote("plain")?.title).toBe("Just text");
  });

  it("keeps placements that point at missing notes", async () => {
    const store = await createTestStore();
    const note = await store.createNote({ body: "x" });
    const graph = await store.createGraph("G");
    await store.placeNote(graph.id, note.id, 1, 2);
    await fs.rm(path.join(store.folder, "notes", note.id + ".md"));

    const reopened = await MindStore.open(store.folder);
    expect(reopened.getNote(note.id)).toBeUndefined();
    expect(reopened.getGraph(graph.id)?.placements.map((p) => p.noteId)).toEqual([note.id]);
  });

  it("reload() picks up changes made outside the store", async () => {
    const store = await createTestStore();
    expect(store.listNotes()).toEqual([]);
    await fs.writeFile(path.join(store.folder, "notes", "late.md"), "---\ntags: [fresh]\n---\nadded later");
    await store.reload();
    expect(store.getNote("late")?.body).toBe("added later");
    expect(store.getTag("fresh")).toBeDefined();
    expect(await readStoreFile(store, "tags.json")).toContain("fresh");
  });
});
