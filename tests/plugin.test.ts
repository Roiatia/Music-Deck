import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs, parseEvent } from "../src/core/connection.ts";
import type { HostEvent } from "../src/core/connection.ts";
import { type Action, type Key, Plugin } from "../src/core/plugin.ts";
import { DEFAULT_THEME, parseKeySettings, parseTheme } from "../src/core/settings.ts";
import { tilesByPosition } from "../src/renderer/canvas.ts";

const key = (context: string, column?: number, row?: number, device = "d1"): Key => ({ context, device, column, row, settings: {} });

function setup(action: Action) {
  const sent: [string, string][] = [];
  const saved: [string, unknown][] = [];
  const send = (msg: any) => void (msg.event === "setImage" ? sent.push([msg.context, msg.payload.image]) : saved.push([msg.context, msg.payload]));
  const plugin = new Plugin({ send }, { a: action });
  const fire = (event: string, context: string, action = "a", payload?: HostEvent["payload"]) =>
    plugin.handle({ event, context, action, device: "d1", payload });
  return { sent, saved, fire, plugin };
}

test("launch arguments are validated", () => {
  const argv = ["node", "x", "-port", "18618", "-pluginUUID", "U", "-registerEvent", "registerPlugin", "-info", "{}"];
  assert.deepEqual(parseArgs(argv), { port: 18618, uuid: "U", registerEvent: "registerPlugin" });
  assert.throws(() => parseArgs(["node", "x"]), /-port/);
  assert.throws(() => parseArgs(["-port", "abc", "-pluginUUID", "U", "-registerEvent", "r"]), /Invalid -port/);
});

test("invalid messages are ignored", () => {
  for (const raw of ["{", "null", "[]", "5", '{"event":1}']) assert.equal(parseEvent(raw), null);
  assert.equal(parseEvent('{"event":"keyDown"}')?.event, "keyDown");
});

test("six keys form one 3x2 group, wherever it sits and whatever the order", () => {
  const keys = [key("f", 4, 1), key("a", 2, 0), key("b", 3, 0), key("c", 4, 0), key("d", 2, 1), key("e", 3, 1)];
  const tiles = tilesByPosition(keys);
  assert.deepEqual(tiles[0], { x: 2, y: 0, width: 3, height: 2 });
  assert.deepEqual(tiles[1], { x: 0, y: 1, width: 3, height: 2 }); // row 0 is the bottom row
  assert.equal(new Set(tiles.map((t) => `${t!.x},${t!.y}`)).size, 6);
});

test("separate groups, other devices and keys without a position do not mix", () => {
  const single = { x: 0, y: 0, width: 1, height: 1 };
  const tiles = tilesByPosition([key("a", 0, 0), key("b", 1, 0, "d2"), key("c"), key("d", 2, 0), key("e", 3, 0), key("f", 4, 1)]);
  assert.deepEqual(tiles, [single, single, single, { x: 0, y: 0, width: 2, height: 1 }, { x: 1, y: 0, width: 2, height: 1 }, single]);
});

test("unchanged frames are not sent again, but a key that reappears is redrawn", () => {
  const { sent, fire } = setup({ render: (keys) => keys.map(() => "same") });
  fire("willAppear", "k1");
  fire("willAppear", "k2");
  assert.deepEqual(sent.map(([c]) => c), ["k1", "k2"]);
  fire("willDisappear", "k1");
  fire("willAppear", "k1");
  assert.deepEqual(sent.map(([c]) => c), ["k1", "k2", "k1"]);
});

test("the timer runs only while a key is visible", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let renders = 0;
  const { fire } = setup({ intervalMs: 1000, render: (keys) => (renders++, keys.map(() => "x")) });
  fire("willAppear", "k1");
  fire("willAppear", "k2");
  renders = 0;
  t.mock.timers.tick(3000);
  assert.equal(renders, 3); // one shared timer, not one per key
  fire("willDisappear", "k1");
  fire("willDisappear", "k2");
  renders = 0;
  t.mock.timers.tick(5000);
  assert.equal(renders, 0);
});

test("events for unknown actions and keys do nothing", () => {
  const { sent, fire } = setup({ render: (keys) => keys.map(() => "x") });
  fire("willAppear", "k1", "other");
  fire("willAppear", "k1", "constructor");
  fire("didReceiveSettings", "never-appeared");
  fire("keyDown", "never-appeared");
  assert.equal(sent.length, 0);
});

