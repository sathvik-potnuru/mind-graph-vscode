/**
 * tagColors.ts: the colour presets for tags and the check for a typed-in colour.
 *
 * Where it sits: `src/core/`. Pure (no VS Code). Used by the "Set Tag Colour" command
 * (src/extension/commands/tagCommands.ts) and tested in test/core/tagColors.test.ts.
 * Talks to: nobody.
 *
 * Tag colours are stored as "#rrggbb" text (DESIGN.md section 4). The presets are mid-bright,
 * medium-saturation colours: a pale tint of them (the chip background) and the colour itself
 * (border, dot) are both visible on light AND dark themes.
 *
 * TypeScript ideas in this file:
 *  - an array of objects typed with an `interface`
 *  - a regular expression (`/^#.../`): a pattern that text either matches or not
 *  - `string | undefined` return values ("a problem text, or undefined when fine")
 */

/** A named colour offered by the colour picker. */
export interface ColorPreset {
  name: string;
  hex: string;
}

/** Ten colours that read well on light and dark themes. */
export const COLOR_PRESETS: ColorPreset[] = [
  { name: "Red", hex: "#e5534b" },
  { name: "Orange", hex: "#e0823d" },
  { name: "Amber", hex: "#d4a72c" },
  { name: "Green", hex: "#46a758" },
  { name: "Teal", hex: "#2bb0a0" },
  { name: "Cyan", hex: "#3db4d8" },
  { name: "Blue", hex: "#4f9dde" },
  { name: "Purple", hex: "#9b6fdc" },
  { name: "Pink", hex: "#d9619e" },
  { name: "Grey", hex: "#8b949e" },
];

// `#` then exactly 3 or 6 hexadecimal digits (0-9, a-f, any case).
const HEX_PATTERN = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** A friendly problem text when `text` is not `#rgb` or `#rrggbb`, or undefined when it is fine. */
export function validateHexColor(text: string): string | undefined {
  if (HEX_PATTERN.test(text.trim())) {
    return undefined;
  }
  return "Type a colour like #4f9dde or #49d (a # and 3 or 6 digits 0-9, a-f).";
}

/** "#49D" and " #4499DD " both become "#4499dd": long form, lower case, one spelling per colour. */
export function normalizeHexColor(text: string): string {
  const trimmed = text.trim().toLowerCase();
  if (trimmed.length === 4) {
    const [r, g, b] = [trimmed[1], trimmed[2], trimmed[3]];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return trimmed;
}
