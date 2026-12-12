# Plannle Design Language

This living document captures the user's preferences for **Plannle** — its philosophy, workflow, UI look & feel, spatial controls, and visual conventions. Every user-requested change to the application must be logged below with **what changed** and **why**.

---

## 1. Core Philosophy & Workflow
- **Pseudo-Project First:** A Plannle project is a root directory on disk containing structured references (JSON, Markdown, images, and studio artifacts) rather than real game code. It is designed to be examined by a real coding agent and applied to a real game project.
- **Hierarchical Level Tree:** Levels are real folders inside `levels/` and can nest arbitrarily (folders inside folders). Each level folder self-contains its floor plan (`level.json`), POIs (`pois/<id>/`), and 3D sticky notes (`stickies/<id>/`).
- **2D → 3D Flow:** Start by sketching a level's floor plan in 2D (walls, spacing/dimensions, floor POI pins), then step into 3D view to walk around, inspect scale, read POI references, and stick surface notes onto walls.

---

## 2. UI Look & Feel
- **Theme:** Dark creative studio aesthetic (`zinc-950` / `zinc-900` surfaces, subtle `zinc-800` hairline borders, high-contrast white/zinc typography, `sky-400`/`sky-500` primary accent, `emerald-400` accents for floor POIs).
- **Typography:** Explicitly enforce **SF Pro** (`SF Pro Text` for body/UI, `SF Pro Display` for headings, `SF Mono` for coordinates/code) via Tailwind `@theme` tokens and canvas font strings rather than relying on implicit system defaults.
- **Minimal Copy & Zero Redundant Controls:** Avoid tiny explanatory helper text, taglines, or micro-copy explaining every nook and cranny of the UI, and avoid duplicating controls that already exist elsewhere (e.g., rely on the single top-right `2D | 3D` switcher rather than repeating a "Walk in 3D" button in the toolbar). Keep labels crisp, direct, and self-evident so the app feels calm and uncluttered.
- **Full-Viewport Panes:** Prefer edge-to-edge full-screen panes (such as the split Create / Recent Projects launcher) over cramped centered floating cards.
- **Window Chrome:** Clean macOS `hiddenInset` titlebar integrated into the top studio switcher bar.
- **Layout:** Left collapsible/contextual sidebar (Level Tree in 2D), expansive central canvas/viewport, right inspector panel in 2D, and minimal non-intrusive HUD overlays in 3D.

---

## 3. Spatial & Interaction Conventions

### 2D Floor Plan Editor
- Architectural canvas with live wall length readouts in the level's active spatial unit and zero bottom status/hint overlays so the canvas stays completely clean.
- **Tools & Hotkeys:** **Select** (`S`) is the default active tool on entry. Selection tools include **Select** (`S`), **Square**, and **Lasso** with full multi-selection editing and bulk delete — pressing `Tab` jumps to **Select** first, then cycles `Select → Square → Lasso → Select`. Drawing & pin tools are **Line** (`L`), **Pencil** (`P`), and **Pin POI** (`Shift+P`).
- **Undo / Redo:** Toolbar Undo/Redo buttons plus standard `Cmd+Z` / `Shift+Cmd+Z` shortcuts for floor plan edits (walls, pencil strokes, endpoint drags, bulk edits, deletions, and unit changes).
- **Smart Wall Snapping:** Simple **Snap** On/Off toggle (no snap-size parameter). When on, the draw dot snaps smoothly onto any point inside an existing wall centerline at any angle so you can glide freely along the wall, and locks magnetically onto wall endpoints.
- **Scrubbable Numeric Fields:** Never use browser up/down spinner arrows on numeric fields. Place the unit metric **inside** the input box (e.g., `3.4 m`), and allow left/right horizontal mouse dragging (`ew-resize`) to adjust values or clicking to type directly.
- **Spatial Metric Switcher:** Convert an entire level's measurements across common game-engine units — **Meters (`m`)**, **Feet (`ft`)**, **Inches (`in`)**, **Unity Units (`u`)**, and **Roblox Studs (`studs`)**.
- **Viewport Framing & Navigation:** Dedicated **`Fit Floor`** button in the toolbar to frame the entire floor plan cleanly into the viewport (no grid-size dropdown). Scroll-wheel zooming anchors directly to the mouse cursor position rather than the world origin.
- **Wall Defaults & Per-Wall Overrides:** Toolbar exposes both **`Wall H`** (level default height) and **`Wall W`** (level default thickness) as scrubbable fields with the active spatial unit inside the box. Individual walls inherit both defaults automatically unless overridden via **`Custom Height`** or **`Custom Thickness`** in the Wall Inspector.
- **Wall Height Depth Map:** In the 2D floor plan, walls at the level's default height remain crisp white (`#e4e4e7`), while walls with a custom height are color-coded as a depth map — closer to the ground renders in **darker blue**, higher walls render in **darker red**, with a smooth spectrum in between. Selected custom-height walls receive a crisp white halo.
- **Spawn Point:** Right-clicking with the **Select** tool places the level's single 3D player spawn point (rendered as an amber `SPAWN` reticle on the 2D plan and persisted on `LevelMeta.spawnPoint`), overriding any previous spawn point. Entering 3D Walkthrough spawns the player at this coordinate.
- Floor POIs pinned directly onto the plan with accent colors, Markdown notes (`note.md`), and reference images. POI pins drag smoothly in real time on the 2D canvas, expose scrubbable **`X`** and **`Y`** coordinate fields in the POI Inspector, and keep the Markdown box compact with its own scrollbar that responds to mouse-wheel scrolling on hover without needing focus.
- **Sticky Notes in 2D:** 3D surface sticky notes appear as baby-blue diamonds on the 2D floor plan and can be clicked directly on the canvas or from the Level Overview list to open the **Sticky Note Inspector** (edit title, view/attach images, read/edit hover-scrollable Markdown, or delete).

