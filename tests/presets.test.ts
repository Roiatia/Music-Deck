import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CONTROLS } from "../src/actions/controls.ts";
import { FIELDS } from "../src/actions/fields.ts";
import { Library } from "../src/core/library.ts";
import { type Action, Plugin, PREFIX, TILE_ACTION } from "../src/core/plugin.ts";
import { LAYOUTS, LOOKS, parsePreset, toFile } from "../src/core/presets.ts";
import type { Theme } from "../src/core/settings.ts";

const WIDGETS = ["artwork", "timeline", "nowplaying", "image", ...Object.keys(FIELDS), ...Object.keys(CONTROLS)];

function setup(t: { after(fn: () => void): void }) {
  const folder = mkdtempSync(join(tmpdir(), "musicdeck-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const saved = new Map<string, any>();
  const stored: any[] = [];
  const themes: Theme[] = [];
  const draw = (grouped: boolean): Action => ({ grouped, render: (keys) => keys.map((k) => JSON.stringify(k.settings)) });
  const actions = Object.fromEntries(WIDGETS.map((w) => [PREFIX + w, draw(!(w in CONTROLS))]));
  const plugin = new Plugin(
    { send: (m: any) => void (m.event === "setSettings" && saved.set(m.context, m.payload)) },
    { ...actions, [TILE_ACTION]: draw(false) },
  );
  const library = new Library(plugin, WIDGETS, folder, (theme) => void themes.push(theme), (s) => void stored.push(s));
  // Columns from the left, rows from the bottom, as the host counts.
  const place = (column: number, row: number, action = TILE_ACTION, settings = {}, device = "d") =>
    plugin.handle({ event: "willAppear", action, context: `${column},${row}`, device, payload: { coordinates: { column, row }, settings } });
  return { folder, saved, stored, themes, plugin, library, place };
}

test("built-in designs are valid and use known widgets", () => {
  const names = [...LAYOUTS, ...LOOKS].map((p) => p.name);
  assert.equal(new Set(names).size, names.length);
  for (const p of [...LAYOUTS, ...LOOKS]) assert.deepEqual(parsePreset(JSON.parse(JSON.stringify(toFile(p))), WIDGETS), p);
});

test("the default dashboard fills a page of tiles and leaves other keys alone", (t) => {
  const { saved, library, place } = setup(t);
  for (let column = 0; column < 5; column++) for (const row of [1, 2]) place(column, row);
  for (const column of [1, 2, 3]) place(column, 0);
  place(0, 0, PREFIX + "stop");
  assert.match(library.handle({ apply: LAYOUTS[0].name }, "0,2"), /^Applied/);
  const row = (r: number) => [0, 1, 2, 3, 4].map((c) => saved.get(`${c},${r}`)?.widget);
  assert.deepEqual(row(2), ["title", "artist", "artwork", "artwork", "artwork"]);
  assert.deepEqual(row(1), ["timeline", "timeline", "artwork", "artwork", "artwork"]);
  assert.deepEqual(row(0), [undefined, "previous", "playpause", "next", undefined]);
});

test("a layout works anywhere on the page, and needs tiles", (t) => {
  const { saved, library, place } = setup(t);
  place(4, 2, PREFIX + "title");
  assert.match(library.handle({ apply: LAYOUTS[1].name }, "4,2"), /Music Deck Tile/);
  for (const column of [1, 2, 3]) for (const row of [0, 1]) place(column, row);
  library.handle({ apply: LAYOUTS[1].name }, "1,1");
  assert.equal(saved.get("1,1").widget, "artwork");
  assert.equal(saved.get("2,0").widget, "timeline");
});

test("save, export, import and apply bring a page back", (t) => {
  const { folder, saved, stored, library, place } = setup(t);
  library.handle({ theme: { accent: "#ff0000", player: "my.app" } }, "");
  place(0, 2, PREFIX + "title", { bold: true });
  place(1, 2, TILE_ACTION, { widget: "image", image: "C:\\Users\\me\\a.png", fit: "blur" });
  assert.match(library.handle({ save: " My: page " }, "0,2"), /Saved/);
  library.handle({ export: "My: page" }, "0,2");
  library.handle({ export: "My: page" }, "0,2");
  assert.deepEqual(readdirSync(folder).sort(), ["Music Deck - My_ page (2).json", "Music Deck - My_ page.json"]);
  const file = join(folder, "Music Deck - My_ page.json");
  assert.doesNotMatch(readFileSync(file, "utf8"), /Users|my\.app/); // nothing personal is shared

  assert.match(library.handle({ import: file }, "0,2"), /Imported "My: page \(2\)"/);
  place(3, 0);
  place(4, 0);
  library.handle({ apply: "My: page (2)" }, "3,0");
  assert.equal(library.theme.player, "my.app");
  assert.equal(library.theme.accent, "#ff0000");

  const again = setup(t);
  again.library.load(JSON.parse(JSON.stringify(stored.at(-1))));
  assert.deepEqual(again.library.names.saved, ["My: page", "My: page (2)"]);
  assert.match(again.library.handle({ remove: "My: page" }, ""), /Deleted/);
  assert.deepEqual(again.library.names.saved, ["My: page (2)"]);
  assert.equal(saved.get("1,2")?.widget, "title"); // tiles count from the top left tile
});

test("bad files are refused with a reason and change nothing", (t) => {
  const { folder, stored, library } = setup(t);
  const file = join(folder, "x.json");
  const good = { format: "music-deck", version: 1, name: "x" };
  const key = { x: 0, y: 0, widget: "title" };
  const cases: [unknown, RegExp][] = [
    ["not json", /Could not read/],
    [[], /not a Music Deck/],
    [{ ...good, version: 2, layout: [] }, /another version/],
    [{ ...good, name: " " }, /no name/],
    [good, /empty/],
    [{ ...good, layout: {} }, /not valid/],
    [{ ...good, layout: [{ ...key, widget: "constructor" }] }, /does not know/],
    [{ ...good, layout: [{ ...key, x: -1 }] }, /does not know/],
    [{ ...good, layout: [key, key] }, /twice/],
  ];
  for (const [content, message] of cases) {
    writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
    assert.match(library.handle({ import: file }, ""), message);
  }
  assert.match(library.handle({ import: "\\\\server\\x.json" }, ""), /on this computer/);
  assert.equal(stored.length, 0);
  library.load({ saved: [good, { ...good, layout: [key] }] }); // one broken entry does not lose the others
  assert.deepEqual(library.names.saved, ["x"]);
});

test("a tile joins neighbours that show the same, and keeps its own widget", (t) => {
  const { saved, plugin, place } = setup(t);
  place(0, 0, PREFIX + "title", { bold: true });
  place(1, 0);
  const set = (context: string, action: string, settings: object) =>
    plugin.handle({ event: "didReceiveSettings", action, context, payload: { settings: settings as any } });
  set("1,0", TILE_ACTION, { widget: "title" });
  assert.deepEqual(saved.get("1,0"), { bold: true, widget: "title" });
  set("0,0", PREFIX + "title", { align: "left" });
  assert.deepEqual(saved.get("1,0"), { align: "left", widget: "title" });
  set("1,0", TILE_ACTION, { widget: "title", align: "right" });
  assert.deepEqual(saved.get("0,0"), { align: "right" });
});

test("the published schema lists the same widgets", () => {
  const schema = JSON.parse(readFileSync("docs/config.schema.json", "utf8"));
  assert.deepEqual([...schema.properties.layout.items.properties.widget.enum].sort(), [...WIDGETS].sort());
});
