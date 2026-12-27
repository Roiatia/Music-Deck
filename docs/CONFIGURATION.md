# Designs

A design is a look, a layout, or both. Select any Music Deck key and open **Designs** in its settings.

| Button | What it does |
|---|---|
| Apply | Uses the design. A look changes all Music Deck keys. A layout fills the visible **Music Deck Tile** keys. |
| Save | Keeps the visible page (Music Deck keys only) and the current look under a name. The same name replaces the old one. |
| Export to Downloads | Writes the design to a JSON file. Existing files are never replaced. |
| Import a design | Checks a JSON file and adds it to the list. Nothing changes until you choose Apply. |

## Layouts and tiles

Control Deck does not let a plugin place keys. So put **Music Deck Tile** on the keys a layout should fill, once. After that, any layout can be applied to them.

- The top left tile is the top left of the layout, wherever it is on the page.
- Tiles outside the layout become plain tiles. Keys of any other action are left alone.
- For the default dashboard, put tiles on all keys except the two page keys in the bottom corners.

Only this page is changed. These files are not Control Deck profiles and cannot be imported as one.

## File format

The format is described by [config.schema.json](config.schema.json). Version 1:

```json
{
  "format": "music-deck",
  "version": 1,
  "name": "Small",
  "theme": { "style": "glass", "accent": "#ff8800" },
  "layout": [
    { "x": 0, "y": 0, "widget": "artwork", "settings": { "fit": "blur" } },
    { "x": 1, "y": 0, "widget": "playpause" }
  ]
}
```

`x` counts from the left and `y` from the top. Colors and options that are missing or not valid fall back to the defaults. An unknown widget, a repeated position or another version makes the import fail.

Exported files leave out the paths of custom images and the chosen music app, because they belong to your computer. A file cannot contain code.