### 3D Walkthrough View
- **Minimal HUD:** Zero bottom control-hint bar, no redundant "Back to 2D" button (relies on the top-right `2D | 3D` header toggle), a minimal `Click to explore` pill shown **once** on initial entry into 3D view and never again, seamless pointer-lock resume when closing a POI/Sticky modal, and compact target badges only when aiming at a POI or Sticky Note.
- **Crosshair:** Minimal white dot centered directly within the 3D viewport (`absolute inset-0`).
- **Minecraft-Style Movement:**
  - `WASD` or Arrow keys to walk.
  - Fast double-tap `W` to sprint/run.
  - `Space` to jump.
  - Fast double-tap `Space` to toggle **Fly Mode** (`Space` ascends, `Shift` descends).
- **POIs in 3D:** Rendered as floating/standing slabs that slowly spin and swivel ("like an object minding its own business") with reference images rendered directly onto the slab faces. Interacting (`E` or Click) opens the Markdown note and full image gallery.
- **Sticky Notes in 3D:** Surface pins for non-floor surfaces (walls, etc.) with Markdown notes and images. They do **not** render slab images on the surface; instead, they are **bright baby-blue with pulsing sparkles** so they are unmistakable from a distance, and interacting opens the reader/viewer for their Markdown and images.

### Light Studio (3D Lighting Sandbox)
- **All-in-3D Neutral Backdrop Room:** Opening Light Studio or creating a new **Light Artifact** (persisted as `<project>/lighting/<id>.json`) drops the user immediately into a 3D matte neutral-gray cyclorama room with toggleable look-dev reference props (matte sphere, chrome sphere, dark satin sphere, neutral plinth) and configurable backdrop tone, ambient fill, and exposure.
- **Minecraft-Style Bottom Hotbar (`1`–`7`):** Houses all light types — **Point**, **Spot**, **Mesh Area** (`RectAreaLight` + emissive panel), **Mesh Tube** (linear glowing bar), **Mesh Orb** (emissive sphere + point light), **Directional Sun**, and **Hemisphere Fill**. Pressing the active slot again or `0`/`Q` holsters the placement ghost.
- **3D Spatial Placement & Rotation:** Aim in 3D to float a live preview light ghost, **scroll wheel** to push/pull its distance (`Shift+Scroll` for fine adjustment), press **`R`** to toggle **Rotate Mode** (mouse rotates yaw/pitch, `Shift+Mouse` rolls), and **Left-Click** to confirm placement. Uses the same Minecraft-style movement (`WASD`/Arrows, double-tap `W` sprint, `Space` jump, double-tap `Space` fly).
- **Live Light Inspector & Config Copy/Paste:** Aim at any placed light and press **`E`** (or Right-Click) to open the docked **Light Inspector** with real-time 3D preview, range sliders paired with scrubbable `ScrubNumberInput` fields, toggles, color/Kelvin presets, and full 3D position/rotation scrubbers. Includes **Copy Config**, **Apply Copied** inside the inspector, and an optional **"Placing: Copied"** toggle in the top-right to apply the copied config automatically to newly placed lights.

