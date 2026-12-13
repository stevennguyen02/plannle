export interface ProjectMeta {
  name: string;
  version: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  rootPath: string;
  meta: ProjectMeta;
}

export interface RecentProject {
  rootPath: string;
  name: string;
  lastOpened: string;
}

export interface LevelTreeNode {
  /** Path relative to <project>/levels using POSIX forward slashes, e.g. "act-1/dungeon" */
  relPath: string;
  name: string;
  hasLevelData: boolean;
  children: LevelTreeNode[];
}

export interface WallSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness?: number;
  height?: number;
  label?: string;
}

export type SpatialUnit = 'm' | 'ft' | 'in' | 'unity' | 'studs';

export interface LevelMeta {
  id: string;
  name: string;
  unit?: SpatialUnit;
  gridSize: number;
  wallHeight: number;
  defaultWallThickness: number;
  walls: WallSegment[];
  spawnPoint?: { x: number; z: number } | null;
  lightArtifactId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PoiData {
  id: string;
  title: string;
  x: number;
  z: number;
  color: string;
  images: string[];
  /** Resolved plannle-asset:// URLs for each filename in images */
  imageUrls: string[];
  noteMd: string;
  createdAt: string;
  updatedAt: string;
}

export interface StickyNoteData {
  id: string;
  title: string;
  /** World-space position on the target surface */
  position: [number, number, number];
  /** Outward surface normal where the sticky note is attached */
  normal: [number, number, number];
  wallId?: string | null;
  images: string[];
  /** Resolved plannle-asset:// URLs for each filename in images */
  imageUrls: string[];
  noteMd: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoadedLevel {
  relPath: string;
  meta: LevelMeta;
  pois: PoiData[];
  stickies: StickyNoteData[];
}

export type LightKind =
  | 'point'
  | 'spot'
  | 'area'
  | 'tube'
  | 'orb'
  | 'directional'
  | 'hemisphere';

export interface LightConfig {
  enabled: boolean;
  color: string;
  /** Secondary ground bounce color (used by hemisphere light) */
  groundColor: string;
  intensity: number;
  /** Falloff distance in meters (0 = infinite; point, spot, orb) */
  distance: number;
  /** Physically-based decay exponent (point, spot, orb) */
  decay: number;
  /** Spot cone half-angle in degrees */
  angle: number;
  /** Spot edge softness 0..1 */
  penumbra: number;
  /** Mesh/Area width in meters (area, tube) */
  width: number;
  /** Mesh/Area height or tube diameter in meters (area, tube) */
  height: number;
  /** Orb radius in meters (orb) */
  radius: number;
  /** Visible emissive glow multiplier for mesh lights */
  emissiveIntensity: number;
  castShadow: boolean;
  shadowBias: number;
  shadowRadius: number;
  showFixture: boolean;
}

export interface PlacedLight extends LightConfig {
  id: string;
  name: string;
  kind: LightKind;
  /** World-space position in meters */
  position: [number, number, number];
  /** Euler XYZ rotation in radians */
  rotation: [number, number, number];
}

export interface LightRoomSettings {
  backdropColor: string;
  ambientIntensity: number;
  ambientColor: string;
  exposure: number;
  showReferenceProps: boolean;
  /** When a level is loaded as the backdrop, optionally enclose it with a neutral ceiling */
  showCeiling?: boolean;
}

export interface LightArtifact {
  id: string;
  name: string;
  /** Optional level relPath (from levels/) loaded as a neutral-material 3D backdrop */
  levelRelPath?: string | null;
  room: LightRoomSettings;
  lights: PlacedLight[];
  createdAt: string;
  updatedAt: string;
}

export interface DawSampleZone {
  /** Filename inside <project>/audio/samples/<instrumentId>/ or library */
  filename: string;
  /** Resolved plannle-asset:// URL */
  url: string;
  /** MIDI note number (e.g., 60 = C4) */
  rootNote: number;
  loNote: number;
  hiNote: number;
  /** Velocity range 0..127 (default 0..127) */
  loVel?: number;
  hiVel?: number;
  /** Fine tuning in cents */
  tune?: number;
  /** Sample start offset in sample frames (skips leading recording clicks) */
  offset?: number;
  /** Base lowpass filter cutoff in Hz */
  cutoff?: number;
  /** Additional lowpass cutoff modulation in Hz at max velocity */
  cutoffVel?: number;
  /** Per-zone stereo pan (-1..1) */
  pan?: number;
  /** Release envelope time in seconds */
  releaseSec?: number;
  /** Whether sample rings out as one-shot (e.g. upper piano strings) */
  oneShot?: boolean;
}

export interface DawSampleInstrument {
  id: string;
  name: string;
  /** 'single' for one audio file pitch-shifted chromatically, 'sfz' for universal SFZ multi-sample */
  format: 'single' | 'sfz';
  /** Where the sample files live ('library' = app-wide local library, 'project' = legacy project-local) */
  source?: 'library' | 'project';
  zones: DawSampleZone[];
}

export interface DawMixSettings {
  /** Linear gain multiplier (0..1.5, default 1.0 = 100%) */
  volume: number;
  /** Stereo pan (-1 = full left, 0 = center, +1 = full right) */
  pan: number;
}

export interface DawNoteEvent {
  id: string;
  /** MIDI note number (e.g., 60 = C4) */
  midi: number;
  /** Start time in seconds relative to the segment start */
  startSec: number;
  /** Duration in seconds */
  durationSec: number;
  /** Velocity 0..1 */
  velocity: number;
  /** Note-level mix override */
  mix?: DawMixSettings;
}

export interface DawSegment {
  id: string;
  name: string;
  /** Start offset in seconds within the line timeline */
  startSec: number;
  /** Total duration of the segment in seconds */
  durationSec: number;
  /** Vertical layer lane index (0 = top lane; segments on different lanes layer simultaneously) */
  lane: number;
  color: string;
  /** Mode active when this segment was recorded ('piano' | 'drums') */
  mode?: DawLineMode;
  /** Instrument/kit snapshot active when this segment was recorded */
  instrument?: DawSampleInstrument | null;
  /** Per-pad snapshot when recorded in drums mode */
  drumPads?: DawDrumPad[];
  notes: DawNoteEvent[];
}

export interface DawKeyGuide {
  /** Pitch class 0..11 (0 = C, 1 = C#, ..., 11 = B) */
  root: number;
  scale:
    | 'major'
    | 'minor'
    | 'dorian'
    | 'mixolydian'
    | 'pentatonic_maj'
    | 'pentatonic_min'
    | 'harmonic_min';
}

export type DawLineMode = 'piano' | 'drums';

export interface DawDrumPad {
  /** MIDI note mapped to this pad (36..51 for standard 4x4 MPC/GM pads) */
  midi: number;
  name: string;
  /** Optional individual one-shot sample assigned from the Sample Library */
  sample: DawSampleInstrument | null;
  /** Optional choke group ID (e.g. 'hat' so Closed Hat cuts off Open Hat) */
  chokeGroup?: string | null;
  /** Optional per-pad mix override */
  mix?: DawMixSettings;
}

export interface DawLine {
  id: string;
  name: string;
  /** 'piano' (default) or 'drums' (4x4 drum machine) */
  mode?: DawLineMode;
  /** Optional start offset in seconds on the track arrangement */
  startSec: number;
  /** Loaded piano sampler instrument (null = built-in synth piano) */
  instrument: DawSampleInstrument | null;
  /** Loaded whole-kit SFZ for Drums mode (null = built-in synthesized drum kit) */
  drumKit?: DawSampleInstrument | null;
  /** Per-pad overrides for 4x4 Drum Machine mode */
  drumPads?: DawDrumPad[];
  /** Optional musical key/scale highlight guide in Piano View */
  keyGuide?: DawKeyGuide | null;
  /** Line-level mix settings */
  mix?: DawMixSettings;
  /** Per-layer mix settings keyed by lane index ("0", "1", ...) */
  layerMix?: Record<string, DawMixSettings>;
  segments: DawSegment[];
}

export interface DawTrack {
  id: string;
  name: string;
  muted: boolean;
  volume: number;
  /** Track-level mix settings */
  mix?: DawMixSettings;
  lines: DawLine[];
}

export interface SoundArtifact {
  id: string;
  name: string;
  bpm: number;
  /** Sound-level master mix settings */
  mix?: DawMixSettings;
  tracks: DawTrack[];
  createdAt: string;
  updatedAt: string;
}

export interface PlannleAPI {
  getRecentProjects(): Promise<RecentProject[]>;
  createProject(name: string): Promise<ProjectSummary | null>;
  openProject(dirPath?: string): Promise<ProjectSummary | null>;
  getCurrentProject(): Promise<ProjectSummary | null>;
  revealInFinder(relPath?: string): Promise<void>;

