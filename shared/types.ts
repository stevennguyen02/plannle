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
}

declare global {
  interface Window {
    plannle: PlannleAPI;
  }
}
