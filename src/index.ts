import { appendFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTROLS, control } from "./actions/controls.ts";
import { FIELDS, field } from "./actions/fields.ts";
import { artwork, customImage, emptyTile, nowPlaying, timeline } from "./actions/music.ts";
import { connect, type HostEvent, parseArgs } from "./core/connection.ts";
import { Library } from "./core/library.ts";
import { type Action, Plugin, PREFIX, TILE_ACTION } from "./core/plugin.ts";
import { MusicProvider } from "./music/provider.ts";

const logFile = fileURLToPath(new URL("../musicdeck.log", import.meta.url)); // host Node is 20.8: no import.meta.dirname
writeFileSync(logFile, ""); // one run per file, so it cannot grow forever
const log = (line: string) => appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);

process.on("uncaughtException", (err) => {
  log(`crash: ${err.stack}`);
  process.exit(1);
});

/** One action per entry of a table, named after it. */
const actions = <T extends object>(table: T, make: (name: keyof T) => Action): Record<string, Action> =>
  Object.fromEntries(Object.keys(table).map((name) => [PREFIX + name, make(name as keyof T)]));

const args = parseArgs(process.argv);

function onEvent(e: HostEvent): void {
  if (e.event === "willAppear" || e.event === "willDisappear") {
    log(`${e.event} ${e.action} ${JSON.stringify(e.payload?.coordinates ?? "no coordinates")}`);
  }
  if (e.event === "didReceiveGlobalSettings") library.load(e.payload?.settings);
  else if (e.event === "sendToPlugin" && e.payload && e.context) {
    const message = library.handle(e.payload, e.context);
    if (e.payload.theme) return; // an answer would move the color picker the user is dragging
    const payload = {
      theme: library.theme,
      players: music.players,
      presets: library.names,
      message,
      settings: e.payload.apply ? plugin.settingsOf(e.context) : undefined,
    };
    host.send({ event: "sendToPropertyInspector", action: e.action, context: e.context, payload });
  } else plugin.handle(e);
}

const host = connect(args, onEvent, (reason) => {
  log(`exit: ${reason}`);
  process.exit(0);
});
const bridge = fileURLToPath(new URL("../bridge/WindowsMediaBridge.exe", import.meta.url));
const music = new MusicProvider(bridge, [], () => plugin.redraw(), log);
const widgets: Record<string, Action> = {
  "com.roi.musicdeck.artwork": artwork(music),
  "com.roi.musicdeck.image": customImage(music),
  ...actions(FIELDS, (name) => field(music, name)),
  "com.roi.musicdeck.timeline": timeline(music),
  "com.roi.musicdeck.nowplaying": nowPlaying(music),
  ...actions(CONTROLS, (name) => control(music, name)),
};
const plugin = new Plugin(host, { ...widgets, [TILE_ACTION]: emptyTile(music) });
const library = new Library(
  plugin,
  Object.keys(widgets).map((uuid) => uuid.slice(PREFIX.length)),
  join(homedir(), "Downloads"),
  (theme) => {
    music.setPlayer(theme.player);
    plugin.setTheme(theme);
  },
  (settings) => host.send({ event: "setGlobalSettings", context: args.uuid, payload: settings }),
);
log(`started, node ${process.version}`);
