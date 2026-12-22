# Jess Living Brain

An Obsidian plugin prototype that visualises the active vault as an animated, brain-inspired knowledge map.

## Features
- Reads Markdown notes and resolved internal Obsidian wikilinks from the active vault.
- Renders a shaded, rotating brain-shaped surface with a custom WebGL mesh and procedural cortical folds; overlays real vault notes and wikilink pathways in depth-projected space.
- Uses real internal links as connecting pathways.
- Animates slow rotation and supports touch/drag rotation, scroll zoom, search, note inspection and opening notes.
- Pauses animation when the document is hidden.
- Does not edit, move, delete, or upload vault notes.

## Current engineering status
Version 0.4.0 adds a genuine hardware-rendered WebGL surface mesh with procedural folds, lighting and continuous rotation. Note nodes and wikilink pathways remain a transparent canvas overlay. It is not a medical/anatomical brain model, does not use Three.js, and has not yet been tested inside the user's iPhone Obsidian installation. Devices without WebGL fall back to the 2D note overlay; visual quality and performance must be checked in a duplicate vault. Performance and touch behaviour must be validated against a duplicate vault before production use.

## Manual test installation
1. Back up the vault or make a duplicate test vault.
2. In the test vault, create `.obsidian/plugins/jess-living-brain/`.
3. Copy `manifest.json`, `main.js` and `styles.css` from this repository into that folder.
4. Reload Obsidian, enable **Jess Living Brain** in Community Plugins, and open it from the ribbon icon or command palette.
5. Test note search and opening, rotation, scrolling/zoom, and refresh. Report device and any console errors before using it in the main vault.

## Privacy and safety
The plugin reads local vault metadata and note paths through Obsidian APIs. It does not send note contents to a remote service. Keep the repository private if desired. Do not install into the only copy of a production vault until testing is complete.
