// Tests for MindStore.restoreGraphLayout: the store half of undo and redo.
import { afterEach, describe, expect, it } from "vitest";
import { snapshotOf } from "../../src/core/history";
import { createTestStore, readStoreFile, removeTestStores } from "./helpers";

afterEach(removeTestStores);

describe("restoreGraphLayout", () => {
  it("puts back an earlier layout (positions and arrows)", async () => {
    const store = await createTestStore();
    const graph = await store.createGraph("G");
    const a = await store.createNote({ body: "A" });
    const b = await store.createNote({ body: "B" });
    await store.placeNote(graph.id, a.id, 0, 0);
    await store.placeNote(graph.id, b.id, 200, 0);
    await store.connect(graph.id, a.id, b.id);
    const before = snapshotOf(store.getGraph(graph.id)!);

    await store.moveNotes(graph.id, [{ noteId: a.id, x: 999, y: 999 }]);
    await store.removeFromGraph(graph.id, [b.id]);
    await store.restoreGraphLayout(graph.id, before.placements, before.edges);

    const restored = store.getGraph(graph.id)!;
    expect(restored.placements).toEqual(before.placements);
    expect(restored.edges).toEqual(before.edges);
  });

  it("saves the restored layout to the graph file", async () => {
    const store = await createTestStore();
    const graph = await store.createGraph("G");
    const a = await store.createNote({ body: "A" });
    await store.restoreGraphLayout(graph.id, [{ noteId: a.id, x: 5, y: 6 }], []);
    expect(await readStoreFile(store, "graphs", graph.id + ".json")).toContain('"x": 5');
  });

  it("silently drops placements whose note no longer exists, and the arrows that needed them", async () => {
    const store = await createTestStore();
    const graph = await store.createGraph("G");
    const a = await store.createNote({ body: "A" });
    const b = await store.createNote({ body: "B" });
    await store.placeNote(graph.id, a.id, 0, 0);
    await store.placeNote(graph.id, b.id, 200, 0);
    await store.connect(graph.id, a.id, b.id);
    const before = snapshotOf(store.getGraph(graph.id)!);

    await store.deleteNote(b.id); // the note file is gone for good
    await store.restoreGraphLayout(graph.id, before.placements, before.edges);

    const restored = store.getGraph(graph.id)!;
    expect(restored.placements.map((p) => p.noteId)).toEqual([a.id]);
    expect(restored.edges).toEqual([]);
  });

  it("drops arrows whose ends are not placed, and repeated placements of one note", async () => {
    const store = await createTestStore();
    const graph = await store.createGraph("G");
    const a = await store.createNote({ body: "A" });
    const b = await store.createNote({ body: "B" });
    await store.restoreGraphLayout(
      graph.id,
      [
        { noteId: a.id, x: 0, y: 0 },
        { noteId: a.id, x: 50, y: 50 },
      ],
      [{ id: "e1", from: a.id, to: b.id }],
    );
    const restored = store.getGraph(graph.id)!;
    expect(restored.placements).toHaveLength(1);
    expect(restored.edges).toEqual([]);
  });

  it("keeps the graph's name and viewport, and rejects an unknown graph", async () => {
    const store = await createTestStore();
    const graph = await store.createGraph("Keep me");
    await store.saveViewport(graph.id, { x: 1, y: 2, zoom: 3 });
    await store.restoreGraphLayout(graph.id, [], []);
    expect(store.getGraph(graph.id)).toMatchObject({ name: "Keep me", viewport: { x: 1, y: 2, zoom: 3 } });
    await expect(store.restoreGraphLayout("nope", [], [])).rejects.toThrow(/doesn't exist/);
  });
});
