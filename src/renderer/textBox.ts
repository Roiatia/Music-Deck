import type { KeySettings } from "../core/settings.ts";
import { textLine } from "./shapes.ts";
import { fitText, LINE_HEIGHT, textWidth, withDirection } from "./text.ts";

export const PADDING = 12;
const ANCHOR = { left: "start", center: "middle", right: "end" };
const BOLD_WIDTH = 1.08; // bold letters are wider

export interface TextStyle {
  color: string;
  font: string;
  maxSize: number;
  minSize: number;
  align?: KeySettings["align"];
  bold?: boolean;
}

/** Text in a box, as large as fits. */
export function textBox(text: string, box: { y: number; w: number; h: number }, style: TextStyle): string {
  const { align = "center", bold } = style;
  const width = (box.w - 2 * PADDING) / (bold ? BOLD_WIDTH : 1);
  const { size, lines } = fitText(text, width, box.h, style.maxSize, Math.min(style.minSize, style.maxSize));
  const top = box.y + (box.h - lines.length * size * LINE_HEIGHT) / 2;
  const x = { left: PADDING, center: box.w / 2, right: box.w - PADDING }[align];
  return lines
    .map((l, i) =>
      textLine(x, Math.round(top + (i * LINE_HEIGHT + 0.95) * size), size, style.color, style.font, withDirection(l, text), ANCHOR[align], bold),
    )
    .join("");
}

const SCROLL_SPEED = 36; // canvas units per second
const SCROLL_PAUSE_MS = 2000;
const SCROLL_SPACE = 60;

/** One line that moves when it is too long. It rests at its start, then runs once around. */
export function scrollingText(text: string, w: number, h: number, style: TextStyle, elapsedMs: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  const size = style.maxSize;
  const width = textWidth(line) * size * (style.bold ? BOLD_WIDTH : 1);
  if (width <= w - 2 * PADDING) return textBox(line, { y: 0, w, h }, style);
  const distance = width + SCROLL_SPACE;
  const cycle = SCROLL_PAUSE_MS + (distance / SCROLL_SPEED) * 1000;
  const moved = (Math.max(0, (elapsedMs % cycle) - SCROLL_PAUSE_MS) / 1000) * SCROLL_SPEED;
  const directed = withDirection(line, line);
  const rtl = directed !== line; // starts at the right and moves right
  const y = Math.round(h / 2 + size * 0.35);
  return [moved, moved - distance]
    .map((offset) =>
      textLine(Number((rtl ? w - PADDING + offset : PADDING - offset).toFixed(1)), y, size, style.color, style.font, directed, rtl ? "end" : "start", style.bold),
    )
    .join("");
}
