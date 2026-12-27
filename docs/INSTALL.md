# Install Music Deck

Needs Windows 10 (version 1903) or 11 and fifine Control Deck. Tested only with the FIFINE D6 and Control Deck 3.10.194.0805.

## Install or update

1. [Download](https://github.com/Roiatia/Music-Deck/releases/latest) `music-deck-<version>.zip` and extract all of it to a folder. Opening it is not enough.
2. Quit fifine Control Deck: right-click its tray icon, next to the clock, and choose to exit. Closing the window is not enough.
3. Double-click **Install Music Deck**.
4. Wait for "Installed", then start fifine Control Deck.

Windows may show a warning because the file is not digitally signed. Continue only if you downloaded it from the project's page.

An update keeps your keys, settings and saved designs, because Control Deck stores them.

## First page

1. Find the **Music Deck** category in Control Deck.
2. Drag **Music Deck Tile** to every key you want to use.
3. Select one of them. In its settings, under **Designs**, choose a layout and press **Apply**.
4. Play something.

## Remove

Quit Control Deck as above and double-click **Uninstall Music Deck**. Only the Music Deck folder is deleted. Keys that used it stay empty in your profiles until you remove them.

## If something is wrong

| Problem | Try |
|---|---|
| The script says to quit Control Deck | It is still running in the tray. |
| Keys stay empty while music plays | The app must show up in the Windows media controls. Check **Music app** in the settings: "Only" an app hides all others. |
| A button is grey | The app does not offer that command, or nothing is open. |
| Text moves too slowly or uses too much power | Change **Scrolling text** in the settings. |

For a bug report, open PowerShell in the extracted folder and run the line below. It saves the log to Downloads.

```powershell
powershell -ExecutionPolicy Bypass -File collect-logs.ps1
```

Music Deck itself sends nothing anywhere.
