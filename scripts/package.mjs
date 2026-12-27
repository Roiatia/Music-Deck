import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import "./build.mjs";

// The zip holds one folder with the plugin, the scripts and the guide.
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const name = `music-deck-${version}`;
const folder = `dist/${name}`;
rmSync(folder, { recursive: true, force: true });
rmSync(`${folder}.zip`, { force: true });
mkdirSync(folder);
cpSync("dist/com.roi.musicdeck.sdPlugin", `${folder}/com.roi.musicdeck.sdPlugin`, { recursive: true });
cpSync("scripts/install-dev.ps1", `${folder}/install.ps1`);
for (const script of ["uninstall.ps1", "collect-logs.ps1"]) cpSync(`scripts/${script}`, `${folder}/${script}`);
cpSync("scripts/release", folder, { recursive: true });
for (const guide of ["INSTALL.md", "INSTALL.he.md"]) cpSync(`docs/${guide}`, `${folder}/${guide}`);
// Windows' own tar writes zip files; Git's tar, often first on the PATH, does not.
execFileSync(`${process.env.SystemRoot}\\System32\\tar.exe`, ["-a", "-c", "-f", `${name}.zip`, name], { cwd: "dist" });
rmSync(folder, { recursive: true });
console.log(`Packaged ${folder}.zip`);
