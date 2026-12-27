import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { WebSocketServer } from "ws";
import { CONTROLS } from "../src/actions/controls.ts";
import { FIELDS } from "../src/actions/fields.ts";

const root = "dist/com.roi.musicdeck.sdPlugin";

// Runs the packaged plugin against a mock host. HOST_NODE selects the Node.js that ships with Control Deck.
test("built plugin registers, draws six tiles and exits with the host", { timeout: 60_000 }, async () => {
  execFileSync(process.execPath, ["scripts/build.mjs"]);

  const manifest = JSON.parse(readFileSync(`${root}/manifest.json`, "utf8"));
  const files = [manifest.CodePathWin, manifest.Icon, manifest.CategoryIcon];
  const bundle = readFileSync(`${root}/plugin/index.mjs`, "utf8");
  const unknown = manifest.Actions.map((a: any) => a.UUID.split(".").pop()).filter((name: string) => name !== "tile" && !(name in CONTROLS) && !(name in FIELDS) && !bundle.includes(`"com.roi.musicdeck.${name}"`));
  assert.deepEqual(unknown, []);
  for (const a of manifest.Actions) files.push(a.Icon, a.PropertyInspectorPath, a.States[0].Image);
  for (const f of files) assert.ok(existsSync(`${root}/${f}`), f);

  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const { port } = server.address() as { port: number };
  const child = spawn(process.env.HOST_NODE ?? process.execPath, [
    `${root}/${manifest.CodePathWin}`,
    ...["-port", `${port}`, "-pluginUUID", "UUID1", "-registerEvent", "registerPlugin", "-info", "{}"],
  ]);
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));
  const exit = once(child, "exit");
  const orExit = <T>(p: Promise<T>) =>
    Promise.race([p, exit.then(([code]) => assert.fail(`plugin exited early (${code}): ${stderr}`))]);
  try {
    const [socket] = await orExit(once(server, "connection"));
    const messages: any[] = [];
    const drawn = new Promise<void>((resolve) =>
      socket.on("message", (raw: Buffer) => {
        const msg = JSON.parse(raw.toString());
        messages.push(msg);
        if (msg.event === "registerPlugin") {
          socket.send("not json");
          for (let i = 0; i < 6; i++) {
            const coordinates = { column: 2 + (i % 3), row: Math.floor(i / 3) };
            const action = "com.roi.musicdeck.artwork";
            socket.send(JSON.stringify({ event: "willAppear", action, context: `k${i}`, device: "d", payload: { coordinates } }));
          }
        }
        if (msg.context === "k5") socket.send(JSON.stringify({ event: "sendToPlugin", action: "x", context: "pi", payload: { theme: { accent: "#ff0000" } } }));
        if (msg.event === "setGlobalSettings") socket.send(JSON.stringify({ event: "sendToPlugin", action: "x", context: "pi", payload: { request: "state" } }));
        if (msg.event === "sendToPropertyInspector") resolve();
      }),
    );
    await orExit(drawn);
    assert.deepEqual(messages[0], { uuid: "UUID1", event: "registerPlugin" });
    assert.deepEqual(messages[1], { event: "getGlobalSettings", context: "UUID1" });
    const saved = messages.find((m) => m.event === "setGlobalSettings");
    assert.equal(saved.context, "UUID1");
    assert.equal(saved.payload.accent, "#ff0000");
    const state = messages.find((m) => m.event === "sendToPropertyInspector");
    assert.equal(state.context, "pi");
    assert.equal(state.payload.theme.accent, "#ff0000");
    assert.ok(Array.isArray(state.payload.players));
    assert.ok(state.payload.presets.layouts.length > 0);
    assert.deepEqual(saved.payload.saved, []);
    const last = new Map(messages.filter((m) => m.event === "setImage").map((m) => [m.context, m]));
    const views = [...last.values()].map((m) => {
      const [prefix, svg] = m.payload.image.split(/,(.*)/s);
      assert.equal(prefix, "data:image/svg+xml;charset=utf8");
      return /viewBox="(\d+ \d+)/.exec(decodeURIComponent(svg))![1];
    });
    assert.deepEqual(views.sort(), ["0 0", "0 144", "144 0", "144 144", "288 0", "288 144"]);

    socket.close();
    assert.equal((await exit)[0], 0);
  } finally {
    child.kill();
    for (const c of server.clients) c.terminate();
    server.close();
  }
});
