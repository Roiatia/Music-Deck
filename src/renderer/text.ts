/** Makes text from media apps safe inside SVG. */
export function escapeXml(text: string): string {
  return text
    .toWellFormed()
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const segmenter = new Intl.Segmenter();
const letters = (text: string) => [...segmenter.segment(text)].map((s) => s.segment);

/** Estimated width in em. The host draws the text, so real metrics are not available; the guesses lean wide. */
export function textWidth(text: string): number {
  let width = 0;
  for (const c of letters(text)) {
    if (/^[iljtfrI.,:;'!|()\[\]\/ וןי-]/.test(c)) width += 0.36;
    else if (/^[mMW@%]/.test(c)) width += 0.95;
    else if (/^[A-Z&w]/.test(c)) width += 0.72;
    else if (/^[\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufaff\uff00-\uff60]|^\p{Extended_Pictographic}/u.test(c)) width += 1.05;
    else if (/^[a-z0-9]/.test(c)) width += 0.56;
    else width += 0.6;
  }
  return width;
}

/** Shortens text to a width in em, with an ellipsis. */
export function truncate(text: string, maxWidth: number): string {
  if (textWidth(text) <= maxWidth) return text;
  const kept = letters(text);
  while (kept.length && textWidth(kept.join("")) + 1 > maxWidth) kept.pop();
  return `${kept.join("").trimEnd()}…`;
}

/** Marks a line as right-to-left when the whole text starts that way, so punctuation lands on the correct side. */
export function withDirection(line: string, text: string): string {
  const first = /\p{L}/u.exec(text)?.[0] ?? "";
  return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(first) ? `\u202b${line}\u202c` : line;
}

export const LINE_HEIGHT = 1.2;

/** Finds the largest font size at which the text fits the box, breaking between words. Shortens it if even the smallest does not. */
export function fitText(text: string, width: number, height: number, maxSize: number, minSize: number): { size: number; lines: string[] } {
  const words = text.split(/\s+/).filter(Boolean);
  for (let size = maxSize; ; size -= 2) {
    const last = size - 2 < minSize;
    const lines: string[] = [];
    for (const word of words) {
      const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && textWidth(joined) * size <= width) lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    const room = Math.max(1, Math.floor(height / (size * LINE_HEIGHT)));
    if (lines.length <= room && lines.every((l) => textWidth(l) * size <= width)) return { size, lines };
    if (last) {
      const shown = lines.length > room ? [...lines.slice(0, room - 1), lines.slice(room - 1).join(" ")] : lines;
      return { size, lines: shown.map((l) => truncate(l, width / size)) };
    }
  }
}

export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
