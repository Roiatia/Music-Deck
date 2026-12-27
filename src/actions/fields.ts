import type { Action } from "../core/plugin.ts";
import type { KeySettings } from "../core/settings.ts";
import { appName, type Music, positionAt, type Session } from "../music/provider.ts";
import { formatTime } from "../renderer/text.ts";
import { PADDING, scrollingText, textBox } from "../renderer/textBox.ts";
import { widget } from "../renderer/widget.ts";

interface Field {
  text(s: Session | undefined, now: number, own: KeySettings): string;
  color?: "muted";
  /** Changes by itself while music plays. */
  ticks?: boolean;
}

const wholeSeconds = (ms: number) => Math.floor(ms / 1000) * 1000;

/** From whole seconds, so elapsed and remaining time change together. */
export const remaining = (s: Session, now: number) =>
  s.durationMs === null ? "" : `-${formatTime(wholeSeconds(s.durationMs) - wholeSeconds(positionAt(s, now)))}`;

export const FIELDS = {
  title: { text: (s) => s?.title ?? "" },
  artist: { text: (s) => s?.artist ?? "", color: "muted" },
  album: { text: (s) => s?.album ?? "", color: "muted" },
  source: { text: (s) => (s ? appName(s.id) : ""), color: "muted" },
  status: { text: (s) => (s ? s.status[0].toUpperCase() + s.status.slice(1) : "No music"), color: "muted" },
  elapsed: { text: (s, now) => (s ? formatTime(positionAt(s, now)) : ""), ticks: true },
  remaining: { text: (s, now) => (s ? remaining(s, now) : ""), ticks: true },
  total: { text: (s) => (s && s.durationMs !== null ? formatTime(s.durationMs) : "") },
  text: { text: (_s, _now, own) => own.content ?? "" }, // left empty, it is a decorative tile
} satisfies Record<string, Field>;

/** One text, across neighbouring keys if there are several. */
export function field(music: Music, name: keyof typeof FIELDS, now: () => number = Date.now): Action {
  const f: Field = FIELDS[name];
  let shown = "";
  let since = 0; // scrolling starts over with every new text
  return {
    intervalMs: f.ticks ? 250 : (theme) => 1000 / theme.scrollFps,
    ticks: ({ settings }) => settings.scroll === true || (!!f.ticks && music.session?.status === "playing"),
    ...widget(music, true, ({ w, h, own, theme, base }) => {
      const current = f.text(music.session, now(), {});
      if (current !== shown) [shown, since] = [current, now()];
      const text = f.text(music.session, now(), own);
      const color = own.text ?? theme[f.color ?? "text"];
      const style = { color, font: theme.font, maxSize: own.maxSize ?? 40, minSize: 18, align: own.align, bold: own.bold };
      return (
        base() +
        (own.scroll ? scrollingText(text, w, h, style, now() - since) : textBox(text, { y: PADDING, w, h: h - 2 * PADDING }, style))
      );
    }),
  };
}
