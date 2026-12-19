# Plannle

A desktop game planning and noodling studio that produces clean, human- and agent-readable **pseudo-projects** on disk — not game source code or production assets. Sketch levels in 2D, walk through them in 3D, calibrate lighting, and doodle audio ideas in one workspace so a coding agent can inspect your project folder and apply it to a real game.

## Studios & Features

- **2D Floor Plan & Level Tree**
  - Nested folder hierarchy under `levels/` with per-level `level.json`, `pois/<id>/`, and `stickies/<id>/`
  - Line (`L`) and freeform Pencil (`P`) wall tools, Select (`S`), Square, and Lasso multi-selection (`Tab` cycles selection tools), and Undo/Redo (`Cmd+Z` / `Shift+Cmd+Z`)
  - Smart wall-centerline & endpoint snapping, scrubbable numeric fields, and live unit conversion (`m`, `ft`, `in`, `u`, `studs`)
  - Default `Wall H` / `Wall W` with per-wall overrides and height depth-map coloring
  - Right-click spawn point placement, draggable floor POIs with Markdown notes and reference images, and 2D sticky note inspection
  - Native trackpad pan and cursor-anchored zoom
- **3D Walkthrough**
  - Minecraft-style controls (`WASD` / Arrows, double-tap `W` to sprint, `Space` to jump, double-tap `Space` to toggle fly mode)
  - Spinning POI reference slabs and sparkling baby-blue wall sticky notes (`E` or click to read/edit)
- **Light Studio**
  - All-in-3D neutral matte studio room (`lighting/<id>.json`) with option to load any level from the Level Tree at true scale
  - Hotbar (`1`–`7`) for Point, Spot, Mesh Area, Mesh Tube, Mesh Orb, Directional Sun, and Hemisphere Fill lights
  - Scroll distance placement, `R` rotate mode, docked live inspector, and Copy/Apply config presets
- **DAW**
  - Sound artifacts (`audio/<id>.json`) organized into Tracks, Lines, and Layers
  - Horizontal piano keyboard with `C0`–`C8` Piano View, draggable notes, and indigo Key Guide across both views
  - 4×4 MPC-style Drum Machine (MIDI `36`–`51`, choke groups, 16-piece built-in synth kit) and 16-row Drum Grid
  - Persistent local Sample Library (`<userData>/sample-library/`) supporting `.sfz` instruments and standard audio files (`.wav`, `.mp3`, `.ogg`, `.flac`, `.m4a`, `.webm`, `.aiff`)
  - Unified draggable Playhead, focused-layer recording (`S`), and region-defined Loop overdub recording
  - Hierarchical volume/pan mixing (`Sound → Track → Line → Layer → Note`) with a top-level **Mix Tree**
  - Web MIDI keyboard support with velocity curve, poly/channel aftertouch, and octave auto-follow
- **Planned:** UI Design Studio (`ui/`)

## Pseudo-Project Structure

Plannle stores each project as a directory on disk:

```text
<project-root>/
  levels/       # Nested level folders (level.json, pois/<id>/, stickies/<id>/)
  lighting/     # Light Studio artifacts (<id>.json)
  audio/        # DAW sound artifacts (<id>.json)
```

## Getting Started

```bash
npm install
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run Vite dev server and Electron app together |
| `npm run dev:vite` | Run only the renderer dev server |
| `npm run dev:electron` | Build Electron main/preload and launch Electron |
| `npm run typecheck` | Type-check renderer and Electron TypeScript configs |
| `npm run build` | Build both renderer and Electron bundles |

## Tech Stack

Electron, Vite, React, TypeScript, Tailwind CSS, Three.js, Web Audio API, and Web MIDI API.

## Documentation

See [docs/design_language.md](docs/design_language.md) for Plannle's design philosophy, UI conventions, and change log, and [AGENTS.md](AGENTS.md) for repository agent instructions.

## License

[MIT](LICENSE)
