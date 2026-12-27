import { groupOf } from "../renderer/canvas.ts";
import type { Host, HostEvent } from "./connection.ts";
import type { Layout } from "./presets.ts";
import { DEFAULT_THEME, type KeySettings, parseKeySettings, type Theme } from "./settings.ts";

/** Every action id is this plus the widget's name. */
export const PREFIX = "com.roi.musicdeck.";
/** The action whose widget is a setting, so that a layout can fill it. */
export const TILE_ACTION = `${PREFIX}tile`;

/** One visible key. */
export interface Key {
  context: string;
  device: string;
  column?: number;
  row?: number;
  settings: KeySettings;
}

interface PlacedKey extends Key {
  action: string;
}

/** Renders every visible key of one widget. */
export interface Action {
  /** How often to redraw while a key is visible. Omit to redraw only on events. */
  intervalMs?: number | ((theme: Theme) => number);
  /** Whether the interval has work for a key. Omit when it always has. */
  ticks?(key: Key): boolean;
  /** Neighbouring keys form one widget and share their settings. */
  grouped?: boolean;
  /** Returns one SVG per key, in the same order. */
  render(keys: Key[], theme: Theme): string[];
  keyDown?(key: Key): void;
}

const same = (a: KeySettings, b: KeySettings) => JSON.stringify(a) === JSON.stringify(b);
const isPlain = ({ widget, ...look }: KeySettings) => same(look, {});

export class Plugin {
  #host: Host;
  #actions: Record<string, Action>;
  #theme = DEFAULT_THEME;
  #keys = new Map<string, PlacedKey>();
  #timers = new Map<string, NodeJS.Timeout>();
  #lastFrame = new Map<string, string>();

  constructor(host: Host, actions: Record<string, Action>) {
    this.#host = host;
    this.#actions = actions;
  }

