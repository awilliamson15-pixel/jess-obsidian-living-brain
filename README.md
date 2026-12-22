# Jess Living Brain

An Obsidian-native interactive knowledge map for Jess's vault. The plugin reads the current vault through Obsidian's public APIs; it does not copy, upload, or modify notes.

## Current MVP
- Indexes Markdown notes and resolved internal wikilinks from the active vault.
- Groups notes spatially by folder and sizes nodes by link degree.
- Search, pan, zoom, tap-to-inspect and open-note actions.
- Mobile-friendly canvas rendering; no external runtime dependencies.

## Install for development
1. Copy manifest.json, main.js and styles.css into .obsidian/plugins/jess-living-brain/ in a test vault.
2. Reload Obsidian, enable Jess Living Brain, then use the ribbon brain icon or command palette command Open Jess Living Brain.

## Important
This is an initial functional scaffold, not the final polished 3D brain. The first release establishes correct vault indexing and safe note navigation. Further iterations can add richer 3D rendering, cluster controls, graph filters, note previews and performance optimisations after testing against the real vault. The plugin never writes to your notes.
