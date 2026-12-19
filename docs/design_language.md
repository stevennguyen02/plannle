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
- **Viewport Framing & Navigation:** Dedicated **`Fit Floor`** button in the toolbar to frame the entire floor plan cleanly into the viewport (no grid-size dropdown). Supports macOS trackpad navigation natively via a non-passive wheel listener: **two-finger scroll** pans the 2D canvas smoothly, while **`Cmd + scroll`** (and trackpad pinch-to-zoom) zooms anchored directly to the mouse cursor position.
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
- **All-in-3D Neutral Backdrop Room & Level Loader:** Opening Light Studio or creating a new **Light Artifact** (persisted as `<project>/lighting/<id>.json`) drops the user immediately into 3D. Users can switch the backdrop between the default **Neutral Studio Room** (`16m × 16m × 7m`) and **any Level from the Level Tree** (persisted via `levelRelPath`), which renders the level's exact wall geometry, floor, and optional **Neutral Ceiling** using the same neutral matte studio material (`room.backdropColor`, high roughness) with zero POI/sticky clutter so lighting can be evaluated accurately at the level's true scale. Includes toggleable look-dev reference props, backdrop tone, ambient fill, and exposure.
- **Minecraft-Style Bottom Hotbar (`1`–`7`):** Houses all light types — **Point**, **Spot**, **Mesh Area** (`RectAreaLight` + emissive panel), **Mesh Tube** (linear glowing bar), **Mesh Orb** (emissive sphere + point light), **Directional Sun**, and **Hemisphere Fill**. Pressing the active slot again or `0`/`Q` holsters the placement ghost.
- **3D Spatial Placement & Rotation:** Aim in 3D to float a live preview light ghost, **scroll wheel** to push/pull its distance (`Shift+Scroll` for fine adjustment), press **`R`** to toggle **Rotate Mode** (mouse rotates yaw/pitch, `Shift+Mouse` rolls), and **Left-Click** to confirm placement. Uses the same Minecraft-style movement (`WASD`/Arrows, double-tap `W` sprint, `Space` jump, double-tap `Space` fly).
- **Live Light Inspector & Config Copy/Paste:** Aim at any placed light and press **`E`** (or Right-Click) to open the docked **Light Inspector** with real-time 3D preview, range sliders paired with scrubbable `ScrubNumberInput` fields, toggles, color/Kelvin presets, and full 3D position/rotation scrubbers. Includes **Copy Config**, **Apply Copied** inside the inspector, and an optional **"Placing: Copied"** toggle in the top-right to apply the copied config automatically to newly placed lights.

