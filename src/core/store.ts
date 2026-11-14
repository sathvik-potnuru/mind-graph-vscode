/**
 * store.ts: MindStore, the one object that owns all Mind Graph data.
 *
 * Where it sits: the heart of `src/core/`. Later, the VS Code side
 * (`src/extension/`) creates ONE MindStore and calls its methods for every
 * action. Nothing else is allowed to write the store folder.
 * Talks to: types.ts, errors.ts, ids.ts, titles.ts, tagGraph.ts (tag rules),
 * graphOps.ts (graph rules), noteQueries.ts (search), storeFiles.ts (disk).
 *
 * How it works: everything is loaded into memory (`Map`s) when the store is
 * opened. Every changing method (1) checks the rules, (2) updates memory,
 * (3) saves ONLY the files that changed. Reading methods answer from memory,
 * so they are instant. If a rule is broken, a MindGraphError is thrown and
 * nothing has been changed.
 *
 * Getters return COPIES. If they handed out the store's own objects, any
 * caller doing `note.title = "x"` would silently change the store's data
 * without the rules running or the file being saved.
 *
 * TypeScript ideas in this file:
 *  - classes: `private`, `readonly`, `static`, constructors
 *  - `Map<K, V>` (a lookup table) and `Set`
 *  - async methods returning `Promise<T>`
 *  - `?? ` (use the right side when the left is undefined)
 *  - `as` (telling TypeScript a type it cannot work out itself)
 */

import * as path from "node:path";
import { MindGraphError } from "./errors";
import * as graphOps from "./graphOps";
import { newId } from "./ids";
import { noteMatchesQuery, sortNewestFirst } from "./noteQueries";
import * as files from "./storeFiles";
import * as tagGraph from "./tagGraph";
import { tagKey } from "./tagGraph";
import { defaultTitle } from "./titles";
import type { Edge, Graph, Id, NewNoteInput, Note, NoteChanges, NoteMove, Placement, PromoteMode, Tag, Viewport } from "./types";

// Copying helpers. `structuredClone` makes a deep copy (no shared parts).
function copyNote(note: Note): Note {
  return structuredClone(note);
}
function copyGraph(graph: Graph): Graph {
  return structuredClone(graph);
}
function copyTag(tag: Tag): Tag {
  return structuredClone(tag);
}

// Syntax notes for this file:
//  - `async` before a method means it can wait for slow work (disk access).
//    It then returns a `Promise<T>`: "a T that will arrive later".
//    `await somePromise` pauses until that value has arrived.
//  - `(n) => n.length > 3` is an "arrow function": a tiny nameless function.
//    `list.some(f)` asks "does f say yes for at least one item?".
//  - `[...map.values()]` turns the values of a Map into an ordinary array.
/** Opens a store folder and offers every read and write operation on it. */
export class MindStore {
  /** The folder this store lives in. `readonly` = can be set once, never changed. */
  readonly folder: string;

  // `private` = only code inside this class may touch these.
  private notes = new Map<Id, Note>();
  private graphs = new Map<Id, Graph>();
  private tags = new Map<string, Tag>(); // key: the tag's lower-case name

  // The constructor is private: use `MindStore.open(...)` instead, because
  // opening needs to wait for the disk and a constructor cannot be async.
  private constructor(folder: string) {
    this.folder = folder;
  }

  /**
   * Opens (and, if needed, creates) a store folder and loads everything.
   * `static` = called on the class itself: `MindStore.open("...")`.
   */
  static async open(folder: string): Promise<MindStore> {
    const store = new MindStore(path.resolve(folder));
    await files.ensureLayout(store.folder);
    await store.reload();
    return store;
  }

  /**
   * Re-reads everything from disk, replacing what is in memory.
   * Used when files were changed outside the extension.
   */
  async reload(): Promise<void> {
    const data = await files.readAll(this.folder);
    this.notes = new Map();
    this.graphs = new Map();
    this.tags = new Map();
    for (const note of data.notes) this.notes.set(note.id, note);
    for (const graph of data.graphs) this.graphs.set(graph.id, graph);
    for (const tag of data.tags) this.tags.set(tagKey(tag.name), tag);
    // Tags typed by hand in a note file but unknown to tags.json are created.
    let created = false;
    for (const note of this.notes.values()) {
      for (const name of note.tags) {
        if (!this.tags.has(tagKey(name))) {
          this.tags.set(tagKey(name), { name: name.trim(), parents: [] });
          created = true;
        }
      }
    }
    if (created) {
      await this.saveTags();
    }
  }

