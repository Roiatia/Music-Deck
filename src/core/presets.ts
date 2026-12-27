import { type KeySettings, parseKeySettings, parseTheme, type Theme } from "./settings.ts";

/** Widgets by position, counted from the top left. */
export type Layout = { x: number; y: number; widget: string; settings: KeySettings }[];

/** A shareable design. The file format is documented in docs/CONFIGURATION.md and docs/config.schema.json. */
export interface Preset {
  name: string;
  theme?: Theme;
  layout?: Layout;
}

export const FORMAT = "music-deck";
export const VERSION = 1;
const MAX_KEYS = 128;

const grid = (...rows: string[]): Layout =>
  rows.flatMap((row, y) =>
    row.split(/\s+/).flatMap((widget, x) => (widget === "-" ? [] : [{ x, y, widget, settings: {} }])),
  );

export const LAYOUTS: Preset[] = [
  {
    name: "Default dashboard (5 x 3)",
    layout: grid(
      "title    artist   artwork   artwork artwork",
      "timeline timeline artwork   artwork artwork",
      "-        previous playpause next    -",
    ),
  },
  { name: "Compact player (3 x 3)", layout: grid("artwork title artist", "timeline timeline timeline", "previous playpause next") },
  {
    name: "Artwork focus (5 x 3)",
    layout: grid(
      "artwork artwork artwork title     title",
      "artwork artwork artwork timeline  timeline",
      "artwork artwork artwork playpause next",
    ),
  },
  { name: "Controls only (3 x 3)", layout: grid("previous playpause next", "shuffle stop repeat", "volumedown mute volumeup") },
];

export const LOOKS: Preset[] = [
  { name: "Dark", theme: parseTheme({}) },
  { name: "Light", theme: parseTheme({ background: "#f2f2f2", text: "#111111", muted: "#555555", accent: "#0a7a33" }) },
  { name: "Glass", theme: parseTheme({ style: "glass" }) },
  { name: "Glass with cover colors", theme: parseTheme({ style: "glass", autoColors: true }) },
];

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const isIndex = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_KEYS;

export const parseName = (v: unknown): string => (typeof v === "string" ? v.replace(/[\x00-\x1f]/g, "").trim().slice(0, 60) : "");

/** Checks a design from a file or from storage. Throws with a message for the user. */
export function parsePreset(raw: unknown, widgets: string[]): Preset {
  if (!isObject(raw) || raw.format !== FORMAT) throw new Error("This is not a Music Deck design.");
  if (raw.version !== VERSION) throw new Error("This design needs another version of Music Deck.");
  const name = parseName(raw.name);
  if (!name) throw new Error("The design has no name.");
  const preset: Preset = { name };
  if (isObject(raw.theme)) preset.theme = parseTheme(raw.theme);
  if (raw.layout !== undefined) {
    if (!Array.isArray(raw.layout) || raw.layout.length > MAX_KEYS) throw new Error("The layout is not valid.");
    const taken = new Set<string>();
    preset.layout = raw.layout.map((k) => {
      if (!isObject(k) || !isIndex(k.x) || !isIndex(k.y) || typeof k.widget !== "string" || !widgets.includes(k.widget)) {
        throw new Error("The layout has a key Music Deck does not know.");
      }
      if (taken.has(`${k.x},${k.y}`)) throw new Error("The layout uses one position twice.");
      taken.add(`${k.x},${k.y}`);
      const { widget, ...settings } = parseKeySettings(isObject(k.settings) ? k.settings : {});
      return { x: k.x, y: k.y, widget: k.widget, settings };
    });
  }
  if (!preset.theme && !preset.layout) throw new Error("The design is empty.");
  return preset;
}

export const toFile = (preset: Preset) => ({ format: FORMAT, version: VERSION, ...preset });

/** For sharing: without paths and app names that belong to this computer. */
export function toSharedFile({ name, theme, layout }: Preset) {
  const { player, ...look } = theme ?? ({} as Theme);
  const keys = layout?.map((k) => {
    const { image, ...settings } = k.settings;
    return { ...k, settings };
  });
  return toFile({ name, ...(theme && { theme: look as Theme }), ...(keys && { layout: keys }) });
}