  handle(e: HostEvent): void {
    const { action, context } = e;
    if (!action || !context || !Object.hasOwn(this.#actions, action)) return;
    const key = this.#keys.get(context);

    if (e.event === "willAppear") {
      const at = e.payload?.coordinates;
      const settings = parseKeySettings(e.payload?.settings);
      const added = { action, context, device: e.device ?? "", column: at?.column, row: at?.row, settings };
      this.#keys.set(context, added);
      this.#lastFrame.delete(context); // the host may have dropped the old image
      this.#adopt(added);
      this.#refresh(this.#widget(added));
    } else if (!key) {
      return;
    } else if (e.event === "willDisappear") {
      this.#keys.delete(context);
      this.#lastFrame.delete(context);
      this.#refresh(this.#widget(key));
    } else if (e.event === "didReceiveSettings") {
      const before = this.#widget(key);
      key.settings = parseKeySettings(e.payload?.settings);
      const widget = this.#widget(key);
      if (widget !== before) this.#adopt(key);
      else for (const mate of this.#mates(key)) this.#save(mate, key.settings);
      this.#refresh(before, widget);
    } else if (e.event === "keyDown") {
      this.#actions[this.#widget(key)].keyDown?.(key);
      this.#refresh(this.#widget(key));
    }
  }

  setTheme(theme: Theme): void {
    this.#theme = theme;
    for (const timer of this.#timers.values()) clearInterval(timer); // an interval may depend on the theme
    this.#timers.clear();
    this.redraw();
  }

  /** Redraws every visible key, for when shared state changed. */
  redraw(): void {
    this.#refresh(...[...this.#keys.values()].map((k) => this.#widget(k)));
  }

  settingsOf(context: string): KeySettings | undefined {
    return this.#keys.get(context)?.settings;
  }

  /** The visible widgets around a key, counted from their own top left corner. */
  readLayout(context: string): Layout {
    const keys = this.#onSameDevice(context).filter((k) => this.#widget(k) !== TILE_ACTION);
    return positions(keys).map(({ key, x, y }) => {
      const { widget, ...settings } = key.settings;
      return { x, y, widget: this.#widget(key).slice(PREFIX.length), settings };
    });
  }

  /** Fills the visible tiles around a key. Tiles outside the layout become plain. Returns how many there were. */
  applyLayout(context: string, layout: Layout): number {
    const tiles = positions(this.#onSameDevice(context).filter((k) => k.action === TILE_ACTION));
    for (const { key, x, y } of tiles) {
      const found = layout.find((k) => k.x === x && k.y === y) ?? { widget: "text", settings: {} };
      this.#write(key, parseKeySettings({ ...found.settings, widget: found.widget }));
    }
    this.#refresh(...Object.keys(this.#actions));
    return tiles.length;
  }

  #onSameDevice(context: string): PlacedKey[] {
    const device = this.#keys.get(context)?.device;
    return [...this.#keys.values()].filter((k) => k.device === device && k.column !== undefined && k.row !== undefined);
  }

  #widget({ action, settings }: PlacedKey): string {
    const chosen = PREFIX + settings.widget;
    return action === TILE_ACTION && Object.hasOwn(this.#actions, chosen) ? chosen : action;
  }

  #mates(key: PlacedKey): PlacedKey[] {
    const widget = this.#widget(key);
    if (!this.#actions[widget].grouped) return [];
    return groupOf(key, this.#keysOf(widget)).slice(1) as PlacedKey[];
  }

  #keysOf(widget: string): PlacedKey[] {
    return [...this.#keys.values()].filter((k) => this.#widget(k) === widget);
  }

  /** A key without a look of its own takes that of the group it joins. */
  #adopt(key: PlacedKey): void {
    const styled = isPlain(key.settings) && this.#mates(key).find((k) => !isPlain(k.settings));
    if (styled) this.#save(key, styled.settings);
  }

  #save(key: PlacedKey, look: KeySettings): void {
    this.#write(key, parseKeySettings({ ...look, widget: key.settings.widget }));
  }

  /** Does nothing when the key already has these settings, so an echo from the host cannot loop. */
  #write(key: PlacedKey, settings: KeySettings): void {
    if (same(key.settings, settings)) return;
    key.settings = settings;
    this.#host.send({ event: "setSettings", context: key.context, payload: settings });
  }

  #refresh(...widgets: string[]): void {
    for (const widget of new Set(widgets)) {
      const visible = this.#keysOf(widget).length > 0;
      if (!visible) {
        clearInterval(this.#timers.get(widget));
        this.#timers.delete(widget);
        continue;
      }
      if (!this.#timers.has(widget)) this.#startTimer(widget);
      this.#draw(widget);
    }
  }

  #startTimer(widget: string): void {
    const { intervalMs, ticks } = this.#actions[widget];
    const ms = typeof intervalMs === "function" ? intervalMs(this.#theme) : intervalMs;
    if (!ms) return;
    const tick = () => {
      if (!ticks || this.#keysOf(widget).some(ticks)) this.#draw(widget);
    };
    this.#timers.set(widget, setInterval(tick, ms));
  }

  #draw(widget: string): void {
    const keys = this.#keysOf(widget);
    // Render the whole set before sending, so tiles of one picture leave together.
    const frames = this.#actions[widget].render(keys, this.#theme);
    keys.forEach(({ context }, i) => {
      if (this.#lastFrame.get(context) === frames[i]) return;
      this.#lastFrame.set(context, frames[i]);
      const image = `data:image/svg+xml;charset=utf8,${encodeURIComponent(frames[i])}`;
      this.#host.send({ event: "setImage", context, payload: { target: 0, image } });
    });
  }
}

function positions(keys: PlacedKey[]): { key: PlacedKey; x: number; y: number }[] {
  const left = Math.min(...keys.map((k) => k.column!));
  const top = Math.max(...keys.map((k) => k.row!)); // the host counts rows from the bottom
  return keys.map((key) => ({ key, x: key.column! - left, y: top - key.row! }));
}