### DAW (Sound Artifacts, Tracks, Lines & Sampler)
- **Renamed to `DAW`:** Clean studio tab name (`DAW` rather than `Light DAW`).
- **Sound Artifacts (`audio/<id>.json`):** Managed like Light Artifacts with an artifact switcher and `+ New` button; starts with `Track 1` on the left, a **`+`** button below to add more tracks, and a **`+`** button to the right of each track to add and open a **Line**.
- **Line View, Horizontal Piano, 4×4 Drum Machine & Persistent Local Sample Library:** Adding or opening a Line lets you switch between **Piano** (bottom horizontal piano keyboard, octave shiftable, mouse/QWERTY/MIDI) and **Drums** (classic 4×4 MPC pad grid, MIDI `36–51`, choke groups for hi-hats, and 16 named drum rows with diamond hits in **Drum Grid** view). Drums support all three sampling modes: (1) per-pad one-shot assignment from the local Sample Library, (2) whole-kit `.sfz` loading (mapped pads active, unmapped pads cleanly dimmed/empty and ready for custom one-shots), and (3) a built-in 16-piece synthesized drum kit by default. The toolbar's **Sample List** dropdown lets you switch between built-in defaults and any sample in `<userData>/sample-library/` (`.sfz` and `.wav`, `.mp3`, `.ogg`, `.flac`, `.m4a`, `.webm`, `.aiff`).
- **Record (`S`), Unified Draggable Playhead, Focused Layer & Loop Mode:** A single always-visible **Playhead Line** (scrubbable/movable anywhere on the Time Ruler at any time) controls both **Play** and **Record** start position, and clicking any `Layer N` row focuses it. A **`Loop`** toggle right next to **Play / Stop** applies to both playback (loops the selected block or entire line continuously) and loop recording — for loop recording, place and resize an **Empty Block** (`+ Region` or double-click a lane, drag right edge to set length) to define the loop region, then press **`S`** to overdub across continuous loop passes while hearing previous passes and other layers in sync.
- **Piano View Underlay & Global Key Guide:** The persisted **Key Guide** selector (`C`–`B` + Major, Minor, Dorian, Mixolydian, Maj/Min Pentatonic, Harmonic Minor) is always accessible in the Line View toolbar and highlights in-key notes in **indigo** across **both** the bottom horizontal piano keyboard (lighter indigo on white keys, darker indigo on black keys, plus root/scale dots) and **Piano View** (where you can inspect and drag-move recorded notes in time and pitch across `C0`–`C8` with live pitch audition).
- **Hierarchical Mixing & Mix Tree (Sound → Track → Line → Layer → Note):** Every DAW container level shares the same **Mix** menu (accessible via Mix buttons and right-clicking any Sound, Track, Line, Layer/Segment, or Note in Piano View) with **Volume Balancing (`0%–150%`)** and **Stereo Panning (`-100L..C..100R`)** via Web Audio `StereoPannerNode`. Mix settings cascade multiplicatively (volume) and additively (pan) down the hierarchy. A single **`Mix Tree`** button on the outermost DAW view opens a clean hierarchical tree displaying the final Master Output end result at the top and every Track, Line, Layer, and mixed Note underneath (clicking any node opens its Mix controls directly), with no mouse-over mix hover tooltips.

---

## 4. Planned Studios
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

### 2026-12-12 — Load Any Level into Light Studio in Neutral Matte Lighting Mode
- **What changed:** Added `levelRelPath?: string | null` to `LightArtifact` and `showCeiling?: boolean` to `LightRoomSettings` (`shared/types.ts`, `electron/projectStore.ts`), added a top-left **Neutral Room / Level** switcher in `LightStudio3D.tsx`, and rendered loaded level walls, floor, and an optional neutral ceiling using the exact same neutral matte lighting material (`room.backdropColor`, roughness `0.86`, shadows enabled) without POI/sticky clutter, spawning the player inside the level and relaxing spatial bounds.
- **Why:** Lighting behaves differently depending on room size, wall heights, and spatial layout; loading a real level in neutral matte materials lets the user design and calibrate lights at the level's exact scale while linking the saved Light Artifact directly to `levelRelPath` for downstream agents.

### 2026-12-12 — DAW Studio: Sound Artifacts, Tracks/Lines, Horizontal Sampler Piano (SFZ + Audio), `S` Recording & Piano View
- **What changed:** Renamed the studio tab from `Light DAW` to `DAW` (`App.tsx`) and implemented `DawStudio.tsx`, `DawLineView.tsx`, `src/utils/audioEngine.ts`, Sound Artifact persistence (`audio/<id>.json`), and universal **`.sfz`** + audio sample import (`audio/samples/`) in `shared/types.ts`, `electron/projectStore.ts`, `electron/main.ts`, and `electron/preload.ts`. Starts with `Track 1` (`+` below for tracks, `+` to the right for lines). Opening a Line provides a bottom horizontal piano, `S` to start/stop recording segments that extend sequentially by default and drag across horizontal/vertical layers, and a read-only `Piano View` toggle mapping notes to exact octaves.
- **Why:** User wanted a simple, fast DAW for noodling with universal `.sfz`/audio sampler instruments, recording takes with `S`, layering/rearranging recorded segments like tracks, and inspecting exact octaves with a read-only Piano View toggle.