---

## 4. Planned Studios
- **Light DAW (`audio/`):** Load sampler instrument files onto a digital MIDI keyboard, noodle around, capture **Lines** (FL Studio-style tracks/patterns), and layer them together (mixing later).
- **UI Design Studio (`ui/`):** Wireframe and specify game UI/HUD layouts (to be designed in detail later).

---

## 5. Change Log

### 2026-12-11 — Initial Design Language & Phase 1 Baseline
- **What changed:** Established `AGENTS.md` and `docs/design_language.md` alongside the initial Phase 1 Electron + React + Three.js vertical slice (disk-backed pseudo-project, nested Level Tree, 2D Floor Plan & POI editor, 3D Walkthrough with Minecraft controls, spinning POI slabs, and baby-blue sparkling sticky notes).
- **Why:** Provide a persistent, evolving record of the user's preferences for Plannle's flow, UI look, and feel so every future change aligns with their vision and documents the rationale behind decisions.

### 2026-12-11 — Full-Screen Minimal Project Launcher
- **What changed:** Removed the tagline pill, descriptive paragraph under "Plannle", and helper micro-copy under the project name input in `ProjectLauncher.tsx`; expanded the Create/Open and Recent Projects panes to fill the entire viewport edge-to-edge in a split layout.
- **Why:** User strongly dislikes tiny explanatory text cluttering every part of the UI ("makes it look ugly and overwhelming") and prefers clean, full-screen panes over small floating boxes.

### 2026-12-11 — Explicitly Enforce SF Pro Typography
- **What changed:** Defined explicit `--font-sans` (`SF Pro Text` / `SF Pro Display`), `--font-display` (`SF Pro Display`), and `--font-mono` (`SF Mono`) tokens in `src/index.css` `@theme`, applied them at the base layer, and updated canvas font strings in `FloorPlan2D.tsx` and `Walkthrough3D.tsx` to explicitly specify SF Pro / SF Mono.
- **Why:** User likes the SF Pro look and wants it explicitly enforced across the application rather than incidentally inherited from Tailwind's default system stack.

### 2026-12-11 — Remove 2D Viewport Bottom Status & Hint Text
- **What changed:** Removed the bottom status pill (cursor coordinates, wall/POI/sticky counts) and tool hint text overlay from the 2D floor plan viewport in `FloorPlan2D.tsx`.
- **Why:** Consistent with the user's preference for minimal, uncluttered UI without tiny status/explanatory text cluttering the canvas.

### 2026-12-11 — 2D Toolbar Overhaul: Fit Floor, Wall Snapping, Scrubbable Fields, Line/Pencil Tools, and Spatial Metrics
- **What changed:**
  - Replaced the expand-arrows icon with a **`Fit Floor`** button that frames all walls and POIs into the viewport, and removed the Grid size dropdown.
  - Changed **Snap** into a binary On/Off toggle (no size label). When enabled, the draw cursor snaps smoothly onto the centerline inside any wall at any angle (gliding freely along it) and snaps magnetically to wall endpoints.
  - Built a reusable `ScrubNumberInput` component with the unit metric rendered inside the box, horizontal left/right mouse-drag scrubbing, and click-to-type editing (replacing up/down spinner arrows on Wall Height, Wall Thickness, and Custom Height).
  - Split wall drawing into **Line** (straight chained walls) and **Pencil** (freeform curved walls).
  - Added a **Spatial Metric Switcher** (`m`, `ft`, `in`, `Unity Units (u)`, `Roblox Studs`) persisted on `LevelMeta.unit` that converts dimensions across the entire level (2D labels, toolbar, inspector, and 3D note coordinates).
- **Why:** User wanted more intuitive, tactile CAD/creative-tool UX — direct mouse-scrubbing instead of tiny spinner arrows, clear `Fit Floor` framing, wall-gliding snap behavior, freeform curved wall sketching, and engine-familiar spatial unit conversion.

