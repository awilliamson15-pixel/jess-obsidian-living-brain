# Jess Living Brain

An Obsidian plugin that gives one vault a map you can read, a Home page and one look. Works on iPhone, iPad and desktop.

- **Brain map**: one tile per area, one dot per note. Tap a tile for its list of notes, tap a note to read it, and Back returns to the list. Pinch in to tap single dots and see what they link to. The search box lights up matches.
- **Home**: opens the vault's `Home.md` (with a button to the map) when Obsidian starts (switch it off in the plugin's settings).
- **The look**: six colours, used the same way for the map, the folders, the front page and Obsidian's own graph. On first run it sets the graph's filters and colours, hides the property box and the doubled title on top of notes. "Reset the look" in the settings puts it back.

It never edits, moves or uploads notes. It writes only its own settings and the graph's settings.

## Install or update
With BRAT, add `awilliamson15-pixel/jess-obsidian-living-brain`. BRAT updates it when Obsidian starts, or run "BRAT: Check for updates to all beta plugins and UPDATE".

## Release
Raise `version` in `manifest.json` and merge to `main`: the workflow makes the release BRAT reads.