### 2026-12-12 — Expand DAW Piano View to Full Octave Range (`C0`–`C8`)
- **What changed:** Expanded `Piano View` in `DawLineView.tsx` from `C2`–`C6` to the full `C0`–`C8` range (MIDI 12–108) and auto-scrolled vertically to center on recorded notes (or `C4` when empty) upon toggling `Piano View` on.
- **Why:** User noted Piano View wasn't showing all octaves, hiding notes played outside `C2`–`C6`.

### 2026-12-12 — DAW Record Queues Until First Note Played
- **What changed:** Split DAW recording state in `DawLineView.tsx` into `'idle' | 'armed' | 'recording'`: pressing `S` (or Record) now arms/queues recording (`Armed [S]`), and the recording clock starts automatically on the exact instant the first note is played (zero leading silence). Pressing `S` again stops and saves the segment (or disarms if nothing was played).
- **Why:** Prevents dead silence at the start of recorded takes between pressing `S` and playing the first note.

### 2026-12-12 — Realistic Piano Key Styling in DAW Piano View
- **What changed:** Styled the left vertical keyboard in `DawLineView.tsx`'s `Piano View` so black keys occupy ~62% width from the left with rounded ends over a continuous white key bed and clean white-key divider seams (instead of full-width dark bars).
- **Why:** Makes Piano View immediately read like a real vertical piano roll.

### 2026-12-12 — Higher Contrast Dark/Light Pitch Grid in DAW Piano View
- **What changed:** Increased contrast between white-key rows (`bg-zinc-800/45`) and black-key rows (`bg-zinc-950`), octave `C` dividers (`border-zinc-600/80`), and vertical time lines (`border-zinc-700/45`) in `DawLineView.tsx`.
- **Why:** User wanted the alternating dark/light pitch rows in Piano View to be more immediately noticeable when reading notes across octaves.

### 2026-12-12 — Draggable Notes & Musical Key Guide Highlighting in DAW Piano View
- **What changed:** Added `keyGuide?: DawKeyGuide | null` to `DawLine` (`shared/types.ts`), made notes in `DawLineView.tsx`'s `Piano View` draggable horizontally (time) and vertically (pitch, with live semitone audition) while keeping segment timing synced, and added a **Key Guide** (`Off` or `C`–`B` + scale) selector in the toolbar that highlights in-key rows in indigo (lighter indigo `bg-indigo-500/26` for white keys in the key, darker indigo `bg-indigo-900/55` for black keys in the key, plus subtle key markers on the vertical piano).
- **Why:** User wanted to reposition notes directly inside Piano View and use a color-coded musical key guide to see which white and black pitch rows belong to the chosen key at a glance.

### 2026-12-12 — Always-Available Key Guide Highlighting Both Piano View & Bottom Keyboard
- **What changed:** Made the **Key** selector in `DawLineView.tsx` always visible in the Line View toolbar (outside of Piano View as well) and applied the same indigo key highlighting (lighter indigo on white keys, darker indigo on black keys, plus scale/root dots) directly onto the bottom horizontal piano keyboard.
- **Why:** User wants to set the musical key once in Line View and see the key guide both while playing the horizontal keyboard and when inspecting/editing notes in Piano View.

### 2026-12-12 — Persistent App-Wide Local Sample Library & Sample List Dropdown in DAW
- **What changed:** Replaced the one-off `Load Sample` button in `DawLineView.tsx` with a **Sample List** dropdown backed by a persistent local library stored in Electron's `<userData>/sample-library/` and served via `plannle-asset://library/` (`shared/types.ts`, `electron/projectStore.ts`, `electron/main.ts`, `electron/preload.ts`). Users can permanently upload `.sfz` or audio samples (multi-select supported), switch between them across any Line or Project, or delete them from the library.
- **Why:** User wanted uploaded samples to persist permanently in a local app library and be selectable from a clean Sample List rather than re-importing from Finder each time.

