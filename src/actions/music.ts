import type { Action } from "../core/plugin.ts";
import type { KeySettings } from "../core/settings.ts";
import { type Artwork, type Music, positionAt } from "../music/provider.ts";
import { TILE } from "../renderer/canvas.ts";
import { background, glass, picture, textLine } from "../renderer/shapes.ts";
import { formatTime } from "../renderer/text.ts";
import { PADDING, textBox } from "../renderer/textBox.ts";
import { widget } from "../renderer/widget.ts";
import { remaining } from "./fields.ts";

/** Elapsed time, total or remaining time and a progress bar, shared by neighbouring keys. */
export function timeline(music: Music, now: () => number = Date.now): Action {
  return {
    intervalMs: 1000,
    ...widget(music, true, ({ w, h, own, theme, base }) => {
      const s = music.session;
      if (!s) return base();
      const position = positionAt(s, now());
      const middle = h / 2;
      const time = (x: number, size: number, color: string, text: string, anchor: string) =>
        textLine(x, s.durationMs === null ? middle + 12 : middle, size, color, theme.font, text, anchor);
      const text = own.text ?? theme.text;
      if (s.durationMs === null) return base() + time(PADDING, 34, text, formatTime(position), "start");
      const size = w > TILE ? 34 : s.durationMs >= 3_600_000 ? 14 : 20;
      const bar = w - 2 * PADDING;
      const rect = (width: number, color: string) =>
        `<rect x="${PADDING}" y="${middle + 18}" width="${width}" height="10" fill="${color}"/>`;
      const end = own.end === "remaining" ? remaining(s, now()) : formatTime(s.durationMs);
      return (
        base() +
        time(PADDING, size, text, formatTime(position), "start") +
        time(w - PADDING, size, theme.muted, end, "end") +
        rect(bar, theme.disabled) +
        rect(Math.round((bar * position) / s.durationMs), own.accent ?? theme.accent)
      );
    }),
  };
}

/** Title, artist and position on one key, for small layouts. */
export function nowPlaying(music: Music, now: () => number = Date.now): Action {
  return {
    intervalMs: 1000,
    ...widget(music, true, ({ w, h, own, theme, base }) => {
      const s = music.session;
      const { font } = theme;
      if (!s) return base() + textBox("No music", { y: 0, w, h }, { color: theme.muted, font, maxSize: 20, minSize: 20 });
      const time = formatTime(positionAt(s, now())) + (s.durationMs === null ? "" : ` / ${formatTime(s.durationMs)}`);
      return (
        base() +
        textBox(s.title, { y: 10, w, h: h - 90 }, { color: own.text ?? theme.text, font, maxSize: 26, minSize: 16 }) +
        textBox(s.artist, { y: h - 78, w, h: 26 }, { color: theme.muted, font, maxSize: 20, minSize: 14 }) +
        textLine(w / 2, h - 22, 18, own.accent ?? theme.accent, font, time)
      );
    }),
  };
}

const coverOf = (music: Music) => music.session?.artwork;

/** A picture across all neighbouring keys of this action: the album cover, or the user's own file. */
export const artwork = (music: Music, source: (music: Music, own: KeySettings) => Artwork | null | undefined = coverOf): Action =>
  widget(music, true, ({ w, h, own, theme, base }) => {
    const art = source(music, own);
    if (!art) return base(null) + textLine(w / 2, h / 2 + 25, 72, theme.disabled, theme.font, "♪");
    const whole = () => picture(art, art.uri, w, h, Math.min);
    const front = theme.style === "glass" ? glass(w, h, own.gap) : "";
    if (own.fit === "contain") return background(w, h, own.background ?? theme.background) + whole() + front;
    if (own.fit === "blur") return picture(art, art.blurred, w, h, Math.max) + whole() + front;
    return picture(art, art.uri, w, h, Math.max) + front;
  });

export const customImage = (music: Music): Action => artwork(music, (m, own) => (own.image ? m.picture(own.image) : null));

/** A Music Deck Tile before anything was chosen for it. */
export const emptyTile = (music: Music): Action =>
  widget(music, false, ({ w, h, theme, base }) =>
    base() + textBox("Music Deck Tile", { y: 0, w, h }, { color: theme.muted, font: theme.font, maxSize: 20, minSize: 18 }),
  );
