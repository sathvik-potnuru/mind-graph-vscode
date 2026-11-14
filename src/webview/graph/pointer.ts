/**
 * pointer.ts: where on the screen a mouse or touch event happened.
 *
 * Where it sits: the webview side (`src/webview/graph/`). Used by GraphApp.tsx when a connection
 * drag ends, so a new note can be created exactly where the user let go.
 *
 * TypeScript ideas in this file: a union of two event types (`MouseEvent | TouchEvent`) and
 * checking with `"changedTouches" in event` which one we have (this is called "narrowing").
 */

/** The position in screen pixels (relative to the window) of a mouse or touch event. */
export function clientPoint(event: MouseEvent | TouchEvent): { x: number; y: number } {
  // Only touch events have `changedTouches`. After this `if`, TypeScript knows which kind it is.
  if ("changedTouches" in event) {
    const touch = event.changedTouches[0];
    return { x: touch.clientX, y: touch.clientY };
  }
  return { x: event.clientX, y: event.clientY };
}