### 2026-12-12 — Unified Hierarchical DAW Mix Menu (Sound, Track, Line, Layer & Note)
- **What changed:** Added shared `DawMixSettings` (`volume`, `pan`) to `SoundArtifact`, `DawTrack`, `DawLine` (`mix` + `layerMix`), and `DawNoteEvent` (`shared/types.ts`), added real Web Audio `StereoPannerNode` panning and cascading mix composition (`composeMix`) in `src/utils/audioEngine.ts`, created reusable `DawMixPanel` and right-click `DawContextMenu` (`src/components/DawMixPanel.tsx`), and wired **Mix** buttons plus right-click **`Mix`** context menus across all 5 DAW levels in `DawStudio.tsx` and `DawLineView.tsx` (starting with Volume Balancing and Panning).
- **Why:** User wanted consistent mixing tools at every container level of the DAW (Sound, Track, Line, Layer, and Note) via a Mix button and right-click → Mix, starting with volume balancing and stereo panning.

### 2026-12-12 — Hover Mix Status & Nested Mix Breakdown Tooltips in DAW
- **What changed:** Added mix inspection helpers (`getSoundMixInfo`, `getTrackMixInfo`, `getLineMixInfo`, `getLayerMixInfo`, `getNoteMixInfo`) in `src/utils/audioEngine.ts` and an instant floating `DawMixHoverTooltip` in `src/components/DawMixPanel.tsx`, wired across Sound, Track, Line, Layer/Segment, and Note elements in `DawStudio.tsx` and `DawLineView.tsx`. Fixed default track volume from `0.9` to `1.0` and checked `track.mix` explicitly so unmodified items display `Not mixed` and only genuinely modified direct/inherited/nested levels display `Mixed`.
- **Why:** User wanted hovering over any DAW container or note to clearly say `Not mixed` when untouched and `Mixed` (with exact levels & nested counts) only when mix settings have actually been modified.

### 2026-12-12 — Replace Mouse-Over Mix Tooltips with Outermost `Mix Tree` Panel
- **What changed:** Removed all cursor-following mouse-over mix tooltips from `DawStudio.tsx`, `DawLineView.tsx`, and `DawMixPanel.tsx`, and added a **`Mix Tree`** button on the outermost DAW toolbar that opens `DawMixTreePanel` showing the final Master Output end result at the top and a full clickable hierarchy (`Track → Line → Layer → Mixed Notes`) with per-level and composed effective volume/pan values underneath.
- **Why:** A dedicated `Mix Tree` view on the outermost DAW view gives a much cleaner, calmer overview of how everything is mixed and the final output at a glance without floating hover tooltips cluttering the canvas.

### 2026-12-12 — Settings Cog for MIDI Keyboard Connection
- **What changed:** Added Electron Web MIDI permission handlers (`midi` / `midiSysex`) in `electron/main.ts`, built a shared hot-plug `midiManager` (`src/utils/midiManager.ts`), added a top-right **Settings cog** (`src/components/SettingsCogButton.tsx` wired into `App.tsx`) with device scanning, input selection (`All MIDI Keyboards` or specific keyboard), connection status indicator dot, and live last-note velocity readout, and connected `DawLineView.tsx` to `midiManager`.
- **Why:** User wanted a dedicated settings cog to connect, select, and verify a hardware MIDI keyboard for playing and recording in the DAW.

### 2026-12-12 — MIDI Piano Key Pressure (Velocity Curve & Poly/Channel Aftertouch)
- **What changed:** Added a piano-like expressive velocity curve (`velocityToGain`, `v^1.65` + velocity-sensitive filter brightness) and real-time voice pressure modulation (`LiveVoiceHandle.setPressure`) in `src/utils/audioEngine.ts`; added MIDI Polyphonic Key Pressure (`0xA0`) and Channel Pressure (`0xD0`) parsing and subscriptions in `src/utils/midiManager.ts`, wired into `DawLineView.tsx` (both live modulation and recording velocity capture) and monitored in `SettingsCogButton.tsx`.
- **Why:** User wanted MIDI piano key pressure (touch velocity and aftertouch) to respond expressively when playing and recording in the DAW.

