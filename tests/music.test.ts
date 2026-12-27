import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTROLS, control } from "../src/actions/controls.ts";
import { FIELDS, field } from "../src/actions/fields.ts";
import { artwork, customImage, nowPlaying, timeline } from "../src/actions/music.ts";
import type { Key } from "../src/core/plugin.ts";
import { DEFAULT_THEME, type KeySettings } from "../src/core/settings.ts";
import { appName, type Artwork, MusicProvider, pickSession, positionAt, type Session, type Volume } from "../src/music/provider.ts";
import { contrast, fromArtwork } from "../src/renderer/colors.ts";
import { escapeXml, fitText, formatTime, textWidth, truncate, withDirection } from "../src/renderer/text.ts";

const session = (over: Partial<Session> = {}): Session => ({
  id: "app", title: "Song", artist: "Artist", album: "Album", artwork: null, status: "playing", rate: 1,
  positionMs: 10_000, durationMs: 60_000, updatedAt: 1000, canToggle: true, canNext: true, canPrevious: true, canStop: true, canSeek: true,
  canShuffle: true, canRepeat: true, shuffle: false, repeat: "none", ...over,
});
const key = (context: string, column = 0, row = 0, settings: KeySettings = {}): Key => ({ context, device: "d", column, row, settings });
const fake = (s?: Session, volume: Volume | null = null) => {
  const sent: string[] = [];
  const send = (c: string) => void sent.push(c);
  const picture = (path: string): Artwork | null => (path === "C:/a.png" ? { uri: "data:file", blurred: "", average: "#808080", vivid: "#808080", width: 1, height: 1 } : null);
  return { picture, session: s, volume, sent, send, sendToSession: send, seek: (ms: number) => send(`seek ${ms}`) };
};

test("a playing app wins over the current paused one", () => {
  const a = session({ id: "a", status: "paused" });
  const b = session({ id: "b" });
  const c = session({ id: "c" });
  assert.equal(pickSession([a, b, c], "a")?.id, "b");
  assert.equal(pickSession([a, b, c], "c")?.id, "c");
  assert.equal(pickSession([a, { ...b, status: "paused" }], "b")?.id, "b");
  assert.equal(pickSession([a], null)?.id, "a");
  assert.equal(pickSession([], null), undefined);
});

test("a chosen player is respected", () => {
  const spotify = session({ id: "Spotify.exe", status: "paused" });
  const other = session({ id: "b" });
  assert.equal(pickSession([other, spotify], "b", "spotify")?.id, "Spotify.exe");
  assert.equal(pickSession([other], "b", "spotify")?.id, "b");
  assert.equal(pickSession([other, spotify], "b", "Spotify.exe")?.id, "Spotify.exe");
  assert.equal(pickSession([other], "b", "Spotify.exe"), undefined); // closed: show nothing rather than another app
});

test("position advances only while playing and stays inside the track", () => {
  assert.equal(positionAt(session(), 6000), 15_000);
  assert.equal(positionAt(session({ status: "paused" }), 6000), 10_000);
  assert.equal(positionAt(session(), 999_999), 60_000);
  assert.equal(positionAt(session({ durationMs: null }), 101_000), 110_000);
  assert.equal(positionAt(session({ updatedAt: -11644473600000 }), 6000), 10_000); // Windows never learned a position
});

test("text helpers", () => {
  assert.equal(escapeXml(`<a & "b">\u0001`), "&lt;a &amp; &quot;b&quot;&gt;");
  assert.match(truncate("שלום עולם ומלואו", 6), /^שלום.*…$/);
  assert.equal(truncate("👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧", 2.5), "👨‍👩‍👧…"); // never cuts inside an emoji
  assert.deepEqual([0, 65_999, 3_661_000].map(formatTime), ["0:00", "1:05", "1:01:01"]);
});

test("text shrinks, wraps between words, and is cut only when nothing else fits", () => {
  assert.deepEqual(fitText("Almost", 120, 120, 30, 18), { size: 30, lines: ["Almost"] });
  assert.deepEqual(fitText("", 120, 120, 40, 18), { size: 40, lines: [] });
  for (const text of ["Bohemian Rhapsody", "אני ואתה נשנה את העולם", "Supercalifragilisticexpialidocious", "a ".repeat(200), "音楽".repeat(40)]) {
    const { size, lines } = fitText(text, 120, 120, 40, 18);
    assert.ok(size >= 18 && lines.length * size * 1.2 <= 120, text);
    for (const l of lines) assert.ok(textWidth(l) * size <= 120, l);
  }
  assert.equal(fitText("Bohemian Rhapsody", 120, 120, 40, 18).lines.join(" "), "Bohemian Rhapsody");
});

