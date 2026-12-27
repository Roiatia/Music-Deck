import type { Key } from "../core/plugin.ts";
import type { KeySettings } from "../core/settings.ts";

/** Canvas units per key. SVG scales, so this is not the device resolution. */
export const TILE = 144;

export interface Tile {
  x: number;
  y: number;
  width: number;
  height: number;
}

const touches = (a: Key, b: Key) =>
  a.device === b.device && Math.abs(a.column! - b.column!) + Math.abs(a.row! - b.row!) === 1;

/** The key and everything connected to it through neighbours. Keys without a position touch nothing. */
export function groupOf(key: Key, keys: Key[]): Key[] {
  const group = [key];
  // The list grows while we walk it, until no neighbour is left.
  for (const member of group) group.push(...keys.filter((k) => !group.includes(k) && touches(member, k)));
  return group;
}

/** Gives each key its place in the bounding rectangle of its group. */
export function tilesByPosition(keys: Key[]): Tile[] {
  return keys.map((key) => {
    const group = groupOf(key, keys);
    const columns = group.map((k) => k.column ?? 0);
    const rows = group.map((k) => k.row ?? 0);
    const left = Math.min(...columns);
    const top = Math.max(...rows); // the host counts rows from the bottom
    return {
      x: columns[0] - left,
      y: top - rows[0],
      width: Math.max(...columns) - left + 1,
      height: top - Math.min(...rows) + 1,
    };
  });
}

/** Draws one canvas per group of neighbouring keys and returns each key's window onto it. */
export function renderGroups(keys: Key[], draw: (width: number, height: number, settings: KeySettings) => string): string[] {
  return tilesByPosition(keys).map(({ x, y, width, height }, i) => {
    const { settings } = keys[i];
    const gap = settings.gap ?? 0;
    const step = TILE + gap;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${TILE}" height="${TILE}" ` +
      `viewBox="${x * step} ${y * step} ${TILE} ${TILE}">${draw(width * step - gap, height * step - gap, settings)}</svg>`
    );
  });
}
