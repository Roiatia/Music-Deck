# Compatibility report (Phase 0)

Checked on 2026-12-27 against fifine Control Deck 3.10.194.0805 on Windows 11.
"Verified" means seen in the installed host or in the running reference plugins. Items marked "live" were seen with Music Deck running in Control Deck.

## Verified

| Topic | Finding |
|---|---|
| Plugin folder | `%APPDATA%\HotSpot\StreamDock\plugins\<id>.sdPlugin` |
| Runtime | Host starts JS plugins with its own `node20.exe`, version **20.8.1**. No `import.meta.dirname` (added in 20.11), no global `WebSocket`. |
| Launch arguments | `-port <n> -pluginUUID <id> -registerEvent registerPlugin -info <json>`, so `argv[3]`, `[5]`, `[7]`, `[9]`. We read them by flag name. |
| `-info` | `application` (language, version), `devicePixelRatio`, `devices[]` with `id`, `name`, `size {columns, rows}`. |
| Version reported in `-info` | `3.10.188.226`, although the exe is 3.10.194.0805. `Software.MinimumVersion` must be compared with the former. |
| Connection | `ws://127.0.0.1:<port>`; first message `{"uuid","event"}`. |
| Reconnect | Reference plugins exit when the socket closes. Music Deck does the same. |
| `setImage` | `{"event","context","payload":{"target":0,"image":"data:..."}}`. The Spotify plugin sends `data:image/svg+xml;charset=utf8,<url-encoded>` and JPEG base64. |
| Other commands used by references | `setTitle`, `setState`, `setSettings`, `getGlobalSettings`, `setGlobalSettings`, `showAlert`, `showOk`, `sendToPropertyInspector`, `openUrl` |
| Manifest | `SDKVersion` 1, `CodePathWin`, `Nodejs.Version` "20". Every action in all six installed plugins has a `PropertyInspectorPath`, so we supply one too. |
| Property Inspector | Host calls `connectElgatoStreamDeckSocket(port, uuid, event, app, info)`. |
| Device | D6 and D6-Pro report 5 columns x 3 rows. Several devices can be listed at once, so groups are kept per device. |
| Key positions (live) | `willAppear` has `payload.coordinates {column, row}`. Column 0 is left, **row 0 is the bottom row**. |
| SVG (live) | Control Deck draws text, gradients, bitmaps inside an SVG, and a `viewBox` that does not start at 0,0. |
| Reference key images | 145 x 145 px files; SVGs use 144 x 144. |

## To confirm on the D6

- Recovery after the computer sleeps.
- Real key resolution and the gap between keys.

Later phases: native profile import, Hebrew text rendering.

## Windows media sessions (GSMTC)

Read on the same computer with `WindowsMediaBridge.exe`:

- Spotify (Store version) reports title, artist, album, 300 x 300 artwork, position, duration, state and supported commands. No Spotify login is needed.
- While paused, Spotify refreshed its position about every 4.5 seconds. Between updates the plugin advances it by the clock.
- A browser (Opera) shows up as a second session, here with a title only and no next/previous.
- Automatic choice: a playing app wins, then the one Windows calls current. Choosing an app by hand is in the settings page. Some apps put a version in their id (Opera does), so that choice can be lost when they update.
- Stop, seek, shuffle and repeat work with Spotify, confirmed on the D6. Volume keys use Windows Core Audio on the default playback device.
- The bridge targets .NET Framework 4.8, which is part of Windows 10 (1903 and later) and 11. It exits when the plugin does.

## Settings

- Key settings: the page sends `setSettings`; the plugin gets `didReceiveSettings` and copies them to connected neighbours.
- Shared look and player: stored as global settings. Only the plugin writes them; the page asks through `sendToPlugin`.
- Everything read back is validated in `src/core/settings.ts`.
- Confirmed in Control Deck: changes show at once and survive a restart.

- Control Deck replaces the browser's file dialog and calls `onFilePickerReturn` with a path (seen in the reference plugins). Custom Image accepts that or a typed path, on local drives only. Choosing a file works in Control Deck.
- One key scrolling at 8 frames per second cost Control Deck about 11% of one CPU core, and the plugin 1.6%. It looked choppy, so the default is now 20, which looks smooth on the D6.

## Pages

Leaving the page sends `willDisappear` for all its keys and coming back sends `willAppear`. The keys return with the current track. Confirmed on the D6, together with Control Deck's own page keys.

## Resources

Measured for 25 seconds with version 0.7.2 and a full page of 13 keys, on a computer with 16 logical cores:

| Process | CPU, share of one core | Memory |
|---|---|---|
| Music Deck (Node.js) | 0.9% | 38 MB |
| WindowsMediaBridge | 0.1% | 45 MB |
| Control Deck, all of its work | 17.2% | 258 MB |

Control Deck's figure includes everything else it does; it was not measured without Music Deck.

## Architecture decision

The plugin starts one bridge process and all keys read the same state from it, so keys never poll.

Each widget draws one SVG for its whole canvas. Every key gets the same content with a different `viewBox`, so the host does the slicing.
This needs no image library. Confirmed in the Control Deck window with a 4x2 test picture.
