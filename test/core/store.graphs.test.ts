// Tests for MindStore: graphs, placements, edges and promoting an edge to a note.
import { afterEach, describe, expect, it } from "vitest";
import { MindGraphError } from "../../src/core/errors";
import type { MindStore } from "../../src/core/store";
import { createTestStore, readStoreFile, removeTestStores } from "./helpers";

afterEach(removeTestStores);

// A graph with two placed notes A (0,0) and B (200,100).
async function twoNotesInGraph(store: MindStore): Promise<{ graphId: string; a: string; b: string }> {
  const graph = await store.createGraph("Test graph");
  const a = await store.createNote({ body: "A" });
  const b = await store.createNote({ body: "B" });
  await store.placeNote(graph.id, a.id, 0, 0);
  await store.placeNote(graph.id, b.id, 200, 100);
  return { graphId: graph.id, a: a.id, b: b.id };
}

describe("graphs", () => {
  it("creates, lists (sorted by name) and saves graphs", async () => {
    const store = await createTestStore();
    const b = await store.createGraph("Banana");
    await store.createGraph("apple");
    expect(store.listGraphs().map((g) => g.name)).toEqual(["apple", "Banana"]);
    expect(await readStoreFile(store, "graphs", b.id + ".json")).toContain('"name": "Banana"');
  });

  it("rejects empty graph names", async () => {
    const store = await createTestStore();
    await expect(store.createGraph("   ")).rejects.toBeInstanceOf(MindGraphError);
  });

  it("rejects duplicate graph names ignoring case", async () => {
    const store = await createTestStore();
    await store.createGraph("Auth flow");
    await expect(store.createGraph("auth FLOW")).rejects.toThrow(/already exists/);
  });

  it("renames a graph, allowing a case-only change", async () => {
    const store = await createTestStore();
    const g = await store.createGraph("auth");
    expect((await store.renameGraph(g.id, "Auth")).name).toBe("Auth");
    await store.createGraph("Other");
    await expect(store.renameGraph(g.id, "other")).rejects.toBeInstanceOf(MindGraphError);
  });

  it("deletes a graph but never its notes", async () => {
    const store = await createTestStore();
    const { graphId, a } = await twoNotesInGraph(store);
    await store.deleteGraph(graphId);
    expect(store.getGraph(graphId)).toBeUndefined();
    expect(store.getNote(a)).toBeDefined();
    await expect(readStoreFile(store, "graphs", graphId + ".json")).rejects.toThrow();
  });
});

