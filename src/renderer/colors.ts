import type { Theme } from "../core/settings.ts";
import type { Artwork } from "../music/provider.ts";

type Rgb = [number, number, number];

const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** amount 0 gives a, 1 gives b. */
export function mix(a: string, b: string, amount: number): string {
  const to = toRgb(b);
  return `#${toRgb(a).map((v, i) => Math.round(v + (to[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Moves a color toward black or white in small steps until it passes. */
function shift(color: string, toward: string, passes: (c: string) => boolean): string {
  for (let amount = 0; amount < 1; amount += 0.05) {
    const c = mix(color, toward, amount);
    if (passes(c)) return c;
  }
  return toward;
}

const READABLE = 4.5;

/** How strongly the background color covers the blurred cover on glass. Bright covers need more. */
export const glassTint = (art: Artwork) => (luminance(art.average) > 0.3 ? 0.8 : 0.62);

/** Replaces the theme's colors with ones taken from the cover: a dark background and an accent readable on it. */
export function fromArtwork(theme: Theme, art: Artwork): Theme {
  const text = "#ffffff";
  const background = shift(art.average, "#000000", (c) => contrast(c, text) >= 14);
  // On glass the blurred cover and the shine lighten the background, more in some places than in others.
  const lightest = theme.style === "glass" ? mix(background, art.average, 1.07 - glassTint(art)) : background;
  const readable = (c: string) => contrast(c, background) >= READABLE && contrast(c, lightest) >= READABLE;
  return {
    ...theme,
    background,
    text,
    muted: shift(mix(text, art.average, 0.3), text, readable),
    accent: shift(art.vivid, text, readable),
  };
}