### 2026-12-11 — Square Select, Lasso Select, Multi-Selection, and Undo/Redo
- **What changed:** Expanded selection tools in `FloorPlan2D.tsx` with **Square** (rectangular marquee) and **Lasso** (freeform polygon) selection, full multi-selection support (bulk wall thickness/height editing and bulk delete), and per-level **Undo / Redo** toolbar buttons bound to `Cmd+Z` and `Shift+Cmd+Z`.
- **Why:** User wanted richer, faster selection workflows (especially for grouped or curved pencil walls) and standard undo/redo muscle memory when sketching floor plans.

### 2026-12-12 — Toolbar Wall Width (`Wall W`) & Cursor-Centered Zoom
- **What changed:** Added a scrubbable **`Wall W`** (default wall thickness) field next to `Wall H` in the 2D toolbar (`FloorPlan2D.tsx`) with unit conversion and undo/redo history; updated wheel zooming to anchor to the mouse cursor's world coordinate instead of the canvas origin.
- **Why:** User wanted direct toolbar control over wall thickness alongside height, and natural cursor-centered zooming when inspecting or sketching floor plans.

### 2026-12-12 — Per-Wall Custom Thickness Override (Matching Custom Height)
- **What changed:** Made `WallSegment.thickness` optional in `shared/types.ts` so walls inherit the level's `Wall W` (`defaultWallThickness`) by default across 2D rendering, snapping, and 3D extrusion; updated the Wall Inspector and Multi-Selection Inspector to expose **`Custom Thickness`** with `Default (...)` fallback and clear-to-reset behavior, matching `Custom Height`.
- **Why:** User wanted thickness to follow the exact same default + optional per-wall custom override model as wall height so adjusting `Wall W` updates standard walls globally while allowing individual overrides.

### 2026-12-12 — Wall Height Depth Map Coloring (Default Height Stays White)
- **What changed:** Added a height depth-map color ramp (`getWallHeightColors`) in `FloorPlan2D.tsx` where custom-height walls closer to the ground render in darker blue, higher walls render in darker red, and intermediate heights interpolate smoothly in between; walls at the level's default height remain crisp white.
- **Why:** User wanted an immediate visual depth map to read elevation differences in 2D at a glance while keeping standard default-height walls clean white.

### 2026-12-12 — Smooth POI Pin Dragging, Scrubbable POI X/Y, and Hover-Scrollable Markdown
- **What changed:** Added live real-time position tracking (`livePoiPos`) while dragging POI pins in 2D so pins follow the cursor smoothly without locking until release; replaced static POI `X`/`Z` readouts with scrubbable `X`/`Y` `ScrubNumberInput` fields in the POI Inspector; kept the POI Markdown textarea compact with its own scrollbar (`rows={8}`, `overflow-y-auto`) and added direct hover-wheel scrolling (`onWheel`) so hovering over the MD box scrolls it immediately without clicking or focusing it.
- **Why:** User hit a frame-lock feel when dragging pins in 2D, wanted left/right mouse scrubbing for POI coordinates consistent with other numeric fields, and wanted the Markdown box to keep its own scrollbar while scrolling immediately on mouse hover without requiring focus.

### 2026-12-12 — Remove Redundant "Walk in 3D" Toolbar Button
- **What changed:** Removed the `Walk in 3D` button from the 2D floor plan toolbar in `FloorPlan2D.tsx` (and its `onEnter3D` prop in `App.tsx`).
- **Why:** The top-right header already provides a `2D | 3D` toggle, making a second 3D button in the toolbar redundant.

### 2026-12-12 — Single Spawn Point Placement via Select Right-Click
- **What changed:** Added `spawnPoint?: { x: number; z: number } | null` to `LevelMeta` (`shared/types.ts`); right-clicking in 2D with the **Select** tool places/overrides the level's single amber `SPAWN` reticle (with undo/redo support), and `Walkthrough3D.tsx` spawns the player at that coordinate.
- **Why:** User wanted a quick, one-click way to set exactly where they spawn when entering 3D view without adding another toolbar button.

### 2026-12-12 — Align 3D Walkthrough & Note Modal with Minimal Design Language
- **What changed:** Removed the redundant `Back to 2D Floor Plan` button, bottom controls-hint bar, wall-hover hint text, verbose unlocked controls card, and fallback slab micro-copy from `Walkthrough3D.tsx` (plus trimmed helper text in `NoteModal.tsx`); centered the white-dot crosshair precisely inside the 3D viewport (`absolute inset-0`) and condensed unlocked/target overlays into minimal pills (`Click to explore`, `[E] <Name>`).
- **Why:** Align the 3D view with the user's established design language: zero redundant controls, no tiny explanatory text cluttering the viewport, and calm, minimal HUD chrome.