  getLevelTree(): Promise<LevelTreeNode[]>;
  createLevel(parentRelPath: string, name: string): Promise<LevelTreeNode>;
  renameLevel(relPath: string, newName: string): Promise<LevelTreeNode>;
  deleteLevel(relPath: string): Promise<void>;

  loadLevel(relPath: string): Promise<LoadedLevel>;
  saveLevelMeta(relPath: string, meta: LevelMeta): Promise<LevelMeta>;

  savePoi(
    relPath: string,
    poi: Omit<PoiData, 'imageUrls'>,
  ): Promise<PoiData>;
  deletePoi(relPath: string, poiId: string): Promise<void>;
  attachImagesToPoi(relPath: string, poiId: string): Promise<PoiData | null>;
  removeImageFromPoi(
    relPath: string,
    poiId: string,
    filename: string,
  ): Promise<PoiData>;

  saveSticky(
    relPath: string,
    sticky: Omit<StickyNoteData, 'imageUrls'>,
  ): Promise<StickyNoteData>;
  deleteSticky(relPath: string, stickyId: string): Promise<void>;
  attachImagesToSticky(
    relPath: string,
    stickyId: string,
  ): Promise<StickyNoteData | null>;
  removeImageFromSticky(
    relPath: string,
    stickyId: string,
    filename: string,
  ): Promise<StickyNoteData>;

  listLightArtifacts(): Promise<LightArtifact[]>;
  createLightArtifact(name: string): Promise<LightArtifact>;
  saveLightArtifact(artifact: LightArtifact): Promise<LightArtifact>;
  deleteLightArtifact(artifactId: string): Promise<void>;

  listSoundArtifacts(): Promise<SoundArtifact[]>;
  createSoundArtifact(name: string): Promise<SoundArtifact>;
  saveSoundArtifact(artifact: SoundArtifact): Promise<SoundArtifact>;
  deleteSoundArtifact(artifactId: string): Promise<void>;

  listSampleLibrary(): Promise<DawSampleInstrument[]>;
  uploadSamplesToLibrary(): Promise<DawSampleInstrument[]>;
  deleteSampleFromLibrary(instrumentId: string): Promise<void>;
}

declare global {
  interface Window {
    plannle: PlannleAPI;
  }
}
