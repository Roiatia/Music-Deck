import WebSocket from "ws";

export interface HostEvent {
  event: string;
  action?: string;
  context?: string;
  device?: string;
  payload?: {
    settings?: Record<string, unknown>;
    coordinates?: { column: number; row: number };
    [request: string]: unknown;
  };
}

export interface LaunchArgs {
  port: number;
  uuid: string;
  registerEvent: string;
}

export function parseArgs(argv: string[]): LaunchArgs {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    if (i < 0 || !argv[i + 1]) throw new Error(`Missing launch argument ${flag}`);
    return argv[i + 1];
  };
  const port = Number(value("-port"));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid -port");
  return { port, uuid: value("-pluginUUID"), registerEvent: value("-registerEvent") };
}

export function parseEvent(raw: string): HostEvent | null {
  try {
    const msg = JSON.parse(raw);
    return typeof msg?.event === "string" ? msg : null;
  } catch {
    return null;
  }
}

export interface Host {
  send(message: object): void;
}

/** The host starts one process per plugin and a new one after a restart, so a closed socket ends this process. */
export function connect(args: LaunchArgs, onEvent: (e: HostEvent) => void, onClose: (reason: string) => void): Host {
  const ws = new WebSocket(`ws://127.0.0.1:${args.port}`);
  const send = (msg: object): void => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };
  ws.on("open", () => {
    send({ uuid: args.uuid, event: args.registerEvent });
    send({ event: "getGlobalSettings", context: args.uuid });
  });
  ws.on("message", (data) => {
    const e = parseEvent(data.toString());
    if (e) onEvent(e);
  });
  ws.on("error", (err) => onClose(err.message));
  ws.on("close", () => onClose("host closed the connection"));

  return { send };
}