test("settings reach the whole group, new neighbours adopt them, and an echo does not loop", () => {
  const { saved, fire } = setup({ grouped: true, render: (keys) => keys.map((k) => JSON.stringify(k.settings)) });
  const at = (column: number, settings = {}) => ({ coordinates: { column, row: 0 }, settings });
  fire("willAppear", "k0", "a", at(0));
  fire("willAppear", "k1", "a", at(1));
  fire("willAppear", "far", "a", at(4));
  fire("didReceiveSettings", "k0", "a", { settings: { bold: true, junk: 1 } });
  assert.deepEqual(saved, [["k1", { bold: true }]]);
  fire("didReceiveSettings", "k1", "a", { settings: { bold: true } });
  assert.equal(saved.length, 1);
  fire("willAppear", "k2", "a", at(2));
  assert.deepEqual(saved[1], ["k2", { bold: true }]);
  fire("didReceiveSettings", "k2", "a", { settings: {} });
  assert.deepEqual(saved.slice(2), [["k1", {}], ["k0", {}]]);
});

test("ungrouped keys keep their settings to themselves, and a theme change redraws", () => {
  const { sent, saved, fire, plugin } = setup({ render: (keys, theme) => keys.map(() => theme.accent) });
  fire("willAppear", "k0", "a", { coordinates: { column: 0, row: 0 } });
  fire("willAppear", "k1", "a", { coordinates: { column: 1, row: 0 } });
  fire("didReceiveSettings", "k0", "a", { settings: { text: "#112233" } });
  assert.deepEqual(saved, []);
  sent.length = 0;
  plugin.setTheme({ ...DEFAULT_THEME, accent: "#ff0000" });
  assert.equal(sent.length, 2);
});

test("an idle action skips its timer work", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let renders = 0;
  let busy = false;
  const { fire } = setup({ intervalMs: 100, ticks: () => busy, render: (keys) => (renders++, keys.map(() => "x")) });
  fire("willAppear", "k1");
  renders = 0;
  t.mock.timers.tick(1000);
  assert.equal(renders, 0);
  busy = true;
  t.mock.timers.tick(1000);
  assert.equal(renders, 10);
});

test("changing the frame rate replaces the running timer", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let renders = 0;
  const { fire, plugin } = setup({ intervalMs: (theme) => 1000 / theme.scrollFps, render: (keys) => (renders++, keys.map(() => "x")) });
  const inOneSecond = () => {
    renders = 0;
    t.mock.timers.tick(1000);
    return renders;
  };
  fire("willAppear", "k1");
  assert.equal(inOneSecond(), 20);
  plugin.setTheme({ ...DEFAULT_THEME, scrollFps: 10 });
  assert.equal(inOneSecond(), 10);
  fire("willDisappear", "k1");
  plugin.setTheme(DEFAULT_THEME);
  assert.equal(inOneSecond(), 0);
});

test("rapid changes end on the newest state, with all tiles sent together", () => {
  let cover = "";
  const { fire, sent, plugin } = setup({ grouped: true, render: (keys) => keys.map(() => `<svg>${cover}</svg>`) });
  const keys = ["a", "b", "c", "d", "e", "f"];
  for (const k of keys) fire("willAppear", k);
  sent.length = 0;
  for (cover of ["one", "", "two", "", "three"]) plugin.redraw();
  assert.equal(sent.length, 5 * keys.length);
  const last = sent.slice(-6);
  assert.deepEqual(last.map(([context]) => context), keys);
  for (const [, image] of last) assert.match(decodeURIComponent(image), /three/);
});

test("stored settings are validated", () => {
  for (const image of ["\\\\server\\share\\a.png", "http://x/a.png", "C:\\a\nimage D:\\b", "a.png"]) assert.deepEqual(parseKeySettings({ image }), {}, image);
  assert.deepEqual(parseKeySettings({ image: "C:\\תמונות\\a b.png" }), { image: "C:\\תמונות\\a b.png" });
  assert.deepEqual(parseTheme(null), DEFAULT_THEME);
  assert.deepEqual(parseTheme({ accent: '"/><script>', font: "Evil", player: 5 }), DEFAULT_THEME);
  assert.equal(parseTheme({ accent: "#ABCDEF" }).accent, "#ABCDEF");
  assert.deepEqual(parseKeySettings({ text: "red", maxSize: 999, gap: -4, fit: "x", bold: "yes", align: "left" }), { maxSize: 60, align: "left", gap: 0 });
  assert.deepEqual(parseKeySettings(undefined), {});
});
