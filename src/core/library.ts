import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "./plugin.ts";
import { LAYOUTS, LOOKS, parseName, parsePreset, type Preset, toFile, toSharedFile } from "./presets.ts";
import { DEFAULT_THEME, isLocalPath, parseTheme, type Theme } from "./settings.ts";

type Raw = Record<string, unknown>;
const MAX_FILE = 1_000_000;

/** The shared look and the saved designs: everything in the global settings. */
export class Library {
  theme: Theme = DEFAULT_THEME;
  #saved: Preset[] = [];
  #plugin: Plugin;
  #widgets: string[];
  #exportFolder: string;
  #onTheme: (theme: Theme) => void;
  #store: (settings: object) => void;

  constructor(
    plugin: Plugin,
    widgets: string[],
    exportFolder: string,
    onTheme: (theme: Theme) => void,
    store: (settings: object) => void,
  ) {
    this.#plugin = plugin;
    this.#widgets = widgets;
    this.#exportFolder = exportFolder;
    this.#onTheme = onTheme;
    this.#store = store;
  }

  load(raw: Raw | undefined): void {
    this.#saved = (Array.isArray(raw?.saved) ? raw.saved : []).flatMap((p) => {
      try {
        return [parsePreset(p, this.#widgets)];
      } catch {
        return []; // written by another version: skip it, keep the rest
      }
    });
    this.#setTheme(parseTheme(raw));
  }

  get names() {
    const names = (presets: Preset[]) => presets.map((p) => p.name);
    return { layouts: names(LAYOUTS), looks: names(LOOKS), saved: names(this.#saved) };
  }

  /** Runs one request of the settings page and returns a message for the user, if there is one. */
  handle(request: Raw, context: string): string {
    if (request.theme) {
      this.#setTheme(parseTheme(request.theme as Raw));
      this.#save();
      return "";
    }
    if (request.import !== undefined) return this.#import(request.import);
    if (request.save !== undefined) {
      const name = parseName(request.save);
      if (!name) return "Give the design a name first.";
      const layout = this.#plugin.readLayout(context);
      this.#keep({ name, theme: this.theme, layout });
      return `Saved "${name}".`;
    }
    const wanted = request.apply ?? request.export ?? request.remove;
    if (wanted === undefined) return "";
    const preset = [...this.#saved, ...LAYOUTS, ...LOOKS].find((p) => p.name === wanted);
    if (!preset) return "That design no longer exists.";
    if (request.apply) return this.#apply(preset, context);
    if (request.export) return this.#export(preset);
    this.#saved = this.#saved.filter((p) => p !== preset);
    this.#save();
    return `Deleted "${preset.name}".`;
  }

  #apply(preset: Preset, context: string): string {
    if (preset.theme) {
      this.#setTheme({ ...preset.theme, player: this.theme.player }); // which app to follow is not part of a look
      this.#save();
    }
    if (preset.layout && !this.#plugin.applyLayout(context, preset.layout)) {
      return "To use a layout, first put the Music Deck Tile action on the keys it should fill.";
    }
    return `Applied "${preset.name}".`;
  }

  #export(preset: Preset): string {
    const base = `Music Deck - ${preset.name.replace(/[<>:"/\\|?*]/g, "_").replace(/[. ]+$/, "")}`;
    let path = join(this.#exportFolder, `${base}.json`);
    for (let n = 2; existsSync(path); n++) path = join(this.#exportFolder, `${base} (${n}).json`);
    try {
      writeFileSync(path, `${JSON.stringify(toSharedFile(preset), null, 2)}\n`, { flag: "wx" });
    } catch {
      return `Could not write ${path}`;
    }
    return `Exported to ${path}`;
  }

  #import(path: unknown): string {
    if (!isLocalPath(path)) return "Choose a file on this computer.";
    let raw: unknown;
    try {
      if (statSync(path).size > MAX_FILE) return "That file is too large to be a design.";
      raw = JSON.parse(readFileSync(path, "utf8").replace(/^\ufeff/, ""));
    } catch {
      return "Could not read that file.";
    }
    try {
      const preset = parsePreset(raw, this.#widgets);
      const names = new Set(Object.values(this.names).flat());
      let name = preset.name;
      for (let n = 2; names.has(name); n++) name = `${preset.name} (${n})`; // never replace a design by importing
      this.#keep({ ...preset, name });
      return `Imported "${name}". Choose Apply to use it.`;
    } catch (e) {
      return (e as Error).message;
    }
  }

  #keep(preset: Preset): void {
    this.#saved = [...this.#saved.filter((p) => p.name !== preset.name), preset];
    this.#save();
  }

  #setTheme(theme: Theme): void {
    this.theme = theme;
    this.#onTheme(theme);
  }

  #save(): void {
    this.#store({ ...this.theme, saved: this.#saved.map(toFile) });
  }
}