test("only text that starts right-to-left is marked so", () => {
  assert.equal(withDirection("הע…", "אני ואתה"), "\u202bהע…\u202c");
  assert.equal(withDirection("Remix", "(שיר) Remix"), "\u202bRemix\u202c");
  assert.equal(withDirection("שיר", "Song שיר"), "שיר");
  assert.equal(withDirection("99", "99"), "99");
});

test("timeline shares one bar and never invents a duration", () => {
  const keys = [key("l", 0, 1), key("r", 1, 1)];
  const [left, right] = timeline(fake(session()), () => 6000).render(keys, DEFAULT_THEME);
  assert.match(left, /viewBox="0 0 /);
  assert.match(right, /viewBox="144 0 /);
  assert.match(left, />0:15<.*>1:00<.*width="264".*width="66"/); // 15 of 60 seconds
  const [live] = timeline(fake(session({ durationMs: null })), () => 1000).render(keys, DEFAULT_THEME);
  assert.equal(live.match(/<text/g)!.length, 1);
  assert.equal(live.match(/<rect/g)!.length, 1); // background only
});

test("neighbouring buttons stay separate, neighbouring text joins", () => {
  const keys = [key("l", 0, 1), key("r", 1, 1)];
  const buttons = control(fake(session()), "next").render(keys, DEFAULT_THEME);
  assert.equal(buttons[0], buttons[1]);
  const titles = field(fake(session()), "title").render(keys, DEFAULT_THEME);
  assert.notEqual(titles[0], titles[1]);
});

test("controls follow the player and ignore presses it cannot handle", () => {
  const playing = control(fake(session()), "playpause").render([key("k")], DEFAULT_THEME)[0];
  const paused = control(fake(session({ status: "paused" })), "playpause").render([key("k")], DEFAULT_THEME)[0];
  assert.notEqual(playing, paused);

  const ok = fake(session());
  control(ok, "next").keyDown!(key("k"));
  assert.deepEqual(ok.sent, ["next"]);
  for (const music of [fake(), fake(session({ canNext: false }))]) {
    control(music, "next").keyDown!(key("k"));
    assert.deepEqual(music.sent, []);
  }
});

test("every control draws, shows its state and stays grey without a player", () => {
  for (const name of Object.keys(CONTROLS) as (keyof typeof CONTROLS)[]) {
    const draw = (m: ReturnType<typeof fake>) => control(m, name).render([key("k")], DEFAULT_THEME)[0];
    assert.match(draw(fake()), /<g fill="#4a4a4a"/, name);
    assert.doesNotMatch(draw(fake(session(), { level: 40, muted: false })), /<g fill="#4a4a4a"|undefined|NaN/, name);
  }
  const draw = (name: keyof typeof CONTROLS, s: Partial<Session>, muted = false) =>
    control(fake(session(s), { level: 40, muted }), name).render([key("k")], DEFAULT_THEME)[0];
  assert.match(draw("shuffle", { shuffle: true }), /<g fill="#1ed760"/);
  assert.match(draw("shuffle", {}), /<g fill="#ffffff"/);
  assert.notEqual(draw("repeat", { repeat: "track" }), draw("repeat", { repeat: "list" }));
  assert.match(draw("volumeup", {}), />40%</);
  assert.match(draw("mute", {}, true), />Muted</);
});

test("glass shows the blurred cover behind keys and one shine per key", () => {
  const art = { uri: "data:x", blurred: "data:y", average: "#808080", vivid: "#808080", width: 100, height: 100 };
  const plain = { ...DEFAULT_THEME, style: "glass" as const };
  const theme = { ...plain, autoColors: true };
  const keys = [key("a", 0, 0, { gap: 20 }), key("b", 1, 0, { gap: 20 })];
  const [bar] = timeline(fake(session({ artwork: art })), () => 1000).render(keys, theme);
  assert.match(bar, /data:y/);
  assert.equal(bar.match(/url\(#sheen\)/g)!.length, 2);
  assert.match(bar, /<rect x="164" y="0" width="144" height="144" fill="url\(#sheen\)"/);
  const [even] = timeline(fake(session({ artwork: art }))).render(keys, plain);
  assert.match(even, /sheen/);
  assert.doesNotMatch(even, /data:y/); // without cover colors every key has the same glass
  assert.doesNotMatch(timeline(fake(session({ artwork: art }))).render(keys, DEFAULT_THEME)[0], /data:y|sheen/);
  const [cover] = artwork(fake(session({ artwork: art }))).render(keys, theme);
  assert.match(cover, /data:x.*url\(#sheen\)/);
});

test("colors from any cover stay readable", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  const shades = ["#000000", "#ffffff", "#808080", "#ff0000", "#0000ff", "#ffff00", "#102040", "#e8d8c0"];
  for (const style of ["flat", "glass"] as const) {
    for (const average of shades) {
      for (const vivid of shades) {
        const t = fromArtwork({ ...DEFAULT_THEME, style }, { uri: "", blurred: "", width: 1, height: 1, average, vivid });
        for (const c of [t.text, t.muted, t.accent]) assert.ok(contrast(c, t.background) >= 4.5, `${average} ${vivid} ${c} on ${t.background}`);
      }
    }
  }
});

test("automatic colors apply only when asked, and a key's own color wins", () => {
  const art = { uri: "data:x", blurred: "data:y", width: 1, height: 1, average: "#402010", vivid: "#ff8800" };
  const draw = (autoColors: boolean, settings: KeySettings = {}) =>
    control(fake(session({ artwork: art })), "playpause").render([key("k", 0, 0, settings)], { ...DEFAULT_THEME, autoColors })[0];
  assert.match(draw(false), /<g fill="#1ed760"/);
  assert.match(draw(true), /<g fill="#ff8800"/);
  assert.match(draw(true, { accent: "#123456" }), /<g fill="#123456"/);
});

test("every text widget draws with and without music", () => {
  const show = (name: keyof typeof FIELDS, s?: Session, settings: KeySettings = {}) =>
    [...field(fake(s), name, () => 6000).render([key("k", 0, 0, settings)], DEFAULT_THEME)[0].matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1]).join(" ");
  const s = session({ id: "SpotifyAB.SpotifyMusic_x!Spotify" });
  const names = Object.keys(FIELDS) as (keyof typeof FIELDS)[];
  assert.deepEqual(names.map((n) => show(n, s, { content: "Hi" })), ["Song", "Artist", "Album", "Spotify", "Playing", "0:15", "-0:45", "1:00", "Hi"]);
  assert.deepEqual(names.map((n) => show(n)), ["", "", "", "", "No music", "", "", "", ""]);
  assert.equal(show("remaining", session({ durationMs: null })), "");
  assert.equal(show("text", s, { content: "<b>" }), "&lt;b&gt;");
});

test("app names are readable", () => {
  const ids = ["Spotify.exe", "chrome.exe", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "OperaSoftware.OperaWebBrowser.1778182833", "Some.Player_x!App"];
  assert.deepEqual(ids.map(appName), ["Spotify", "chrome", "ZuneMusic", "OperaWebBrowser", "Player"]);
});

test("long text scrolls from its start, short text stays put, and new text starts over", () => {
  let now = 50_000;
  const music = { ...fake(session({ title: "A very long title that cannot fit on one key" })) };
  const action = field(music, "title", () => now);
  const keys = [key("k", 0, 0, { scroll: true })];
  const xs = () => [...action.render(keys, DEFAULT_THEME)[0].matchAll(/<text x="(-?[\d.]+)"/g)].map((m) => Number(m[1]));
  const [start, next] = xs();
  assert.equal(start, 12);
  assert.ok(next > 144);
  now += 1900;
  assert.equal(xs()[0], 12);
  now += 1100;
  assert.equal(xs()[0], 12 - 36);
  music.session = session({ title: "Another long title that cannot fit either" });
  assert.equal(xs()[0], 12);
  music.session = session({ title: "שם שיר ארוך מאוד שלא נכנס בכפתור אחד" });
  assert.equal(xs()[0], 132);
  now += 3000;
  assert.equal(xs()[0], 132 + 36);
  music.session = session({ title: "Hi" });
  assert.equal(xs().length, 1);
});

test("custom image draws its file, or a placeholder", () => {
  const draw = (settings: KeySettings) => customImage(fake(session())).render([key("k", 0, 0, settings)], DEFAULT_THEME)[0];
  assert.match(draw({ image: "C:/a.png" }), /data:file/);
  assert.match(draw({ image: "C:/missing.png" }), /♪/);
  assert.match(draw({}), /♪/);
});

test("volume works without a player, and steps are configurable", () => {
  const music = fake(undefined, { level: 40, muted: false });
  control(music, "volumeup").keyDown!(key("k"));
  control(music, "volumedown").keyDown!(key("k", 0, 0, { step: 12 }));
  control(music, "shuffle").keyDown!(key("k"));
  assert.deepEqual(music.sent, ["volume:5", "volume:-12"]);
  const paused = fake(session({ status: "paused" }));
  control(paused, "seekforward").keyDown!(key("k"));
  control(paused, "seekback").keyDown!(key("k", 0, 0, { step: 5 }));
  assert.deepEqual(paused.sent, ["seek 20000", "seek 5000"]);
});

test("now playing escapes titles and shows no invented duration", () => {
  const [svg] = nowPlaying(fake(session({ title: "A<b>&", durationMs: null })), () => 1000).render([key("k")], DEFAULT_THEME);
  assert.match(svg, />A&lt;b&gt;&amp;</);
  assert.match(svg, />0:10</);
  assert.match(nowPlaying(fake()).render([key("k")], DEFAULT_THEME)[0], /No music/);
});

test("artwork covers the whole group without distortion", () => {
  const art = { uri: "data:x", blurred: "data:y", average: "#808080", vivid: "#808080", width: 100, height: 100 };
  const keys = [0, 1, 2].flatMap((c) => [key(`${c}a`, c, 1), key(`${c}b`, c, 2)]);
  const tiles = artwork(fake(session({ artwork: art }))).render(keys, DEFAULT_THEME);
  assert.match(tiles[0], /<image x="0" y="-72" width="432" height="432"/);
  assert.equal(new Set(tiles).size, 6);
  assert.match(artwork(fake(session())).render([key("k")], DEFAULT_THEME)[0], /♪/);
});

test("key settings change the picture", () => {
  const art = { uri: "data:x", blurred: "data:y", average: "#808080", vivid: "#808080", width: 100, height: 100 };
  const wide = (settings: KeySettings) => artwork(fake(session({ artwork: art }))).render([key("a", 0, 0, settings), key("b", 1, 0, settings)], DEFAULT_THEME);
  assert.match(wide({ fit: "contain" })[0], /<image x="72" y="0" width="144" height="144" xlink:href="data:x"/);
  assert.match(wide({ fit: "blur" })[0], /data:y.*data:x/);
  assert.match(wide({ gap: 20 })[1], /viewBox="164 0 .*width="308"/);

  const one = (settings: KeySettings) => [key("a", 0, 0, settings)];
  assert.match(timeline(fake(session()), () => 1500).render(one({ end: "remaining", accent: "#123456" }), DEFAULT_THEME)[0], />0:10<.*>-0:50<.*#123456/);
  assert.match(field(fake(session()), "title").render(one({ align: "left", bold: true, maxSize: 14 }), DEFAULT_THEME)[0], /font-size="14" font-weight="bold".*text-anchor="start"/);
  assert.match(control(fake(session()), "next").render(one({ text: "#123456" }), DEFAULT_THEME)[0], /fill="#123456"/);
});

test("provider reads the bridge, sends commands and survives a crash", { timeout: 15_000 }, async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const log: string[] = [];
  let changed = () => {};
  const next = () => new Promise<void>((resolve) => (changed = resolve));
  let change = next();
  const music = new MusicProvider(process.execPath, ["tests/fakeBridge.mjs"], () => changed(), (l) => void log.push(l));
  const status = () => music.session?.status;
  await change;
  assert.equal(status(), "paused");
  assert.ok(log.includes("bridge: unreadable message"));

  change = next();
  music.sendToSession("toggle");
  await change;
  assert.equal(status(), "playing");

  music.seek(-500); // moves at once, before the bridge answers
  assert.equal(music.session?.positionMs, 0);
  assert.ok(music.session!.updatedAt > 0);
  change = next();
  await change;

  change = next();
  assert.equal(music.picture("C:/x y.png"), null);
  change = next();
  await change;
  assert.equal(music.picture("C:/x y.png")?.uri, "from C:/x y.png");
  assert.deepEqual(music.players, [{ id: "app one", name: "app one" }]);

  change = next();
  music.sendToSession("next");
  await change;
  assert.equal(status(), undefined);
  music.sendToSession("toggle"); // no session: must not throw

  change = next();
  t.mock.timers.tick(5000);
  await change;
  assert.equal(status(), "paused");
  setImmediate(() => process.exit()); // the provider restarts its bridge forever by design
});
