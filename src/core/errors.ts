/**
 * errors.ts: one special kind of error for problems the USER should see.
 *
 * Where it sits: `src/core/`. The store throws it when a rule is broken
 * (a cycle, a duplicate name, a missing note...). The VS Code side (later
 * milestones) catches it and shows `message` in a popup.
 * Talks to: store.ts and tagGraph.ts throw it.
 *
 * TypeScript ideas in this file:
 *  - classes
 *  - `extends` (building on an existing class)
 *  - constructors and `super`
 */

// A "class" is a blueprint for objects: it bundles data and behaviour.
// `extends Error` means "MindGraphError is an Error with extras". Every
// Error has a `message`; by making our own subclass we can tell, later,
// "this is a friendly, expected problem" (our class) from "this is a real bug"
// (any other error), using `error instanceof MindGraphError`.
/**
 * An error whose message is written for humans and is safe to show as-is.
 * Anything else that gets thrown is a bug, not a user mistake.
 */
export class MindGraphError extends Error {
  // The constructor runs when we write `new MindGraphError("text")`.
  constructor(message: string) {
    // `super(...)` calls the constructor of the class we extend (Error).
    super(message);
    // Give the error a readable name in logs and stack traces.
    this.name = "MindGraphError";
  }
}
