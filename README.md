# Music Deck

A customizable music dashboard plugin for the FIFINE D6 (fifine Control Deck / StreamDock).

**[Download the latest version](https://github.com/Roiatia/Music-Deck/releases/latest)** | [Installation guide](docs/INSTALL.md) | [מדריך התקנה בעברית](docs/INSTALL.he.md)

![Music Deck on a 5 x 3 page: artist and scrolling title, a progress bar over two keys, the album cover over six keys, and playback buttons](docs/images/dashboard.gif)

Tested on one FIFINE D6. Other devices are untested. It shows and controls whatever plays in Windows (Spotify, browsers and other apps that report to Windows).
See [the compatibility report](docs/COMPATIBILITY.md).

## Install

1. [Download](https://github.com/Roiatia/Music-Deck/releases/latest) `music-deck-<version>.zip`, listed under **Assets**. Not "Source code".
2. Extract it, quit Control Deck from its tray icon and double-click **Install Music Deck**.

The full guide: [English](docs/INSTALL.md) | [עברית](docs/INSTALL.he.md).

## Actions

| Action | What it does |
|---|---|
| Music Deck Tile | Becomes any of the actions below. Put it on many keys and apply a layout to fill them at once. |
| Album Artwork | One cover across all neighbouring keys that have this action, up to any rectangle. |
| Track Title, Artist, Album, Music App, Playback Status | One text each, sized to fit. Neighbouring keys with the same action share one wide text. |
| Timeline | Elapsed time, total time and progress bar, shared by neighbouring keys. |
| Elapsed Time, Remaining Time, Total Time | One time each. |
| Now Playing | Title, artist and time on one key. |
| Custom Text | Your own text. Left empty, it is a plain tile in your style. |
| Custom Image | Your own PNG, JPEG, BMP or GIF (first frame) from this computer. The file is read from where it is, so do not move it. |
| Play / Pause, Previous, Next, Stop, Shuffle, Repeat | Control the active app. Grey means the app does not support it. Shuffle and Repeat light up when on. |
| Seek Backward, Seek Forward | Jump 10 seconds, or as many as you set. |
| Volume Down, Volume Up, Mute | Change the Windows volume, not the volume inside the app. |

## Default dashboard (5 x 3)

Put **Music Deck Tile** on every key except the two page keys, then choose Designs, "Default dashboard (5 x 3)", Apply. Or drag the actions there yourself. The page keys are Control Deck's own actions, not part of Music Deck.

```text
+----------+----------+---------+---------+---------+
| Track    | Artist   | Artwork | Artwork | Artwork |
| Title    |          |         |         |         |
+----------+----------+---------+---------+---------+
| Timeline | Timeline | Artwork | Artwork | Artwork |
+----------+----------+---------+---------+---------+
| Page -   | Previous | Play /  | Next    | Page +  |
|          |          | Pause   |         |         |
+----------+----------+---------+---------+---------+
```

Any other arrangement works too. Artwork, text and timeline adapt to the keys you give them.

## Settings

Select a Music Deck key in Control Deck to see its settings.

- **This key:** picture mode (fill, show all, show all with a blurred background), hidden gap, text size, alignment, bold, scrolling for long text, total or remaining time, colors. Connected neighbours with the same action always share these.
- **All Music Deck keys:** key style, colors, font, smoothness of scrolling text and which music app to follow. "Only" an app shows nothing while that app is closed.

**Colors from the cover** picks a dark background and a matching accent for every track, and keeps text readable. A color set on a single key still wins.

The **Glass** key style gives every key the same shine over your background color. Together with **Colors from the cover**, the blurred cover also shines through the keys.

"Hidden behind gaps" drops the part of the picture that would fall between two keys, so lines continue straight across the frame.

Designs can be saved, exported and shared: see [Designs](docs/CONFIGURATION.md).

## Hardware test

1. Title and artist are readable, including Hebrew and long names.
2. The progress bar runs across both Timeline keys and stops when paused.
3. Skipping several tracks quickly leaves the right cover, title and time.
4. Seeking or pausing inside the music app updates the keys.
5. Leaving the page and coming back restores every key.
6. Changing a color or the picture mode shows on the keys at once, and is still there after restarting Control Deck.
7. Page navigation and other plugins still work.

The log is `musicdeck.log` in `%APPDATA%\HotSpot\StreamDock\plugins\com.roi.musicdeck.sdPlugin`.

## Development

Building needs Windows, Node.js 24 or newer and the .NET SDK.

```powershell
npm ci
npm run typecheck
npm test
npm run build
```

`npm run package` makes the release zip in `dist`. `scripts/build.ps1` does all of the above.

To install your own build, quit fifine Control Deck and run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-dev.ps1
```

See [the architecture](docs/ARCHITECTURE.md) and [how to contribute](CONTRIBUTING.md).

## License

[MIT](LICENSE). The build includes [ws](https://github.com/websockets/ws), also MIT.