  // ---------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------

  /** All notes, newest first. */
  listNotes(): Note[] {
    return sortNewestFirst([...this.notes.values()].map(copyNote));
  }

  /** One note by id, or undefined. */
  getNote(id: Id): Note | undefined {
    const note = this.notes.get(id);
    return note ? copyNote(note) : undefined;
  }

  /** All graphs, sorted by name. */
  listGraphs(): Graph[] {
    const list = [...this.graphs.values()].map(copyGraph);
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** One graph by id, or undefined. */
  getGraph(id: Id): Graph | undefined {
    const graph = this.graphs.get(id);
    return graph ? copyGraph(graph) : undefined;
  }

  /** All tags, sorted by name. */
  listTags(): Tag[] {
    const list = [...this.tags.values()].map(copyTag);
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** One tag by name (case-insensitive), or undefined. */
  getTag(name: string): Tag | undefined {
    const tag = this.tags.get(tagKey(name));
    return tag ? copyTag(tag) : undefined;
  }

  /** The graphs (sorted by name) that have this note placed in them. */
  graphsContainingNote(noteId: Id): Graph[] {
    const result: Graph[] = [];
    for (const graph of this.graphs.values()) {
      if (graphOps.findPlacement(graph, noteId)) {
        result.push(copyGraph(graph));
      }
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Notes carrying the tag, newest first. With `includeDescendants` true,
   * notes carrying any sub-tag count too.
   */
  notesWithTag(tagName: string, includeDescendants: boolean): Note[] {
    const wanted = new Set<string>([tagKey(tagName)]);
    if (includeDescendants) {
      for (const child of tagGraph.getDescendants(this.tagList(), tagName)) {
        wanted.add(tagKey(child.name));
      }
    }
    const result: Note[] = [];
    for (const note of this.notes.values()) {
      if (note.tags.some((name) => wanted.has(tagKey(name)))) {
        result.push(copyNote(note));
      }
    }
    return sortNewestFirst(result);
  }

  /** How many notes `notesWithTag` would return. */
  countNotesWithTag(tagName: string, includeDescendants: boolean): number {
    return this.notesWithTag(tagName, includeDescendants).length;
  }

  /** Notes whose title, body or tag names contain the text (any case). Empty text gives all notes. */
  searchNotes(query: string): Note[] {
    const result: Note[] = [];
    for (const note of this.notes.values()) {
      if (noteMatchesQuery(note, query)) {
        result.push(copyNote(note));
      }
    }
    return sortNewestFirst(result);
  }

  // ---------------------------------------------------------------------
  // Notes
  // ---------------------------------------------------------------------

  /** Creates a note. Unknown tags are created too. Returns the new note. */
  async createNote(input: NewNoteInput): Promise<Note> {
    const tagNames = this.resolveTags(input.tags ?? []);
    const now = new Date().toISOString();
    const given = input.title?.trim();
    const note: Note = {
      id: newId(),
      title: given ? given : defaultTitle(input.body, input.source),
      body: input.body,
      tags: tagNames.names,
      created: now,
      updated: now,
    };
    if (input.source) {
      note.source = structuredClone(input.source);
    }
    this.notes.set(note.id, note);
    await files.saveNoteFile(this.folder, note);
    if (tagNames.createdAny) await this.saveTags();
    return copyNote(note);
  }

  /** Changes a note's title, body and/or tags, and sets `updated` to now. An empty title becomes the default title. */
  async updateNote(id: Id, changes: NoteChanges): Promise<Note> {
    const note = this.requireNote(id);
    const tagNames = changes.tags ? this.resolveTags(changes.tags) : undefined;
    if (changes.body !== undefined) note.body = changes.body;
    if (changes.title !== undefined) {
      const given = changes.title.trim();
      note.title = given ? given : defaultTitle(note.body, note.source);
    }
    if (tagNames) note.tags = tagNames.names;
    note.updated = new Date().toISOString();
    await files.saveNoteFile(this.folder, note);
    if (tagNames?.createdAny) await this.saveTags();
    return copyNote(note);
  }

  /** Deletes the note file and removes its placements and edges from EVERY graph. */
  async deleteNote(id: Id): Promise<void> {
    this.requireNote(id);
    const changedGraphs: Graph[] = [];
    for (const graph of this.graphs.values()) {
      const touchesEdge = graph.edges.some((e) => e.from === id || e.to === id);
      if (graphOps.findPlacement(graph, id) || touchesEdge) {
        graphOps.removePlacements(graph, [id]);
        changedGraphs.push(graph);
      }
    }
    this.notes.delete(id);
    await files.deleteNoteFile(this.folder, id);
    for (const graph of changedGraphs) {
      await files.saveGraphFile(this.folder, graph);
    }
  }

  // ---------------------------------------------------------------------
  // Graphs
  // ---------------------------------------------------------------------

  /** Creates an empty graph. Names must be non-empty and unique (ignoring case). */
  async createGraph(name: string): Promise<Graph> {
    const cleanName = this.checkGraphName(name, undefined);
    const graph: Graph = { id: newId(), name: cleanName, placements: [], edges: [] };
    this.graphs.set(graph.id, graph);
    await this.saveGraph(graph);
    return copyGraph(graph);
  }

  /** Renames a graph (same rules as createGraph). */
  async renameGraph(id: Id, name: string): Promise<Graph> {
    const graph = this.requireGraph(id);
    graph.name = this.checkGraphName(name, id);
    await this.saveGraph(graph);
    return copyGraph(graph);
  }

  /** Deletes a graph's file. Its notes are never deleted. */
  async deleteGraph(id: Id): Promise<void> {
    this.requireGraph(id);
    this.graphs.delete(id);
    await files.deleteGraphFile(this.folder, id);
  }

  // ---------------------------------------------------------------------
  // Placements
  // ---------------------------------------------------------------------

  /** Puts an existing note on a graph at (x, y). */
  async placeNote(graphId: Id, noteId: Id, x: number, y: number): Promise<Placement> {
    const graph = this.requireGraph(graphId);
    this.requireNote(noteId);
    const placement = graphOps.addPlacement(graph, noteId, x, y);
    await this.saveGraph(graph);
    return { ...placement };
  }

  /** Moves several notes at once. If any is not on the graph, none are moved. */
  async moveNotes(graphId: Id, moves: NoteMove[]): Promise<void> {
    const graph = this.requireGraph(graphId);
    for (const move of moves) graphOps.requirePlacement(graph, move.noteId);
    for (const move of moves) {
      const placement = graphOps.requirePlacement(graph, move.noteId);
      placement.x = move.x;
      placement.y = move.y;
    }
    await this.saveGraph(graph);
  }

  /** Sets the size of a card. */
  async resizeNote(graphId: Id, noteId: Id, width: number, height: number): Promise<void> {
    const graph = this.requireGraph(graphId);
    const placement = graphOps.requirePlacement(graph, noteId);
    placement.width = width;
    placement.height = height;
    await this.saveGraph(graph);
  }

  /** Takes notes off a graph, together with that graph's edges touching them. The notes stay in the store. */
  async removeFromGraph(graphId: Id, noteIds: Id[]): Promise<void> {
    const graph = this.requireGraph(graphId);
    graphOps.removePlacements(graph, noteIds);
    await this.saveGraph(graph);
  }

  /**
   * Replaces a graph's placements and edges with the given ones (used by undo and redo). Anything
   * that no longer makes sense is silently dropped: placements whose note no longer exists (or that
   * repeat a note), and arrows whose ends are not both placed. The graph's name and viewport are kept.
   */
  async restoreGraphLayout(graphId: Id, placements: Placement[], edges: Edge[]): Promise<void> {
    const graph = this.requireGraph(graphId);
    const kept: Placement[] = [];
    const placedIds = new Set<Id>();
    for (const placement of placements) {
      if (this.notes.has(placement.noteId) && !placedIds.has(placement.noteId)) {
        kept.push({ ...placement });
        placedIds.add(placement.noteId);
      }
    }
    const keptEdges: Edge[] = [];
    for (const edge of edges) {
      if (placedIds.has(edge.from) && placedIds.has(edge.to)) keptEdges.push({ ...edge });
    }
    graph.placements = kept;
    graph.edges = keptEdges;
    await this.saveGraph(graph);
  }

  /** Remembers where the user was looking on the canvas. */
  async saveViewport(graphId: Id, viewport: Viewport): Promise<void> {
    const graph = this.requireGraph(graphId);
    graph.viewport = { ...viewport };
    await this.saveGraph(graph);
  }

  // ---------------------------------------------------------------------
  // Edges
  // ---------------------------------------------------------------------

  /** Adds an arrow between two notes that are both placed in the graph. */
  async connect(graphId: Id, fromId: Id, toId: Id, text?: string): Promise<Edge> {
    const graph = this.requireGraph(graphId);
    const edge = graphOps.addEdge(graph, fromId, toId, text);
    await this.saveGraph(graph);
    return { ...edge };
  }

  /** Changes an arrow's label. Empty text removes the label. */
  async updateEdgeText(graphId: Id, edgeId: Id, text: string): Promise<Edge> {
    const graph = this.requireGraph(graphId);
    const edge = graphOps.setEdgeText(graph, edgeId, text);
    await this.saveGraph(graph);
    return { ...edge };
  }

  /** Flips an arrow's direction. */
  async reverseEdge(graphId: Id, edgeId: Id): Promise<Edge> {
    const graph = this.requireGraph(graphId);
    const edge = graphOps.reverseEdgeIn(graph, edgeId);
    await this.saveGraph(graph);
    return { ...edge };
  }

  /** Deletes an arrow. */
  async deleteEdge(graphId: Id, edgeId: Id): Promise<void> {
    const graph = this.requireGraph(graphId);
    graphOps.removeEdge(graph, edgeId);
    await this.saveGraph(graph);
  }

  /**
   * Turns an arrow into a note whose body is the arrow's text. The note
   * is placed halfway between the two notes.
   *  - "beside": the arrow stays, the note sits 80px below the middle.
   *  - "split":  A->B is replaced by A->note->B (no text on the new arrows).
   */
  async promoteEdge(graphId: Id, edgeId: Id, mode: PromoteMode): Promise<Note> {
    const graph = this.requireGraph(graphId);
    const edge = graphOps.requireEdge(graph, edgeId);
    const fromId = edge.from;
    const toId = edge.to;
    const a = graphOps.requirePlacement(graph, fromId);
    const b = graphOps.requirePlacement(graph, toId);
    const middleX = (a.x + b.x) / 2;
    const middleY = (a.y + b.y) / 2;

    const note = await this.createNote({ body: edge.text ?? "" });
    if (mode === "beside") {
      graphOps.addPlacement(graph, note.id, middleX, middleY + 80);
    } else {
      graphOps.addPlacement(graph, note.id, middleX, middleY);
      graphOps.removeEdge(graph, edgeId);
      graphOps.addEdge(graph, fromId, note.id);
      graphOps.addEdge(graph, note.id, toId);
    }
    await this.saveGraph(graph);
    return note;
  }

  // ---------------------------------------------------------------------
  // Tags
  // ---------------------------------------------------------------------

  /** Creates a tag, optionally under existing parent tags. */
  async createTag(name: string, parents: string[] = []): Promise<Tag> {
    const cleanName = this.checkTagName(name);
    if (this.tags.has(tagKey(cleanName))) {
      throw new MindGraphError(`A tag called "${cleanName}" already exists.`);
    }
    const parentNames: string[] = [];
    for (const parentName of parents) {
      const parent = this.requireTag(parentName);
      if (!parentNames.includes(parent.name)) parentNames.push(parent.name);
    }
    const tag: Tag = { name: cleanName, parents: parentNames };
    this.tags.set(tagKey(cleanName), tag);
    await this.saveTags();
    return copyTag(tag);
  }

  /**
   * Renames a tag everywhere: in tags.json (including other tags' parent
   * lists) and in every note that uses it. A change of letter case only
   * ("async" to "Async") is allowed.
   */
  async renameTag(oldName: string, newName: string): Promise<Tag> {
    const old = this.requireTag(oldName);
    const cleanName = this.checkTagName(newName);
    if (tagKey(cleanName) !== tagKey(old.name) && this.tags.has(tagKey(cleanName))) {
      throw new MindGraphError(`A tag called "${cleanName}" already exists.`);
    }
    const oldKey = tagKey(old.name);
    this.setTagList(tagGraph.renameTagInList(this.tagList(), old.name, cleanName));
    for (const note of this.notes.values()) {
      if (note.tags.some((n) => tagKey(n) === oldKey)) {
        note.tags = note.tags.map((n) => (tagKey(n) === oldKey ? cleanName : n));
        await files.saveNoteFile(this.folder, note);
      }
    }
    await this.saveTags();
    return copyTag(this.requireTag(cleanName));
  }

  /** Sets (or, with undefined, clears) a tag's colour. */
  async setTagColor(name: string, color: string | undefined): Promise<Tag> {
    const tag = this.requireTag(name);
    if (color === undefined) {
      delete tag.color;
    } else {
      tag.color = color;
    }
    await this.saveTags();
    return copyTag(tag);
  }

  /** Makes `parentName` a parent of `name`, unless that would create a cycle. */
  async addTagParent(name: string, parentName: string): Promise<Tag> {
    const tag = this.requireTag(name);
    const parent = this.requireTag(parentName);
    if (tagGraph.sameTagName(tag.name, parent.name)) {
      throw new MindGraphError(`Can't make "${tag.name}" a parent of itself.`);
    }
    if (tagGraph.wouldCreateCycle(this.tagList(), tag.name, parent.name)) {
      throw new MindGraphError(
        `Can't make "${parent.name}" a parent of "${tag.name}": "${tag.name}" is already above "${parent.name}".`,
      );
    }
    this.setTagList(tagGraph.addParent(this.tagList(), tag.name, parent.name));
    await this.saveTags();
    return copyTag(this.requireTag(tag.name));
  }

  /** Removes a parent link. */
  async removeTagParent(name: string, parentName: string): Promise<Tag> {
    const tag = this.requireTag(name);
    this.setTagList(tagGraph.removeParent(this.tagList(), tag.name, parentName));
    await this.saveTags();
    return copyTag(this.requireTag(tag.name));
  }

  /** Deletes a tag from tags.json and from every note. Its children move up to its parents. */
  async deleteTag(name: string): Promise<void> {
    const tag = this.requireTag(name);
    const key = tagKey(tag.name);
    this.setTagList(tagGraph.removeTagFromList(this.tagList(), tag.name));
    for (const note of this.notes.values()) {
      if (note.tags.some((n) => tagKey(n) === key)) {
        note.tags = note.tags.filter((n) => tagKey(n) !== key);
        await files.saveNoteFile(this.folder, note);
      }
    }
    await this.saveTags();
  }

  // ---------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------

  private requireNote(id: Id): Note {
    const note = this.notes.get(id);
    if (!note) throw new MindGraphError("That note doesn't exist (it may have been deleted).");
    return note;
  }

  private requireGraph(id: Id): Graph {
    const graph = this.graphs.get(id);
    if (!graph) throw new MindGraphError("That graph doesn't exist (it may have been deleted).");
    return graph;
  }

  private requireTag(name: string): Tag {
    const tag = this.tags.get(tagKey(name));
    if (!tag) throw new MindGraphError(`The tag "${name}" doesn't exist.`);
    return tag;
  }

  private tagList(): Tag[] {
    return [...this.tags.values()];
  }

  private setTagList(list: Tag[]): void {
    this.tags = new Map();
    for (const tag of list) this.tags.set(tagKey(tag.name), tag);
  }

  private checkTagName(name: string): string {
    const problem = tagGraph.validateTagName(name);
    if (problem) throw new MindGraphError(problem);
    return name.trim();
  }

  private checkGraphName(name: string, ownId: Id | undefined): string {
    const cleanName = name.trim();
    if (cleanName === "") throw new MindGraphError("A graph name can't be empty.");
    for (const graph of this.graphs.values()) {
      if (graph.id !== ownId && graph.name.toLowerCase() === cleanName.toLowerCase()) {
        throw new MindGraphError(`A graph called "${graph.name}" already exists.`);
      }
    }
    return cleanName;
  }

  /**
   * Checks a list of tag names, creates the unknown ones in memory, and
   * returns the names in their official spelling without duplicates.
   * The caller must save tags.json when `createdAny` is true.
   */
  private resolveTags(names: string[]): { names: string[]; createdAny: boolean } {
    for (const name of names) this.checkTagName(name); // check ALL before changing anything
    const result: string[] = [];
    let createdAny = false;
    for (const name of names) {
      let tag = this.tags.get(tagKey(name));
      if (!tag) {
        tag = { name: name.trim(), parents: [] };
        this.tags.set(tagKey(name), tag);
        createdAny = true;
      }
      if (!result.includes(tag.name)) result.push(tag.name);
    }
    return { names: result, createdAny };
  }

  private async saveGraph(graph: Graph): Promise<void> {
    await files.saveGraphFile(this.folder, graph);
  }

  private async saveTags(): Promise<void> {
    await files.saveTagsFile(this.folder, this.listTags());
  }
}