### 2026-12-12 — MIDI Keyboard Octave Shift Input & Auto-Follow
- **What changed:** Added MIDI RPN Coarse Tuning (`CC 101/100/6/96/97`) octave-shift parsing in `src/utils/midiManager.ts` (`subscribeOctave`) and auto-follow octave shifting in `DawLineView.tsx` so when a hardware MIDI keyboard shifts octaves (either via RPN CC or by sending transposed note numbers outside the visible 4-octave window), the on-screen horizontal piano automatically shifts octaves to stay in sync.
- **Why:** User wanted physical octave up/down controls on their MIDI keyboard to reflect immediately on the DAW keyboard.

### 2026-12-12 — 2D Trackpad Support (Two-Finger Pan & `Cmd + Scroll` Zoom)
- **What changed:** Replaced the passive JSX `onWheel` handler in `FloorPlan2D.tsx` with a non-passive `wheel` listener on the 2D canvas: two-finger scrolling pans (`pan.x -= deltaX`, `pan.y -= deltaY`), while `Cmd + scroll` (and trackpad pinch-to-zoom via `ctrlKey`) smoothly zooms anchored to the cursor position.
- **Why:** User wanted natural macOS touchpad navigation in the 2D floor plan view (two fingers to pan, `Cmd + scroll` to zoom).

### 2026-12-12 — Touch & Trackpad Support Across 2D, 3D Walkthrough & Light Studio
- **What changed:** Added macOS `Ctrl + Click` right-click parity and touch gestures (`touchstart`/`touchmove`/`touchend`) across `Walkthrough3D.tsx` (1-finger look, tap interact, 2-finger move), `LightStudio3D.tsx` (continuous trackpad scroll for smooth placement distance, 1-finger look/rotate, tap place/inspect, 2-finger depth), and `FloorPlan2D.tsx` (2-finger touch pan & pinch zoom). Moved `requestPointerLock()` in `Walkthrough3D.tsx` and `LightStudio3D.tsx` from `mousedown` to `click` (with safe Promise rejection handling) so macOS trackpad tap-to-click enters 3D reliably.
- **Why:** User wanted touchpad and touch interactions to feel smooth and native across 2D, 3D Walkthrough, and Light Studio, and hit trackpad tap-to-click failing to trigger pointer lock on `mousedown`.

### 2026-12-12 — Full SFZ Multi-Velocity, Offset, Filter & Master Limiter Support
- **What changed:** Upgraded the `.sfz` parser in `electron/projectStore.ts` to expand `#define $var` macros, filter out `trigger=release` noise regions, and extract `lovel`/`hivel`, `tune`, `offset` (sample start trim), `cutoff`/`cutoff_oncc131` (lowpass filter), `pan`, `ampeg_release`, and `loop_mode=one_shot` onto `DawSampleZone` (`shared/types.ts`). Upgraded `src/utils/audioEngine.ts` with velocity-layer zone selection, sample start offsets, per-zone lowpass filtering, natural piano release, and a master `DynamicsCompressorNode` safety limiter.
- **Why:** Validated against the user's `kamoepiano301.sfz` — missing `#define` macro expansion, velocity layer matching, sample start `offset` trimming, lowpass `cutoff` filtering, and master clipping protection caused certain notes and chords to sound crinkly/crackly.

