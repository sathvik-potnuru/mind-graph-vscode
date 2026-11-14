/**
 * TagNode.tsx: one tag box in the tag graph: a colour stripe, the tag's name and its note count.
 *
 * Where it sits: the webview side (`src/webview/tagGraph/`). React Flow draws every node of type
 * "tag" with this component (registered in TagGraphApp.tsx).
 * Talks to: tagGraphToFlow.ts (the data type), @xyflow/react (Handle), `.mg-tag-node*` CSS in
 * tagGraph.css.
 *
 * HOW DRAG-TO-LINK WORKS. The two dots (handles) are at the top and bottom of the box. Press on a
 * dot and drag onto ANOTHER tag: React Flow reports a connection from the first tag to the second,
 * and TagGraphApp turns it into "make the first a parent of the second". The dots are both `source`
 * handles and the canvas uses `ConnectionMode.Loose`, so a drag may start at either dot and end on
 * either dot of the other box.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI (JSX); React Flow calls it once per tag box.
 *  - PROPS are the inputs (`{ data, selected }`): read-only, never changed by the component.
 *  - `className` is HTML's `class`; `{...}` embeds TypeScript; `a && <b/>` draws `<b/>` only when
 *    `a` is true.
 *  - Inline `style={{ ... }}` takes an object of CSS properties in camelCase.
 *
 * TypeScript ideas in this file: `NodeProps<TagFlowNode>` (a generic: "the props of a node of this
 * type", which makes `data.name` known to the compiler), and `data.count === 1 ? ... : ...`.
 */

import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { TagFlowNode } from "./tagGraphToFlow";

/** One tag box. */
export function TagNode({ data, selected }: NodeProps<TagFlowNode>) {
  const notes = data.count === 1 ? "1 note" : `${data.count} notes`;
  return (
    <div className={selected ? "mg-tag-node selected" : "mg-tag-node"} title={`${data.name}: ${notes} (including sub-tags)`}>
      <Handle id="top" type="source" position={Position.Top} />
      {/* The stripe on the left is the tag's colour; without one it uses a neutral theme colour. */}
      <span className="mg-tag-stripe" style={data.color ? { background: data.color } : undefined} />
      <div className="mg-tag-text">
        <div className="mg-tag-name">{data.name}</div>
        <div className="mg-tag-count">{notes}</div>
      </div>
      <Handle id="bottom" type="source" position={Position.Bottom} />
    </div>
  );
}