### 2026-12-12 — Seamless 3D Resume After Modal Interaction (One-Time "Click to explore")
- **What changed:** Scoped the `Click to explore` pill in `Walkthrough3D.tsx` to appear only once on initial entry into 3D view (`!hasLockedOnce`) and never again after first pointer lock, and automatically re-requested pointer lock (`closeModalAndResume`) when closing or deleting a POI/Sticky Note modal.
- **Why:** Re-prompting "Click to explore" after every single POI or Sticky Note interaction interrupted the 3D walkthrough flow; showing it only on initial entry keeps onboarding clear without repeating itself.

### 2026-12-12 — Inspect & Edit Sticky Notes in 2D View
- **What changed:** Wired sticky note handlers into `FloorPlan2D.tsx` (`App.tsx`); clicking any baby-blue sticky note diamond on the 2D canvas or in the Level Overview list now highlights it and opens a full **Sticky Note Inspector** (title, 3D coordinates in the active spatial unit, reference image gallery, hover-scrollable Markdown editor, and delete).
- **Why:** User wanted to inspect and edit sticky notes directly in 2D view as well as in 3D walkthrough.

### 2026-12-12 — 2D Tool Hotkeys (`S`, `L`, `P`, `Shift+P`, and `Tab` Selection Cycle)
- **What changed:** Updated keyboard shortcuts and toolbar tooltips in `FloorPlan2D.tsx`: `S` for Select, `L` for Line, `P` for Pencil, `Shift+P` for Pin POI, and `Tab` to initially switch to Select and cycle through `Select → Square → Lasso → Select`.
- **Why:** User wanted intuitive, mnemonic single-hand hotkeys with `Tab` dedicated to cycling through the selection tools.

### 2026-12-12 — Default 2D Tool Changed to Select
- **What changed:** Changed the initial `tool` state in `FloorPlan2D.tsx` from `'line'` to `'select'`.
- **Why:** User prefers landing in **Select** mode by default rather than immediately drawing walls with the Line tool.

### 2026-12-12 — Sync `Wall W` with Legacy & Default-Thickness Walls
- **What changed:** Added legacy thickness normalization on level load (`electron/projectStore.ts`) and in `FloorPlan2D.tsx` so walls whose saved `thickness` matches `defaultWallThickness` cleanly inherit `Wall W` (stripping redundant per-wall `thickness`), normalized `Custom Thickness` edits that match `Wall W` back to default inheritance, and added a one-click `Reset` button plus accurate default/shared/mixed display in single and multi-wall inspectors.
- **Why:** Older levels saved before `WallSegment.thickness` became optional still stored a hardcoded `thickness: 0.25` on every wall, preventing `Wall W` from resizing walls that didn't have a custom thickness override.

### 2026-12-12 — 3D Light Studio with Hotbar, Spatial Placement, Rotation, Live Inspector & Config Copy/Paste
- **What changed:** Implemented the full **Light Studio** (`shared/types.ts`, `electron/projectStore.ts`, `electron/main.ts`, `electron/preload.ts`, `src/utils/lightPresets.ts`, `src/components/LightStudio3D.tsx`, `src/components/LightInspectorPanel.tsx`, and `src/App.tsx`). Light artifacts save as clean JSON under `lighting/<id>.json`. Inside an artifact, the user stands in a matte neutral-gray 3D room (with look-dev spheres/plinth and room settings), selects from 7 light types in a Minecraft-style bottom hotbar (`1`–`7`: Point, Spot, Mesh Area, Mesh Tube, Mesh Orb, Directional Sun, Hemisphere Fill), scrolls to move the live preview ghost closer/further, presses `R` to freely rotate with the mouse, left-clicks to place, and presses `E` or right-clicks any placed light to open a docked real-time inspector with sliders, scrubbable number inputs, toggles, color presets, and Copy/Apply Config support.
- **Why:** User wanted Light Studio to live almost entirely in 3D inside a neutral lighting-evaluation room with tactile Minecraft-style hotbar placement, scroll-distance + `R` mouse rotation, and a full live-preview inspector with config copy/paste across lights.
