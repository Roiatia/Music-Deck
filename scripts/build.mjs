import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { build } from "esbuild";

const out = "dist/com.roi.musicdeck.sdPlugin";
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: ["src/index.ts"],
  outfile: `${out}/plugin/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  external: ["bufferutil", "utf-8-validate"], // optional native speed-ups of ws
  legalComments: "inline",
  // ws is CommonJS and needs require() inside an ES module bundle
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
execFileSync("dotnet", ["build", "native/WindowsMediaBridge", "-c", "Release", "-o", `${out}/bridge`, "--nologo", "-v", "q"], { stdio: "inherit" });
for (const item of ["manifest.json", "static", "propertyInspector"]) cpSync(item, `${out}/${item}`, { recursive: true });
cpSync("LICENSE", `${out}/licenses/music-deck.txt`);
cpSync("node_modules/ws/LICENSE", `${out}/licenses/ws.txt`);
console.log(`Built ${out}`);