### 2026-12-12 — 4×4 Drum Machine View, Drum Grid & Triple Sampling Support in DAW
- **What changed:** Added `mode?: 'piano' | 'drums'` and `drumPads?: DawDrumPad[]` to `DawLine` (`shared/types.ts`, hydrated in `electron/projectStore.ts`), created `src/utils/drumPresets.ts` (standard 4×4 MPC MIDI `36–51` layout with hi-hat choke groups), added a 16-piece Web Audio drum synthesizer + one-shot choke playback in `src/utils/audioEngine.ts`, built `src/components/DawDrumPads.tsx`, and wired **Piano | Drums** mode, whole-kit `.sfz` mapping (unmapped pads stay empty), per-pad Sample Library assignment/Mix, and a 16-row **Drum Grid** view into `DawLineView.tsx` and `DawStudio.tsx`.
- **Why:** User wanted a 4×4 drum machine view in the DAW supporting per-pad one-shot samples, whole-kit `.sfz` kits (with unmapped pads left empty), and a built-in synthesized default drum kit, plus a clean drum grid view matching the piano view workflow.

### 2026-12-12 — Per-Segment Mode/Instrument Snapshots, Separate Drum Kit Slot & SFZ Cents Filter Fix
- **What changed:** Snapshotted `mode`, `instrument`, and `drumPads` directly onto each recorded `DawSegment` (`shared/types.ts`, `DawLineView.tsx`, `DawStudio.tsx`, `electron/projectStore.ts`) so Drum layers stay Drums even after switching to Piano and recording a Piano layer in the same Line; separated `line.drumKit` from `line.instrument` so Piano and Drums instruments never cross-bleed; and fixed SFZ `cutoff_oncc131` calculation in `src/utils/audioEngine.ts` to scale in **SFZ cents** (`cutoff * 2^(cents/1200)`) instead of raw Hz so pianos sound bright and consistent rather than muffled/flat.
- **Why:** Switching between Drums and Piano previously turned earlier Drum segments into Piano on playback, bled the Piano `.sfz` into Drums, and over-filtered Piano mode due to treating SFZ cents as Hz.

### 2026-12-12 — Unified Draggable Playhead Line & Focused Layer Target in DAW Line View
- **What changed:** Replaced the separate amber record cursor with one always-visible, click-and-drag scrubbable **Playhead Line** across Segment Layers, Drum Grid, and Piano View in `DawLineView.tsx`, and added click-to-focus **Layer selection** (`selectedLane`). Both Play (`Space`) and Record (`S` -> first note played) start from the playhead position; recording lands directly on the focused layer while playing existing layers in sync, and advances the playhead to the end of the recorded segment upon stopping.
- **Why:** User preferred one unified movable playhead line combined with clicking a layer to focus it, making the exact playback and overdub recording position completely direct and intuitive.

### 2026-12-12 — Loop Playback & Region-Defined Loop Overdub Recording in DAW
- **What changed:** Added a **`Loop`** toggle right next to `Play / Stop` in `DawLineView.tsx`, plus **`+ Region`** (and lane double-click) to place an empty dashed region block and a right-edge resize handle on every block to expand/shrink its exact length. With `Loop` on, playback loops continuously (selected block or full line), and loop recording requires a defined region block, wrapping seamlessly over `[startSec, endSec]` while overdubbing multiple passes and playing back prior passes + other layers in real time. Unified Play and Record onto one shared live transport clock (`transportClockRef` + `getLivePlayheadSec`) so pressing `S` while a loop is already playing punches in seamlessly at the exact live playhead position without stopping or jumping the playhead back.
- **Why:** User wanted a unified `Loop` toggle beside `Play / Stop` for both looping playback and MPC/Ableton-style loop recording inside a user-sized empty region block, with zero playhead reset or timing offset when punching in notes mid-loop.

### 2026-12-14 — Recursive Case-Insensitive SFZ Sample Lookup & Upload Error Feedback
- **What changed:** Upgraded SFZ sample path resolution in `electron/projectStore.ts` (`resolveSfzSamplePath`) to fall back to `samples/`/`Samples/`/`audio/` subfolders and a 3-level case-insensitive filename search when `default_path` is omitted, and surfaced clean human-readable error banners in `DawLineView.tsx` if a referenced WAV file is genuinely missing.
- **Why:** Uploading an `.sfz` whose referenced WAV was in a subfolder or missing previously failed silently in the UI without explaining why it didn't appear in the Sample List.
