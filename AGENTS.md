# Plannle — Agent Instructions

These instructions apply to every agent working in the `plannle` repository.

## 1. Always Update the Design Language (`docs/design_language.md`)
**Mandatory Rule:** Whenever the user requests a change to the application (features, UI, controls, flows, visual polish, or architecture), you MUST update [`docs/design_language.md`](docs/design_language.md):
1. Append an entry to the **Change Log** section documenting **what was changed** and **why** (capturing the user's intent, preference, or pain point).
2. Update the relevant preference sections (Flow, UI Look & Feel, Controls, Visual Conventions, Studios) whenever the change refines or introduces a standing preference.

Treat `docs/design_language.md` as the living source of truth for how the user wants Plannle to look, feel, and flow.

## 2. Core Product Philosophy
- Plannle is a **game planning and noodling studio** that outputs a **pseudo-project** on disk — not game source code or production assets.
- Everything saved by Plannle (floor plans, POIs, sticky notes, light artifacts, audio lines, UI specs) must remain **clean, human-readable, and agent-readable** on disk so a downstream coding agent can inspect the pseudo-project and apply it to a real game project.

## 3. Codebase Conventions
- **Stack:** Electron + Vite + React + TypeScript + Tailwind CSS + Three.js.
- **Shared Types:** Keep IPC and data-model contracts in `shared/types.ts` so Electron main/preload (`electron/`) and the renderer (`src/`) stay strictly typed.
- **Verification:** Run `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -p tsconfig.electron.json --noEmit` after edits to verify both renderer and Electron main/preload compile cleanly.