describe("placements", () => {
  it("places a note at a position", async () => {
    const store = await createTestStore();
    const { graphId, b } = await twoNotesInGraph(store);
    const placement = store.getGraph(graphId)?.placements.find((p) => p.noteId === b);
    expect(placement).toEqual({ noteId: b, x: 200, y: 100 });
  });

  it("rejects placing a note that does not exist", async () => {
    const store = await createTestStore();
    const g = await store.createGraph("G");
    await expect(store.placeNote(g.id, "missing", 0, 0)).rejects.toBeInstanceOf(MindGraphError);
  });

  it("rejects placing the same note twice in one graph", async () => {
    const store = await createTestStore();
    const { graphId, a } = await twoNotesInGraph(store);
    await expect(store.placeNote(graphId, a, 5, 5)).rejects.toThrow(/already in the graph/);
  });

  it("lets one note live in several graphs", async () => {
    const store = await createTestStore();
    const { a } = await twoNotesInGraph(store);
    const other = await store.createGraph("Other");
    await store.placeNote(other.id, a, 1, 1);
    expect(store.graphsContainingNote(a).length).toBe(2);
  });

  it("moves several notes at once", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    await store.moveNotes(graphId, [
      { noteId: a, x: 10, y: 20 },
      { noteId: b, x: 30, y: 40 },
    ]);
    const placements = store.getGraph(graphId)?.placements;
    expect(placements?.[0]).toMatchObject({ x: 10, y: 20 });
    expect(placements?.[1]).toMatchObject({ x: 30, y: 40 });
  });

  it("moves nothing when one of the notes is not in the graph", async () => {
    const store = await createTestStore();
    const { graphId, a } = await twoNotesInGraph(store);
    await expect(
      store.moveNotes(graphId, [
        { noteId: a, x: 999, y: 999 },
        { noteId: "ghost", x: 1, y: 1 },
      ]),
    ).rejects.toBeInstanceOf(MindGraphError);
    expect(store.getGraph(graphId)?.placements[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("resizes a card", async () => {
    const store = await createTestStore();
    const { graphId, a } = await twoNotesInGraph(store);
    await store.resizeNote(graphId, a, 320, 240);
    expect(store.getGraph(graphId)?.placements[0]).toMatchObject({ width: 320, height: 240 });
  });

  it("removes notes from a graph together with that graph's edges, but keeps the notes", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    await store.connect(graphId, a, b);
    await store.removeFromGraph(graphId, [a]);
    const graph = store.getGraph(graphId);
    expect(graph?.placements.map((p) => p.noteId)).toEqual([b]);
    expect(graph?.edges).toEqual([]);
    expect(store.getNote(a)).toBeDefined();
  });

  it("saves the viewport", async () => {
    const store = await createTestStore();
    const { graphId } = await twoNotesInGraph(store);
    await store.saveViewport(graphId, { x: -50, y: 20, zoom: 1.5 });
    expect(store.getGraph(graphId)?.viewport).toEqual({ x: -50, y: 20, zoom: 1.5 });
  });
});

describe("edges", () => {
  it("connects two placed notes, with or without text", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b, "  called after login  ");
    expect(edge).toMatchObject({ from: a, to: b, text: "called after login" });
    const plain = await store.connect(graphId, b, a);
    expect("text" in plain).toBe(false);
  });

  it("rejects an edge from a note to itself", async () => {
    const store = await createTestStore();
    const { graphId, a } = await twoNotesInGraph(store);
    await expect(store.connect(graphId, a, a)).rejects.toThrow(/itself/);
  });

  it("rejects a duplicate edge in the same direction", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    await store.connect(graphId, a, b);
    await expect(store.connect(graphId, a, b)).rejects.toThrow(/already connected/);
  });

  it("rejects an edge to a note that is not placed in the graph", async () => {
    const store = await createTestStore();
    const { graphId, a } = await twoNotesInGraph(store);
    const outsider = await store.createNote({ body: "outside" });
    await expect(store.connect(graphId, a, outsider.id)).rejects.toBeInstanceOf(MindGraphError);
  });

  it("updates edge text, and empty text removes it", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b, "first");
    expect((await store.updateEdgeText(graphId, edge.id, "second")).text).toBe("second");
    const cleared = await store.updateEdgeText(graphId, edge.id, "   ");
    expect("text" in cleared).toBe(false);
    expect("text" in (store.getGraph(graphId)?.edges[0] ?? {})).toBe(false);
  });

  it("reverses an edge", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b);
    const reversed = await store.reverseEdge(graphId, edge.id);
    expect(reversed).toMatchObject({ from: b, to: a });
  });

  it("refuses to reverse an edge when the opposite edge already exists", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b);
    await store.connect(graphId, b, a);
    await expect(store.reverseEdge(graphId, edge.id)).rejects.toBeInstanceOf(MindGraphError);
  });

  it("deletes an edge", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b);
    await store.deleteEdge(graphId, edge.id);
    expect(store.getGraph(graphId)?.edges).toEqual([]);
    await expect(store.deleteEdge(graphId, edge.id)).rejects.toBeInstanceOf(MindGraphError);
  });
});

describe("promoteEdge", () => {
  it("beside: keeps the edge and places a new note 80px below the midpoint", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b, "why this way?");
    const note = await store.promoteEdge(graphId, edge.id, "beside");
    expect(note.body).toBe("why this way?");
    const graph = store.getGraph(graphId);
    expect(graph?.edges.length).toBe(1);
    const placement = graph?.placements.find((p) => p.noteId === note.id);
    expect(placement).toMatchObject({ x: 100, y: 50 + 80 });
    expect(store.getNote(note.id)).toBeDefined();
  });

  it("split: replaces A to B with A to N and N to B without text", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b, "middle step");
    const note = await store.promoteEdge(graphId, edge.id, "split");
    const graph = store.getGraph(graphId);
    expect(graph?.edges.length).toBe(2);
    expect(graph?.edges.find((e) => e.from === a && e.to === note.id)).toBeDefined();
    expect(graph?.edges.find((e) => e.from === note.id && e.to === b)).toBeDefined();
    expect(graph?.edges.some((e) => e.from === a && e.to === b)).toBe(false);
    expect(graph?.edges.every((e) => !("text" in e))).toBe(true);
    expect(graph?.placements.find((p) => p.noteId === note.id)).toMatchObject({ x: 100, y: 50 });
  });

  it("makes an empty note when the edge has no text", async () => {
    const store = await createTestStore();
    const { graphId, a, b } = await twoNotesInGraph(store);
    const edge = await store.connect(graphId, a, b);
    const note = await store.promoteEdge(graphId, edge.id, "beside");
    expect(note.body).toBe("");
    expect(note.title).toBe("Untitled");
  });
});
