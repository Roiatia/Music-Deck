/** Look shared by all keys, plus the chosen player. Stored as StreamDock global settings. */
export interface Theme {
  background: string;
  text: string;
  muted: string;
  accent: string;
  font: string;
  /** Frames per second of scrolling text. */
  scrollFps: number;
  /** "glass": shiny keys. With autoColors the blurred cover shines through them. */
  style: "flat" | "glass";
  /** Take the colors from the album cover. */
  autoColors: boolean;
  /** "": automatic, "spotify": Spotify when it is open, otherwise the id of the only app to follow. */
  player: string;
}

/** Settings of one key or group. A missing value falls back to the theme or the widget's default. */
export interface KeySettings {
  background?: string;
  text?: string;
  accent?: string;
  maxSize?: number;
  bold?: boolean;
  align?: "left" | "center" | "right";
  fit?: "cover" | "contain" | "blur";
  /** Canvas units hidden behind the frame between two keys. */
  gap?: number;
  end?: "total" | "remaining";
  /** Seconds for a seek key, percent for a volume key. */
  step?: number;
  /** Keep text on one line and move it when it is too long. */
  scroll?: boolean;
  /** Text of a custom text key. */
  content?: string;
  /** What a Music Deck Tile shows. */
  widget?: string;
  /** Full path of a custom image. */
  image?: string;
}

export const DEFAULT_THEME: Theme = {
  background: "#0b0b0b",
  text: "#ffffff",
  muted: "#a0a0a0",
  accent: "#1ed760",
  font: "Arial",
  scrollFps: 20,
  style: "flat",
  autoColors: false,
  player: "",
};

type Raw = Record<string, unknown> | null | undefined;

const color = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
const oneOf = <T extends string>(v: unknown, ...allowed: T[]) => allowed.find((a) => a === v);
const number = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined;

// Only fonts at most as wide as Arial: text fitting estimates Arial's widths.
export const parseTheme = (raw: Raw): Theme => ({
  background: color(raw?.background) ?? DEFAULT_THEME.background,
  text: color(raw?.text) ?? DEFAULT_THEME.text,
  muted: color(raw?.muted) ?? DEFAULT_THEME.muted,
  accent: color(raw?.accent) ?? DEFAULT_THEME.accent,
  font: oneOf(raw?.font, "Arial", "Calibri", "Segoe UI", "Times New Roman") ?? DEFAULT_THEME.font,
  scrollFps: number(raw?.scrollFps, 5, 30) ?? DEFAULT_THEME.scrollFps,
  style: oneOf(raw?.style, "flat", "glass") ?? DEFAULT_THEME.style,
  autoColors: raw?.autoColors === true,
  player: typeof raw?.player === "string" && raw.player.length <= 300 ? raw.player : DEFAULT_THEME.player,
});

// Local drives only: opening a network path from a shared configuration would contact that server.
export const isLocalPath = (v: unknown): v is string => typeof v === "string" && /^[a-z]:[\\/][^\0-\x1f]{1,500}$/i.test(v);

/** Always lists the fields in the same order and leaves out missing ones, so equal settings have equal JSON. */
export function parseKeySettings(raw: Raw): KeySettings {
  return JSON.parse(
    JSON.stringify({
      background: color(raw?.background),
      text: color(raw?.text),
      accent: color(raw?.accent),
      maxSize: number(raw?.maxSize, 14, 60),
      bold: raw?.bold === true || undefined,
      align: oneOf(raw?.align, "left", "center", "right"),
      fit: oneOf(raw?.fit, "cover", "contain", "blur"),
      gap: number(raw?.gap, 0, 80),
      end: oneOf(raw?.end, "total", "remaining"),
      step: number(raw?.step, 1, 60),
      scroll: raw?.scroll === true || undefined,
      content: typeof raw?.content === "string" && raw.content ? raw.content.slice(0, 300) : undefined,
      image: isLocalPath(raw?.image) ? raw.image : undefined,
      widget: typeof raw?.widget === "string" && /^[a-z]{1,30}$/.test(raw.widget) ? raw.widget : undefined,
    }),
  );
}
