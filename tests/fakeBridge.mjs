// Stands in for WindowsMediaBridge.exe: one session, and "toggle" flips its state. "next" crashes it.
import { createInterface } from "node:readline";
let status = "paused";
const send = () =>
  console.log(JSON.stringify({ current: "app one", sessions: [{ id: "app one", title: "T", status, rate: 1, positionMs: 0, durationMs: null, updatedAt: 0 }] }));
console.log("not json");
send();
createInterface({ input: process.stdin })
  .on("line", (line) => {
    if (line === "next app one") process.exit(3);
    if (line.startsWith("image ")) return console.log(JSON.stringify({ image: line.slice(6), picture: { uri: `from ${line.slice(6)}` } }));
    if (line === "toggle app one") status = status === "playing" ? "paused" : "playing";
    send();
  })
  .on("close", () => process.exit(0));
