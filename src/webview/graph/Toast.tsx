/**
 * Toast.tsx: a small message that appears at the bottom of the canvas and goes away by itself.
 *
 * Where it sits: the webview side (`src/webview/graph/`). GraphApp.tsx shows it when the extension
 * sends an `error` message. (VS Code also shows the error in its own popup; this is a second,
 * in-canvas hint.) Styles: `.mg-toast` in shared/theme.css.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI; `Toast` is called with PROPS (its inputs, written
 *    like HTML attributes by the parent): `<Toast message="..." onDone={...} />`.
 *  - JSX: the HTML-like `<div className="mg-toast">` (`className` instead of `class`).
 *  - EFFECTS: `useEffect(fn, [message])` runs `fn` after the toast is drawn, and again whenever
 *    `message` changes. `fn` starts a 4-second timer. The function it RETURNS is the cleanup: React
 *    runs it before the next effect and when the toast disappears. Without cleanup, an old timer
 *    could hide a newer message too early.
 *
 * TypeScript ideas in this file: an `interface` for props, a function type `() => void`.
 */

import { useEffect } from "react";

interface ToastProps {
  /** The text to show. */
  message: string;
  /** Called after a few seconds so the parent can remove the toast. */
  onDone: () => void;
}

/** A self-hiding message. */
export function Toast({ message, onDone }: ToastProps) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 4000);
    return () => window.clearTimeout(timer); // cleanup
    // Only `message` is listed: a new message restarts the timer, a re-render does not.
  }, [message]);

  return <div className="mg-toast">{message}</div>;
}
