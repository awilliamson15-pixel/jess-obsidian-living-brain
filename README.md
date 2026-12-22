# Jess Living Brain

An Obsidian-native, mobile-compatible knowledge visualisation for Jess's vault.

## Prototype capabilities
- Reads Markdown files and resolved internal wikilinks from the active Obsidian vault.
- Places notes in a brain-inspired map, with folder-derived colour and link-degree node sizing.
- Animated cortical-style two-hemisphere rendering, glow, neural connections and touch rotation.
- Search, tap-to-inspect, open-note, pan and zoom controls.
- Reads through Obsidian APIs only. It does not edit, move, delete, or upload vault notes.

## Current status
This is an experimental visual prototype, not a production release and not yet validated on iOS. The renderer uses a lightweight animated canvas rather than a full Three.js/WebGL anatomical mesh. The next engineering milestone is real-device testing, performance profiling on a multi-thousand-note vault, and a proper 3D renderer if the iPhone performance budget supports it.

## Development
- TypeScript source: src/main.ts
- Plugin entrypoint: main.js
- Styling: styles.css
- Build: npm install && npm run check && npm run build

Do not install into the only copy of a production vault. Test first in a duplicate vault and keep a backup.
