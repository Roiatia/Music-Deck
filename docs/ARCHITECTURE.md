# Architecture

```text
Windows media sessions, volume
        |
WindowsMediaBridge.exe     one JSON line per change; commands come in on stdin
        |
MusicProvider              the only music state; restarts the bridge if it dies
        |
Widgets (src/actions)      state + settings -> one SVG per group of keys
        |
Plugin (src/core)          keys, groups, settings, timers; sends only changed frames
        |
Control Deck               WebSocket on 127.0.0.1
```

| Folder | Content |
|---|---|
| `src/core` | Host protocol, key lifecycle, settings and their validation, designs |
| `src/music` | Music state and the choice of the app to follow |
| `src/renderer` | Canvas and slicing, text fitting, colors, shapes, and `widget.ts`, which every widget is drawn with |
| `src/actions` | The widgets: `music.ts`, text `fields.ts`, `controls.ts` |
| `native/WindowsMediaBridge` | C# program that talks to Windows |
| `propertyInspector` | The settings page inside Control Deck |

## Rules the code relies on

- **Keys never poll.** All read the same state. A redraw follows a change, plus a timer only for moving time and scrolling text.
- **A group is found, not configured.** Neighbouring keys of the same widget form one canvas and share settings. Each key shows its window of it through `viewBox`.
- **All frames of a group are drawn before the first is sent**, so a cover changes on all keys together.
- **Only the plugin writes the shared settings.** The settings page asks for changes.
- **Everything from outside is validated:** host messages, stored settings, imported designs.
- **The plugin exits when Control Deck closes the connection**, and the bridge exits with the plugin.

## Add a widget

1. Text: add an entry to `FIELDS`. Button: add one to `CONTROLS`. Anything else: use `widget()` and register it in `src/index.ts`.
2. Add it to `manifest.json`, to the list and the `data-for` attributes in `propertyInspector/index.html`, and to `docs/config.schema.json`. Tests fail if the manifest or the schema does not match.

The host's Node.js is 20.8.1. Do not use newer features in `src`.
