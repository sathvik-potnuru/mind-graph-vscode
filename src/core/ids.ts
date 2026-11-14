/**
 * ids.ts: makes new unique ids.
 *
 * Where it sits: `src/core/`. Used by store.ts for notes, graphs and edges.
 * Talks to: the `ulid` package.
 *
 * TypeScript ideas in this file:
 *  - importing from a package
 *  - a function with an explicit return type
 */

import { ulid } from "ulid";

// Why a ULID and not a random number? A ULID is unique AND starts with the
// creation time, so sorting ids as text sorts notes by age. That gives us
// "newest first" for free. `: string` after the parentheses is the return type.
/** Returns a fresh id such as "01JCX7KQ3V8TQ3ABCDEF123456". */
export function newId(): string {
  return ulid();
}
