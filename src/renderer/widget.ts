import type { Action } from "../core/plugin.ts";
import type { KeySettings, Theme } from "../core/settings.ts";
import type { Artwork, Music } from "../music/provider.ts";
import { renderGroups } from "./canvas.ts";
import { palette, surface } from "./shapes.ts";

export interface Canvas {
  w: number;
  h: number;
  own: KeySettings;
  theme: Theme & { disabled: string };
  /** The background in the current style, by default with the album cover behind glass. */
  base(art?: Artwork | null): string;
}

/** What every widget shares: colors from the theme and the cover, and one canvas per group, or per key if not grouped. */
export function widget(music: Music, grouped: boolean, draw: (canvas: Canvas) => string): Pick<Action, "grouped" | "render"> {
  return {
    grouped,
    render: (keys, plain) => {
      const cover = music.session?.artwork;
      const theme = palette(plain, cover);
      const sets = grouped ? [keys] : keys.map((key) => [key]); // two buttons side by side stay two buttons
      return sets.flatMap((set) =>
        renderGroups(set, (w, h, own) => draw({ w, h, own, theme, base: (art = cover) => surface(w, h, own, theme, art) })),
      );
    },
  };
}
