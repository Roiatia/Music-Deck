import { DEFAULT_THEME, type KeySettings, type Theme } from "../core/settings.ts";
import type { Artwork } from "../music/provider.ts";
import { TILE } from "./canvas.ts";
import { fromArtwork, glassTint, mix } from "./colors.ts";
import { escapeXml } from "./text.ts";

export const background = (w: number, h: number, color: string, opacity = 1) =>
  `<rect width="${w}" height="${h}" fill="${color}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ""}/>`;

export const textLine = (x: number, y: number, size: number, color: string, font: string, text: string, anchor = "middle", bold = false) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" ${bold ? 'font-weight="bold" ' : ""}fill="${color}" ` +
  `text-anchor="${anchor}">${escapeXml(text)}</text>`;

/** Artwork centered in a box without distortion. Math.max fills the box, Math.min shows the whole picture. */
export function picture(art: Artwork, uri: string, w: number, h: number, choose: typeof Math.max): string {
  const scale = choose(w / art.width, h / art.height);
  const iw = art.width * scale;
  const ih = art.height * scale;
  return `<image x="${(w - iw) / 2}" y="${(h - ih) / 2}" width="${iw}" height="${ih}" xlink:href="${uri}"/>`;
}

/**
 * Shine on every key of a canvas. It runs to the edges: a drawn frame shows as a square inside the physical key.
 * Plain gradients only: the host's SVG renderer has no filters.
 */
export function glass(w: number, h: number, gap = 0): string {
  let keys = "";
  for (let y = 0; y < h; y += TILE + gap) {
    for (let x = 0; x < w; x += TILE + gap) {
      keys +=
        `<rect x="${x}" y="${y}" width="${TILE}" height="${TILE}" fill="url(#sheen)"/>` +
        `<path d="M${x} ${y}H${x + TILE}V${y + 46}Q${x + TILE / 2} ${y + 74} ${x} ${y + 46}Z" fill="url(#gloss)"/>`;
    }
  }
  const gradient = (id: string, ...stops: [number, number][]) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
    stops.map(([at, opacity]) => `<stop offset="${at}" stop-color="#ffffff" stop-opacity="${opacity}"/>`).join("") +
    `</linearGradient>`;
  return `<defs>${gradient("sheen", [0, 0.1], [0.55, 0], [1, 0.16])}${gradient("gloss", [0, 0.3], [1, 0.05])}</defs>${keys}`;
}

/** What lies behind text and icons. Glass is one even color, unless colors come from the cover: then the blurred cover shines through. */
export function surface(w: number, h: number, own: KeySettings, theme: Theme, art: Artwork | null | undefined): string {
  const color = own.background ?? theme.background;
  if (theme.style !== "glass") return background(w, h, color);
  const behind = art && theme.autoColors ? picture(art, art.blurred, w, h, Math.max) + background(w, h, color, glassTint(art)) : "";
  return background(w, h, color) + behind + glass(w, h, own.gap);
}

/** The theme as drawn: colors from the cover if wanted, and readable on glass. */
export function palette(plain: Theme, art: Artwork | null | undefined): Theme & { disabled: string } {
  const theme = plain.autoColors && art ? fromArtwork(plain, art) : plain;
  if (theme.style !== "glass") return { ...theme, disabled: theme === plain ? "#4a4a4a" : mix(theme.background, "#ffffff", 0.28) };
  return { ...theme, muted: theme.muted === DEFAULT_THEME.muted ? "#d8d8d8" : theme.muted, disabled: "#8c8c8c" };
}
