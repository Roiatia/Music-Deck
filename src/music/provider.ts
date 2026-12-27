import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";

export interface Artwork {
  uri: string;
  /** The same picture, blurred, for use behind it. */
  blurred: string;
  /** "#rrggbb" */
  average: string;
  /** The strongest hue of the picture, or the average when it has none. */
  vivid: string;
  width: number;
  height: number;
}

/** One media app, as sent by native/WindowsMediaBridge. */
export interface Session {
  id: string;
  title: string;
  artist: string;
  album: string;
  artwork: Artwork | null;
  status: string;
  rate: number;
  positionMs: number;
  /** null: unknown, for example a live stream. */
  durationMs: number | null;
  /** When Windows last learned the position. Not positive when it never did. */
  updatedAt: number;
  canToggle: boolean;
  canNext: boolean;
  canPrevious: boolean;
  canStop: boolean;
  canSeek: boolean;
  canShuffle: boolean;
  canRepeat: boolean;
  shuffle: boolean;
  repeat: "none" | "track" | "list";
}

/** Windows master volume, 0 to 100. */
export interface Volume {
  level: number;
  muted: boolean;
}

interface State {
  current: string | null;
  sessions: Session[];
  volume: Volume | null;
}

const EMPTY: State = { current: null, sessions: [], volume: null };

/** "SpotifyAB.SpotifyMusic_zpd!Spotify" -> "Spotify", "chrome.exe" -> "chrome" */
export function appName(id: string): string {
  const [app, entry] = id.split("!");
  if (entry && entry !== "App") return entry.split(".").at(-1)!;
  return app.split("_")[0].replace(/\.(exe|\d+)$/i, "").split(/[.\\]/).at(-1)!;
}

export interface Music {
  readonly session: Session | undefined;
  readonly volume: Volume | null;
  /** Commands are listed in native/WindowsMediaBridge/Program.cs. */
  send(command: string): void;
  sendToSession(command: string): void;
  seek(positionMs: number): void;
  /** The user's own image file. Null while it loads or when it cannot be read. */
  picture(path: string): Artwork | null;
}

/** Automatic: what plays wins; among equals, the one Windows treats as current. For `player` see Theme. */
export function pickSession(sessions: Session[], current: string | null, player = ""): Session | undefined {
  if (player && player !== "spotify") return sessions.find((s) => s.id === player); // never switch away from a chosen app
  const spotify = player && sessions.find((s) => /spotify/i.test(s.id));
  if (spotify) return spotify;
  const playing = sessions.filter((s) => s.status === "playing");
  const candidates = playing.length ? playing : sessions;
  return candidates.find((s) => s.id === current) ?? candidates[0];
}

export function positionAt(s: Session, now: number): number {
  const elapsed = s.status === "playing" && s.updatedAt > 0 ? (now - s.updatedAt) * s.rate : 0;
  return Math.min(Math.max(0, s.positionMs + elapsed), s.durationMs ?? Infinity);
}

const RESTART_MS = 5000;

/** The only source of music state. Runs one bridge process and restarts it if it dies. */
export class MusicProvider implements Music {
  session: Session | undefined;
  #latest = EMPTY;
  #player = "";
  #pictures = new Map<string, Artwork | null>();
  #child: ChildProcess | undefined;
  #command: string;
  #args: string[];
  #onChange: () => void;
  #log: (line: string) => void;

  constructor(command: string, args: string[], onChange: () => void, log: (line: string) => void) {
    this.#command = command;
    this.#args = args;
    this.#onChange = onChange;
    this.#log = log;
    this.#start();
  }

  get volume(): Volume | null {
    return this.#latest.volume;
  }

  /** Open apps, and the chosen one even while it is closed. */
  get players(): { id: string; name: string }[] {
    const ids = new Set(this.#latest.sessions.map((s) => s.id));
    if (this.#player && this.#player !== "spotify") ids.add(this.#player);
    return [...ids].map((id) => ({ id, name: appName(id) }));
  }

  picture(path: string): Artwork | null {
    if (!this.#pictures.has(path)) {
      this.#pictures.set(path, null);
      this.send(`image ${path}`);
    }
    return this.#pictures.get(path)!;
  }

  setPlayer(player: string): void {
    this.#player = player;
    this.#update(this.#latest);
  }

  send(command: string): void {
    this.#child?.stdin?.write(`${command}\n`);
  }

  sendToSession(command: string): void {
    if (this.session) this.send(`${command} ${this.session.id}`);
  }

  seek(positionMs: number): void {
    if (!this.session) return;
    const target = Math.round(Math.min(Math.max(0, positionMs), this.session.durationMs ?? Infinity));
    this.sendToSession(`seek:${target}`);
    // Move at once, so a second quick press adds to the first instead of repeating it.
    this.session = { ...this.session, positionMs: target, updatedAt: Date.now() };
    this.#onChange();
  }

  #start(): void {
    // The bridge exits when our end of its stdin closes, so it cannot outlive the plugin.
    const child = spawn(this.#command, this.#args, { windowsHide: true });
    this.#child = child;
    this.#pictures.clear(); // whatever the last bridge was asked is asked again
    child.stdin.on("error", () => {}); // the bridge died mid-write; "close" below handles it
    child.stderr.on("data", (d) => this.#log(`bridge: ${String(d).trim()}`));
    child.on("error", (err) => this.#log(`bridge: ${err.message}`));
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const message = JSON.parse(line);
        if (message.image) {
          this.#pictures.set(message.image, message.picture);
          this.#onChange();
        } else this.#update(message);
      } catch {
        this.#log("bridge: unreadable message");
      }
    });
    child.on("close", (code) => {
      this.#log(`bridge: stopped (${code}), restarting`);
      this.#update(EMPTY);
      setTimeout(() => this.#start(), RESTART_MS);
    });
  }

  #update(latest: State): void {
    this.session = pickSession(latest.sessions, latest.current, this.#player);
    this.#latest = latest;
    this.#onChange();
  }
}
