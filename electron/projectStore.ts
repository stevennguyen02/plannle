import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DawSampleInstrument,
  DawSampleZone,
  LevelMeta,
  LevelTreeNode,
  LightArtifact,
  LoadedLevel,
  PoiData,
  ProjectMeta,
  ProjectSummary,
  RecentProject,
  SoundArtifact,
  StickyNoteData,
} from '../shared/types';

const LEVELS_DIR = 'levels';
const LIGHTING_DIR = 'lighting';
const AUDIO_DIR = 'audio';
const AUDIO_SAMPLES_DIR = 'samples';
const POIS_DIR = 'pois';
const STICKIES_DIR = 'stickies';

const NOTE_NAME_OFFSETS: Record<string, number> = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
};

function parseMidiNote(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const num = Number(trimmed);
  if (Number.isFinite(num)) return Math.max(0, Math.min(127, Math.round(num)));
  const match = /^([A-Ga-g])([#bB]?)(-?\d+)$/.exec(trimmed);
  if (!match) return fallback;
  const letter = (match[1] + match[2]).toUpperCase();
  const octave = Number(match[3]);
  const semi = NOTE_NAME_OFFSETS[letter];
  if (semi === undefined || !Number.isFinite(octave)) return fallback;
  return Math.max(0, Math.min(127, (octave + 1) * 12 + semi));
}

function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '-')
    .replace(/\.+$/g, '');
  return cleaned || `level-${Date.now()}`;
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function makeAssetUrl(relPathFromProjectRoot: string): string {
  const encoded = relPathFromProjectRoot
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `plannle-asset://project/${encoded}`;
}

function makeLibraryAssetUrl(relPathFromLibraryRoot: string): string {
  const encoded = relPathFromLibraryRoot
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `plannle-asset://library/${encoded}`;
}

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

export class ProjectStore {
  private currentRoot: string | null = null;
  private recentFile: string;
  private sampleLibraryDir: string;
  private sampleLibraryIndexFile: string;

  constructor(userDataDir: string) {
    this.recentFile = path.join(userDataDir, 'recent-projects.json');
    this.sampleLibraryDir = path.join(userDataDir, 'sample-library');
    this.sampleLibraryIndexFile = path.join(
      this.sampleLibraryDir,
      'index.json',
    );
  }

  resolveSampleLibraryPath(...segments: string[]): string {
    const target = path.resolve(this.sampleLibraryDir, ...segments);
    const rootResolved = path.resolve(this.sampleLibraryDir);
    if (
      target !== rootResolved &&
      !target.startsWith(rootResolved + path.sep)
    ) {
      throw new Error('Path escapes the Plannle sample library.');
    }
    return target;
  }

  getRootPath(): string | null {
    return this.currentRoot;
  }

  resolveProjectPath(...segments: string[]): string {
    if (!this.currentRoot) {
      throw new Error('No Plannle project is currently open.');
    }
    const target = path.resolve(this.currentRoot, ...segments);
    const rootResolved = path.resolve(this.currentRoot);
    if (
      target !== rootResolved &&
      !target.startsWith(rootResolved + path.sep)
    ) {
      throw new Error('Path escapes the active Plannle project root.');
    }
    return target;
  }

  private resolveLevelDir(relPath: string): string {
    const safeSegments = relPath
      .split('/')
      .filter((s) => s.length > 0 && s !== '.' && s !== '..');
    return this.resolveProjectPath(LEVELS_DIR, ...safeSegments);
  }

  async getRecentProjects(): Promise<RecentProject[]> {
    const list = (await readJson<RecentProject[]>(this.recentFile)) ?? [];
    return list.filter((item) => existsSync(item.rootPath)).slice(0, 12);
  }

  private async recordRecent(rootPath: string, name: string): Promise<void> {
    const existing = await this.getRecentProjects();
    const filtered = existing.filter((p) => p.rootPath !== rootPath);
    const updated: RecentProject[] = [
      { rootPath, name, lastOpened: new Date().toISOString() },
      ...filtered,
    ].slice(0, 12);
    await writeJson(this.recentFile, updated);
  }

  async createProject(
    parentDir: string,
    projectName: string,
  ): Promise<ProjectSummary> {
    const folderName = sanitizeFolderName(projectName);
    const rootPath = path.join(parentDir, folderName);
    await fs.mkdir(rootPath, { recursive: true });
    await Promise.all([
      fs.mkdir(path.join(rootPath, LEVELS_DIR), { recursive: true }),
      fs.mkdir(path.join(rootPath, 'lighting'), { recursive: true }),
      fs.mkdir(path.join(rootPath, 'audio'), { recursive: true }),
      fs.mkdir(path.join(rootPath, 'ui'), { recursive: true }),
    ]);

    const now = new Date().toISOString();
    const meta: ProjectMeta = {
      name: projectName.trim() || folderName,
      version: '0.1.0',
      description: 'Plannle pseudo-project containing spatial plans, POIs, sticky notes, and studio artifacts.',
      createdAt: now,
      updatedAt: now,
    };

    await writeJson(path.join(rootPath, 'project.json'), meta);
    await fs.writeFile(
      path.join(rootPath, 'README.md'),
      [
        `# ${meta.name}`,
        '',
        'This directory is a **Plannle pseudo-project**. It does not contain game source code; instead, it holds structured spatial plans, visual references, Markdown notes, and studio artifacts intended to be read by humans and AI coding agents.',
        '',
        '## Structure',
        '- `project.json` — Project metadata',
        '- `levels/` — Hierarchical tree of game levels (folders may nest arbitrarily)',
        '  - `<level>/level.json` — 2D floor plan walls, dimensions (meters), and level settings',
        '  - `<level>/pois/<id>/` — Floor-pinned Points of Interest (`poi.json`, `note.md`, reference images)',
        '  - `<level>/stickies/<id>/` — 3D surface sticky notes (`sticky.json`, `note.md`, reference images)',
        '- `lighting/` — Light Studio artifacts',
        '- `audio/` — Light DAW sampler lines',
        '- `ui/` — UI Design Studio artifacts',
        '',
      ].join('\n'),
      'utf-8',
    );

    this.currentRoot = rootPath;
    await this.recordRecent(rootPath, meta.name);

    // Create a starter room so the user can jump straight into 2D & 3D
    await this.createStarterLevel();

    return { rootPath, meta };
  }

  private async createStarterLevel(): Promise<void> {
    const now = new Date().toISOString();
    const relPath = 'starter-room';
    const levelDir = this.resolveLevelDir(relPath);
    await fs.mkdir(path.join(levelDir, POIS_DIR), { recursive: true });
    await fs.mkdir(path.join(levelDir, STICKIES_DIR), { recursive: true });

    const levelMeta: LevelMeta = {
      id: crypto.randomUUID(),
      name: 'Starter Room',
      gridSize: 0.5,
      wallHeight: 3.4,
      defaultWallThickness: 0.25,
      walls: [
        { id: 'w-north', x1: -5, z1: -4, x2: 5, z2: -4 },
        { id: 'w-east', x1: 5, z1: -4, x2: 5, z2: 4 },
        { id: 'w-south-l', x1: 5, z1: 4, x2: 1.5, z2: 4 },
        { id: 'w-south-r', x1: -1.5, z1: 4, x2: -5, z2: 4 },
        { id: 'w-west', x1: -5, z1: 4, x2: -5, z2: -4 },
      ],
      lightArtifactId: null,
      createdAt: now,
      updatedAt: now,
    };

    await writeJson(path.join(levelDir, 'level.json'), levelMeta);

    const poiId = 'poi-corner-plant';
    const poiDir = path.join(levelDir, POIS_DIR, poiId);
    await fs.mkdir(poiDir, { recursive: true });
    await writeJson(path.join(poiDir, 'poi.json'), {
      id: poiId,
      title: 'Corner Potted Plant',
      x: -3.5,
      z: -2.5,
      color: '#34d399',
      images: [],
      createdAt: now,
      updatedAt: now,
    });
    await fs.writeFile(
      path.join(poiDir, 'note.md'),
      [
        '# Corner Potted Plant',
        '',
        'Place a tall stylized monstera or fern plant in this corner to soften the room silhouette.',
        '',
        '- Attach a reference image here so the 3D slab previews it as you walk around.',
        '- Keep foliage silhouette readable from the doorway.',
        '',
      ].join('\n'),
      'utf-8',
    );
  }

  async openProject(rootPath: string): Promise<ProjectSummary> {
    const resolved = path.resolve(rootPath);
    let meta = await readJson<ProjectMeta>(path.join(resolved, 'project.json'));
    if (!meta) {
      const now = new Date().toISOString();
      meta = {
        name: path.basename(resolved),
        version: '0.1.0',
        description: 'Plannle pseudo-project',
        createdAt: now,
        updatedAt: now,
      };
      await writeJson(path.join(resolved, 'project.json'), meta);
    }
    await fs.mkdir(path.join(resolved, LEVELS_DIR), { recursive: true });
    this.currentRoot = resolved;
    await this.recordRecent(resolved, meta.name);
    return { rootPath: resolved, meta };
  }

  async getCurrentProject(): Promise<ProjectSummary | null> {
    if (!this.currentRoot) return null;
    const meta = await readJson<ProjectMeta>(
      path.join(this.currentRoot, 'project.json'),
    );
    if (!meta) return null;
    return { rootPath: this.currentRoot, meta };
  }

  async getLevelTree(): Promise<LevelTreeNode[]> {
    const levelsRoot = this.resolveProjectPath(LEVELS_DIR);
    await fs.mkdir(levelsRoot, { recursive: true });
    return this.scanLevelDir(levelsRoot, '');
  }

  private async scanLevelDir(
    absDir: string,
    relPrefix: string,
  ): Promise<LevelTreeNode[]> {
    const entries = await fs.readdir(absDir, { withFileTypes: true });
    const nodes: LevelTreeNode[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (
        entry.name.startsWith('.') ||
        entry.name === POIS_DIR ||
        entry.name === STICKIES_DIR
      ) {
        continue;
      }
      const childAbs = path.join(absDir, entry.name);
      const childRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const meta = await readJson<LevelMeta>(path.join(childAbs, 'level.json'));
      const children = await this.scanLevelDir(childAbs, childRel);

      nodes.push({
        relPath: toPosix(childRel),
        name: meta?.name ?? entry.name,
        hasLevelData: meta !== null,
        children,
      });
    }

    nodes.sort((a, b) => a.name.localeCompare(b.name));
    return nodes;
  }

  async createLevel(
    parentRelPath: string,
    name: string,
  ): Promise<LevelTreeNode> {
    const folderName = sanitizeFolderName(name);
    const relPath = parentRelPath
      ? `${parentRelPath}/${folderName}`
      : folderName;
    const levelDir = this.resolveLevelDir(relPath);

    await fs.mkdir(path.join(levelDir, POIS_DIR), { recursive: true });
    await fs.mkdir(path.join(levelDir, STICKIES_DIR), { recursive: true });

    const now = new Date().toISOString();
    const meta: LevelMeta = {
      id: crypto.randomUUID(),
      name: name.trim() || folderName,
      gridSize: 0.5,
      wallHeight: 3.4,
      defaultWallThickness: 0.25,
      walls: [],
      lightArtifactId: null,
      createdAt: now,
      updatedAt: now,
    };

    await writeJson(path.join(levelDir, 'level.json'), meta);

    return {
      relPath,
      name: meta.name,
      hasLevelData: true,
      children: [],
    };
  }

  async renameLevel(relPath: string, newName: string): Promise<LevelTreeNode> {
    const trimmed = newName.trim();
    if (!trimmed) throw new Error('Level name cannot be empty.');

    const oldDir = this.resolveLevelDir(relPath);
    const parentRel = relPath.includes('/')
      ? relPath.slice(0, relPath.lastIndexOf('/'))
      : '';
    const newFolder = sanitizeFolderName(trimmed);
    const newRel = parentRel ? `${parentRel}/${newFolder}` : newFolder;
    const newDir = this.resolveLevelDir(newRel);

    if (oldDir !== newDir) {
      await fs.rename(oldDir, newDir);
    }

    const metaPath = path.join(newDir, 'level.json');
    const meta = await readJson<LevelMeta>(metaPath);
    if (meta) {
      meta.name = trimmed;
      meta.updatedAt = new Date().toISOString();
      await writeJson(metaPath, meta);
    }

    const children = await this.scanLevelDir(newDir, newRel);
    return {
      relPath: newRel,
      name: trimmed,
      hasLevelData: meta !== null,
      children,
    };
  }

  async deleteLevel(relPath: string): Promise<void> {
    const levelDir = this.resolveLevelDir(relPath);
    await fs.rm(levelDir, { recursive: true, force: true });
  }

  async loadLevel(relPath: string): Promise<LoadedLevel> {
    const levelDir = this.resolveLevelDir(relPath);
    const metaPath = path.join(levelDir, 'level.json');
    let meta = await readJson<LevelMeta>(metaPath);
    if (!meta) {
      const now = new Date().toISOString();
      meta = {
        id: crypto.randomUUID(),
        name: path.basename(levelDir),
        gridSize: 0.5,
        wallHeight: 3.4,
        defaultWallThickness: 0.25,
        walls: [],
        lightArtifactId: null,
        createdAt: now,
        updatedAt: now,
      };
      await writeJson(metaPath, meta);
    } else {
      const defaultThick = meta.defaultWallThickness || 0.25;
      meta = {
        ...meta,
        defaultWallThickness: defaultThick,
        walls: (meta.walls ?? []).map((w) => {
          if (
            w.thickness == null ||
            Math.abs(w.thickness - defaultThick) <= 1e-4
          ) {
            const { thickness: _unused, ...rest } = w;
            return rest;
          }
          return w;
        }),
      };
    }

    const pois = await this.loadPois(relPath, levelDir);
    const stickies = await this.loadStickies(relPath, levelDir);

    return { relPath, meta, pois, stickies };
  }

  async saveLevelMeta(relPath: string, meta: LevelMeta): Promise<LevelMeta> {
    const levelDir = this.resolveLevelDir(relPath);
    const updated: LevelMeta = {
      ...meta,
      updatedAt: new Date().toISOString(),
    };
    await writeJson(path.join(levelDir, 'level.json'), updated);
    return updated;
  }

  private async loadPois(relPath: string, levelDir: string): Promise<PoiData[]> {
    const poisRoot = path.join(levelDir, POIS_DIR);
    if (!existsSync(poisRoot)) return [];
    const entries = await fs.readdir(poisRoot, { withFileTypes: true });
    const pois: PoiData[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const poiDir = path.join(poisRoot, entry.name);
      const raw = await readJson<Omit<PoiData, 'noteMd' | 'imageUrls'>>(
        path.join(poiDir, 'poi.json'),
      );
      if (!raw) continue;
      let noteMd = '';
      try {
        noteMd = await fs.readFile(path.join(poiDir, 'note.md'), 'utf-8');
      } catch {
        noteMd = '';
      }
      const images = Array.isArray(raw.images) ? raw.images : [];
      const imageUrls = images.map((img) =>
        makeAssetUrl(`${LEVELS_DIR}/${relPath}/${POIS_DIR}/${raw.id}/${img}`),
      );
      pois.push({
        ...raw,
        images,
        imageUrls,
        noteMd,
      });
    }

    pois.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return pois;
  }

  async savePoi(
    relPath: string,
    poi: Omit<PoiData, 'imageUrls'>,
  ): Promise<PoiData> {
    const levelDir = this.resolveLevelDir(relPath);
    const poiDir = path.join(levelDir, POIS_DIR, poi.id);
    await fs.mkdir(poiDir, { recursive: true });

    const now = new Date().toISOString();
    const { noteMd, ...meta } = poi;
    const savedMeta = {
      ...meta,
      updatedAt: now,
    };
    await writeJson(path.join(poiDir, 'poi.json'), savedMeta);
    await fs.writeFile(path.join(poiDir, 'note.md'), noteMd ?? '', 'utf-8');

    const imageUrls = savedMeta.images.map((img) =>
      makeAssetUrl(`${LEVELS_DIR}/${relPath}/${POIS_DIR}/${poi.id}/${img}`),
    );
    return {
      ...savedMeta,
      noteMd: noteMd ?? '',
      imageUrls,
    };
  }

  async deletePoi(relPath: string, poiId: string): Promise<void> {
    const levelDir = this.resolveLevelDir(relPath);
    const poiDir = path.join(levelDir, POIS_DIR, poiId);
    await fs.rm(poiDir, { recursive: true, force: true });
  }

  async copyImagesToPoi(
    relPath: string,
    poiId: string,
    sourcePaths: string[],
  ): Promise<PoiData> {
    const levelDir = this.resolveLevelDir(relPath);
    const poiDir = path.join(levelDir, POIS_DIR, poiId);
    await fs.mkdir(poiDir, { recursive: true });

    const raw = await readJson<Omit<PoiData, 'noteMd' | 'imageUrls'>>(
      path.join(poiDir, 'poi.json'),
    );
    if (!raw) throw new Error(`POI ${poiId} not found.`);

    let noteMd = '';
    try {
      noteMd = await fs.readFile(path.join(poiDir, 'note.md'), 'utf-8');
    } catch {
      noteMd = '';
    }

    const images = [...(raw.images ?? [])];
    for (const src of sourcePaths) {
      const ext = path.extname(src) || '.png';
      const base = sanitizeFolderName(path.basename(src, ext));
      let destName = `${base}${ext}`;
      let counter = 1;
      while (existsSync(path.join(poiDir, destName))) {
        destName = `${base}-${counter++}${ext}`;
      }
      await fs.copyFile(src, path.join(poiDir, destName));
      images.push(destName);
    }

    return this.savePoi(relPath, {
      ...raw,
      images,
      noteMd,
    });
  }

  async removeImageFromPoi(
    relPath: string,
    poiId: string,
    filename: string,
  ): Promise<PoiData> {
    const levelDir = this.resolveLevelDir(relPath);
    const poiDir = path.join(levelDir, POIS_DIR, poiId);
    const raw = await readJson<Omit<PoiData, 'noteMd' | 'imageUrls'>>(
      path.join(poiDir, 'poi.json'),
    );
    if (!raw) throw new Error(`POI ${poiId} not found.`);

    let noteMd = '';
    try {
      noteMd = await fs.readFile(path.join(poiDir, 'note.md'), 'utf-8');
    } catch {
      noteMd = '';
    }

    const safeName = path.basename(filename);
    await fs.rm(path.join(poiDir, safeName), { force: true });
    const images = (raw.images ?? []).filter((f) => f !== safeName);

    return this.savePoi(relPath, {
      ...raw,
      images,
      noteMd,
    });
  }

  private async loadStickies(
    relPath: string,
    levelDir: string,
  ): Promise<StickyNoteData[]> {
    const stickiesRoot = path.join(levelDir, STICKIES_DIR);
    if (!existsSync(stickiesRoot)) return [];
    const entries = await fs.readdir(stickiesRoot, { withFileTypes: true });
    const stickies: StickyNoteData[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const stickyDir = path.join(stickiesRoot, entry.name);
      const raw = await readJson<Omit<StickyNoteData, 'noteMd' | 'imageUrls'>>(
        path.join(stickyDir, 'sticky.json'),
      );
      if (!raw) continue;
      let noteMd = '';
      try {
        noteMd = await fs.readFile(path.join(stickyDir, 'note.md'), 'utf-8');
      } catch {
        noteMd = '';
      }
      const images = Array.isArray(raw.images) ? raw.images : [];
      const imageUrls = images.map((img) =>
        makeAssetUrl(
          `${LEVELS_DIR}/${relPath}/${STICKIES_DIR}/${raw.id}/${img}`,
        ),
      );
      stickies.push({
        ...raw,
        images,
        imageUrls,
        noteMd,
      });
    }

    stickies.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return stickies;
  }

  async saveSticky(
    relPath: string,
    sticky: Omit<StickyNoteData, 'imageUrls'>,
  ): Promise<StickyNoteData> {
    const levelDir = this.resolveLevelDir(relPath);
    const stickyDir = path.join(levelDir, STICKIES_DIR, sticky.id);
    await fs.mkdir(stickyDir, { recursive: true });

    const now = new Date().toISOString();
    const { noteMd, ...meta } = sticky;
    const savedMeta = {
      ...meta,
      updatedAt: now,
    };
    await writeJson(path.join(stickyDir, 'sticky.json'), savedMeta);
    await fs.writeFile(path.join(stickyDir, 'note.md'), noteMd ?? '', 'utf-8');

    const imageUrls = savedMeta.images.map((img) =>
      makeAssetUrl(
        `${LEVELS_DIR}/${relPath}/${STICKIES_DIR}/${sticky.id}/${img}`,
      ),
    );
    return {
      ...savedMeta,
      noteMd: noteMd ?? '',
      imageUrls,
    };
  }

  async deleteSticky(relPath: string, stickyId: string): Promise<void> {
    const levelDir = this.resolveLevelDir(relPath);
    const stickyDir = path.join(levelDir, STICKIES_DIR, stickyId);
    await fs.rm(stickyDir, { recursive: true, force: true });
  }

  async copyImagesToSticky(
    relPath: string,
    stickyId: string,
    sourcePaths: string[],
  ): Promise<StickyNoteData> {
    const levelDir = this.resolveLevelDir(relPath);
    const stickyDir = path.join(levelDir, STICKIES_DIR, stickyId);
    await fs.mkdir(stickyDir, { recursive: true });

    const raw = await readJson<Omit<StickyNoteData, 'noteMd' | 'imageUrls'>>(
      path.join(stickyDir, 'sticky.json'),
    );
    if (!raw) throw new Error(`Sticky note ${stickyId} not found.`);

    let noteMd = '';
    try {
      noteMd = await fs.readFile(path.join(stickyDir, 'note.md'), 'utf-8');
    } catch {
      noteMd = '';
    }

    const images = [...(raw.images ?? [])];
    for (const src of sourcePaths) {
      const ext = path.extname(src) || '.png';
      const base = sanitizeFolderName(path.basename(src, ext));
      let destName = `${base}${ext}`;
      let counter = 1;
      while (existsSync(path.join(stickyDir, destName))) {
        destName = `${base}-${counter++}${ext}`;
      }
      await fs.copyFile(src, path.join(stickyDir, destName));
      images.push(destName);
    }

    return this.saveSticky(relPath, {
      ...raw,
      images,
      noteMd,
    });
  }

  async removeImageFromSticky(
    relPath: string,
    stickyId: string,
    filename: string,
  ): Promise<StickyNoteData> {
    const levelDir = this.resolveLevelDir(relPath);
    const stickyDir = path.join(levelDir, STICKIES_DIR, stickyId);
    const raw = await readJson<Omit<StickyNoteData, 'noteMd' | 'imageUrls'>>(
      path.join(stickyDir, 'sticky.json'),
    );
    if (!raw) throw new Error(`Sticky note ${stickyId} not found.`);

    let noteMd = '';
    try {
      noteMd = await fs.readFile(path.join(stickyDir, 'note.md'), 'utf-8');
    } catch {
      noteMd = '';
    }

    const safeName = path.basename(filename);
    await fs.rm(path.join(stickyDir, safeName), { force: true });
    const images = (raw.images ?? []).filter((f) => f !== safeName);

    return this.saveSticky(relPath, {
      ...raw,
      images,
      noteMd,
    });
  }

  async listLightArtifacts(): Promise<LightArtifact[]> {
    const lightingDir = this.resolveProjectPath(LIGHTING_DIR);
    await fs.mkdir(lightingDir, { recursive: true });
    const entries = await fs.readdir(lightingDir, { withFileTypes: true });
    const artifacts: LightArtifact[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const data = await readJson<LightArtifact>(
        path.join(lightingDir, entry.name),
      );
      if (data && data.id) {
        artifacts.push({
          ...data,
          levelRelPath: data.levelRelPath ?? null,
          room: {
            backdropColor: data.room?.backdropColor ?? '#7a7a7e',
            ambientIntensity: data.room?.ambientIntensity ?? 0.14,
            ambientColor: data.room?.ambientColor ?? '#ffffff',
            exposure: data.room?.exposure ?? 1.0,
            showReferenceProps: data.room?.showReferenceProps ?? true,
            showCeiling: data.room?.showCeiling ?? true,
          },
          lights: Array.isArray(data.lights) ? data.lights : [],
        });
      }
    }

    artifacts.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return artifacts;
  }

  async createLightArtifact(name: string): Promise<LightArtifact> {
    const lightingDir = this.resolveProjectPath(LIGHTING_DIR);
    await fs.mkdir(lightingDir, { recursive: true });

    const trimmed = name.trim() || 'Untitled Light Study';
    const baseSlug = sanitizeFolderName(trimmed).toLowerCase();
    let id = baseSlug;
    let counter = 2;
    while (existsSync(path.join(lightingDir, `${id}.json`))) {
      id = `${baseSlug}-${counter++}`;
    }

    const now = new Date().toISOString();
    const artifact: LightArtifact = {
      id,
      name: trimmed,
      levelRelPath: null,
      room: {
        backdropColor: '#7a7a7e',
        ambientIntensity: 0.14,
        ambientColor: '#ffffff',
        exposure: 1.0,
        showReferenceProps: true,
        showCeiling: true,
      },
      lights: [],
      createdAt: now,
      updatedAt: now,
    };

    await writeJson(path.join(lightingDir, `${id}.json`), artifact);
    return artifact;
  }

  async saveLightArtifact(artifact: LightArtifact): Promise<LightArtifact> {
    const safeId = sanitizeFolderName(artifact.id);
    const filePath = this.resolveProjectPath(LIGHTING_DIR, `${safeId}.json`);
    const updated: LightArtifact = {
      ...artifact,
      id: safeId,
      updatedAt: new Date().toISOString(),
    };
    await writeJson(filePath, updated);
    return updated;
  }

  async deleteLightArtifact(artifactId: string): Promise<void> {
    const safeId = sanitizeFolderName(artifactId);
    const filePath = this.resolveProjectPath(LIGHTING_DIR, `${safeId}.json`);
    await fs.rm(filePath, { force: true });
  }

  private hydrateInstrumentUrls(
    inst: DawSampleInstrument,
  ): DawSampleInstrument {
    const isLibrary = inst.source === 'library';
    return {
      ...inst,
      zones: (inst.zones ?? []).map((z) => ({
        ...z,
        url: isLibrary
          ? makeLibraryAssetUrl(`${inst.id}/${z.filename}`)
          : makeAssetUrl(
              `${AUDIO_DIR}/${AUDIO_SAMPLES_DIR}/${inst.id}/${z.filename}`,
            ),
      })),
    };
  }

  private hydrateSoundArtifactUrls(artifact: SoundArtifact): SoundArtifact {
    return {
      ...artifact,
      bpm: artifact.bpm || 120,
      tracks: (artifact.tracks ?? []).map((track) => ({
        ...track,
        lines: (track.lines ?? []).map((line) => ({
          ...line,
          instrument: line.instrument
            ? this.hydrateInstrumentUrls(line.instrument)
            : null,
          drumKit: line.drumKit
            ? this.hydrateInstrumentUrls(line.drumKit)
            : null,
          drumPads: line.drumPads
            ? line.drumPads.map((pad) => ({
                ...pad,
                sample: pad.sample
                  ? this.hydrateInstrumentUrls(pad.sample)
                  : null,
              }))
            : undefined,
          segments: (line.segments ?? []).map((seg) => ({
            ...seg,
            instrument: seg.instrument
              ? this.hydrateInstrumentUrls(seg.instrument)
              : seg.instrument,
            drumPads: seg.drumPads
              ? seg.drumPads.map((pad) => ({
                  ...pad,
                  sample: pad.sample
                    ? this.hydrateInstrumentUrls(pad.sample)
                    : null,
                }))
              : undefined,
          })),
        })),
      })),
    };
  }

  async listSoundArtifacts(): Promise<SoundArtifact[]> {
    const audioDir = this.resolveProjectPath(AUDIO_DIR);
    await fs.mkdir(audioDir, { recursive: true });
    const entries = await fs.readdir(audioDir, { withFileTypes: true });
    const artifacts: SoundArtifact[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const data = await readJson<SoundArtifact>(
        path.join(audioDir, entry.name),
      );
      if (data && data.id) {
        artifacts.push(this.hydrateSoundArtifactUrls(data));
      }
    }

    artifacts.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return artifacts;
  }

  async createSoundArtifact(name: string): Promise<SoundArtifact> {
    const audioDir = this.resolveProjectPath(AUDIO_DIR);
    await fs.mkdir(audioDir, { recursive: true });

    const trimmed = name.trim() || 'Sound 1';
    const baseSlug = sanitizeFolderName(trimmed).toLowerCase();
    let id = baseSlug;
    let counter = 2;
    while (existsSync(path.join(audioDir, `${id}.json`))) {
      id = `${baseSlug}-${counter++}`;
    }

    const now = new Date().toISOString();
    const artifact: SoundArtifact = {
      id,
      name: trimmed,
      bpm: 120,
      tracks: [
        {
          id: `track-${Date.now().toString(36)}`,
          name: 'Track 1',
          muted: false,
          volume: 1,
          lines: [],
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    await writeJson(path.join(audioDir, `${id}.json`), artifact);
    return artifact;
  }

  async saveSoundArtifact(artifact: SoundArtifact): Promise<SoundArtifact> {
    const safeId = sanitizeFolderName(artifact.id);
    const filePath = this.resolveProjectPath(AUDIO_DIR, `${safeId}.json`);
    const updated: SoundArtifact = {
      ...artifact,
      id: safeId,
      updatedAt: new Date().toISOString(),
    };
    await writeJson(filePath, updated);
    return this.hydrateSoundArtifactUrls(updated);
  }

  async deleteSoundArtifact(artifactId: string): Promise<void> {
    const safeId = sanitizeFolderName(artifactId);
    const filePath = this.resolveProjectPath(AUDIO_DIR, `${safeId}.json`);
    await fs.rm(filePath, { force: true });
  }

  async listSampleLibrary(): Promise<DawSampleInstrument[]> {
    await fs.mkdir(this.sampleLibraryDir, { recursive: true });
    const list =
      (await readJson<DawSampleInstrument[]>(this.sampleLibraryIndexFile)) ?? [];
    return list
      .filter((inst) => inst && inst.id && Array.isArray(inst.zones))
      .map((inst) => this.hydrateInstrumentUrls({ ...inst, source: 'library' }));
  }

  async deleteSampleFromLibrary(instrumentId: string): Promise<void> {
    const safeId = sanitizeFolderName(instrumentId);
    const existing = await this.listSampleLibrary();
    const updated = existing.filter((i) => i.id !== safeId);
    await writeJson(this.sampleLibraryIndexFile, updated);
    await fs.rm(this.resolveSampleLibraryPath(safeId), {
      recursive: true,
      force: true,
    });
  }

  async uploadSampleToLibrary(
    sourcePath: string,
  ): Promise<DawSampleInstrument> {
    await fs.mkdir(this.sampleLibraryDir, { recursive: true });
    const ext = path.extname(sourcePath).toLowerCase();
    const baseName = path.basename(sourcePath, ext);
    const instrumentId = `${sanitizeFolderName(baseName).toLowerCase()}-${Date.now().toString(36)}`;
    const destDir = this.resolveSampleLibraryPath(instrumentId);
    await fs.mkdir(destDir, { recursive: true });

    let instrument: DawSampleInstrument;

    if (ext === '.sfz') {
      const raw = await fs.readFile(sourcePath, 'utf-8');
      const sfzDir = path.dirname(sourcePath);
      // Strip // comments and expand #define $var value macros
      let cleaned = raw.replace(/\/\/[^\r\n]*/g, '');
      const defines = new Map<string, string>();
      cleaned = cleaned.replace(
        /^\s*#define\s+(\$[A-Za-z0-9_]+)\s+([^\r\n]+)/gm,
        (_m, key: string, val: string) => {
          defines.set(key, val.trim());
          return '';
        },
      );
      if (defines.size > 0) {
        // Sort longest keys first so $var10 replaces before $var1
        const sortedDefs = Array.from(defines.entries()).sort(
          (a, b) => b[0].length - a[0].length,
        );
        for (const [k, v] of sortedDefs) {
          cleaned = cleaned.split(k).join(v);
        }
      }

      const sectionRegex = /<(control|global|group|region|curve)>([^<]*)/gi;
      const copiedMap = new Map<string, string>();
      const zones: DawSampleZone[] = [];

      let defaultPath = '';
      let globalOps: Record<string, string> = {};
      let groupOps: Record<string, string> = {};

      const parseOpcodes = (body: string): Record<string, string> => {
        const ops: Record<string, string> = {};
        const lines = body.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const sampleMatch = /(?:^|\s)sample=([^\r\n]+)$/i.exec(trimmed);
          let rest = trimmed;
          if (sampleMatch) {
            const rawSample = sampleMatch[1].trim();
            const nextOpIdx = rawSample.search(/\s+[a-z_0-9]+=/i);
            if (nextOpIdx > 0) {
              ops.sample = rawSample.slice(0, nextOpIdx).trim();
              rest =
                trimmed.slice(0, sampleMatch.index) +
                ' ' +
                rawSample.slice(nextOpIdx);
            } else {
              ops.sample = rawSample;
              rest = trimmed.slice(0, sampleMatch.index);
            }
          }
          const defPathMatch = /(?:^|\s)default_path=([^\r\n]+)$/i.exec(rest);
          if (defPathMatch) {
            ops.default_path = defPathMatch[1].trim();
            rest = rest.slice(0, defPathMatch.index);
          }
          const opRegex = /([a-z_0-9]+)=([^\s]+)/gi;
          let m: RegExpExecArray | null;
          while ((m = opRegex.exec(rest)) !== null) {
            ops[m[1].toLowerCase()] = m[2];
          }
        }
        return ops;
      };

      const numOp = (val: string | undefined): number | undefined => {
        if (val === undefined) return undefined;
        const n = Number(val);
        return Number.isFinite(n) ? n : undefined;
      };

      const findSampleInDir = async (
        rootDir: string,
        targetBasenameLower: string,
        depth = 0,
      ): Promise<string | null> => {
        if (depth > 3) return null;
        let entries;
        try {
          entries = await fs.readdir(rootDir, { withFileTypes: true });
        } catch {
          return null;
        }
        for (const entry of entries) {
          if (
            entry.isFile() &&
            entry.name.toLowerCase() === targetBasenameLower
          ) {
            return path.join(rootDir, entry.name);
          }
        }
        for (const entry of entries) {
          if (entry.isDirectory() && !entry.name.startsWith('.')) {
            const found = await findSampleInDir(
              path.join(rootDir, entry.name),
              targetBasenameLower,
              depth + 1,
            );
            if (found) return found;
          }
        }
        return null;
      };

      const resolveSfzSamplePath = async (
        relSample: string,
      ): Promise<string | null> => {
        const direct = path.resolve(sfzDir, relSample);
        if (existsSync(direct)) return direct;
        const base = path.basename(relSample);
        const parentDir = path.dirname(sfzDir);
        for (const root of [sfzDir, parentDir]) {
          for (const sub of [
            '',
            'samples',
            'Samples',
            'audio',
            'Audio',
            'wav',
            'WAV',
          ]) {
            const candidate = sub
              ? path.resolve(root, sub, relSample)
              : path.resolve(root, relSample);
            if (existsSync(candidate)) return candidate;
            const byBase = sub
              ? path.resolve(root, sub, base)
              : path.resolve(root, base);
            if (existsSync(byBase)) return byBase;
          }
        }
        const inSfzDir = await findSampleInDir(sfzDir, base.toLowerCase(), 0);
        if (inSfzDir) return inSfzDir;
        return findSampleInDir(parentDir, base.toLowerCase(), 0);
      };

      const missingSamples: string[] = [];

      let secMatch: RegExpExecArray | null;
      while ((secMatch = sectionRegex.exec(cleaned)) !== null) {
        const kind = secMatch[1].toLowerCase();
        const ops = parseOpcodes(secMatch[2]);
        if (kind === 'control') {
          if (ops.default_path) defaultPath = ops.default_path;
        } else if (kind === 'global') {
          globalOps = { ...globalOps, ...ops };
        } else if (kind === 'group') {
          groupOps = { ...ops };
        } else if (kind === 'region') {
          const merged = { ...globalOps, ...groupOps, ...ops };
          // Skip release/key-off noise regions so they never trigger on key press
          if (
            merged.trigger &&
            merged.trigger.toLowerCase() === 'release'
          ) {
            continue;
          }
          if (!merged.sample) continue;
          const relSample = (defaultPath + merged.sample).replace(/\\/g, '/');
          const absSamplePath = await resolveSfzSamplePath(relSample);
          if (!absSamplePath) {
            if (missingSamples.length < 3) missingSamples.push(relSample);
            continue;
          }

          let destFilename = copiedMap.get(absSamplePath);
          if (!destFilename) {
            const sampleExt = path.extname(absSamplePath) || '.wav';
            const sampleBase = sanitizeFolderName(
              path.basename(absSamplePath, sampleExt),
            );
            destFilename = `${sampleBase}${sampleExt}`;
            let counter = 1;
            while (existsSync(path.join(destDir, destFilename))) {
              destFilename = `${sampleBase}-${counter++}${sampleExt}`;
            }
            await fs.copyFile(absSamplePath, path.join(destDir, destFilename));
            copiedMap.set(absSamplePath, destFilename);
          }

          const keyFallback = merged.key
            ? parseMidiNote(merged.key, 60)
            : undefined;
          const rootNote = parseMidiNote(
            merged.pitch_keycenter,
            keyFallback ?? 60,
          );
          const loNote = parseMidiNote(merged.lokey, keyFallback ?? 0);
          const hiNote = parseMidiNote(merged.hikey, keyFallback ?? 127);
          const loVel = numOp(merged.lovel);
          const hiVel = numOp(merged.hivel);
          const tune = numOp(merged.tune);
          const offset = numOp(merged.offset);
          const cutoff = numOp(merged.cutoff);
          const cutoffVel = numOp(merged.cutoff_oncc131);
          const rawPan = numOp(merged.pan);
          const releaseSec = numOp(merged.ampeg_release);
          const oneShot = merged.loop_mode?.toLowerCase() === 'one_shot';

          zones.push({
            filename: destFilename,
            url: makeLibraryAssetUrl(`${instrumentId}/${destFilename}`),
            rootNote,
            loNote,
            hiNote,
            ...(loVel !== undefined ? { loVel } : {}),
            ...(hiVel !== undefined ? { hiVel } : {}),
            ...(tune !== undefined ? { tune } : {}),
            ...(offset !== undefined ? { offset } : {}),
            ...(cutoff !== undefined ? { cutoff } : {}),
            ...(cutoffVel !== undefined ? { cutoffVel } : {}),
            ...(rawPan !== undefined
              ? { pan: Math.max(-1, Math.min(1, rawPan / 100)) }
              : {}),
            ...(releaseSec !== undefined ? { releaseSec } : {}),
            ...(oneShot ? { oneShot: true } : {}),
          });
        }
      }

      if (zones.length === 0) {
        await fs.rm(destDir, { recursive: true, force: true });
        const detail =
          missingSamples.length > 0
            ? `Could not find referenced audio file "${missingSamples[0]}" next to ${path.basename(sourcePath)}.`
            : `No playable <region> sample files were found in ${path.basename(sourcePath)}.`;
        throw new Error(detail);
      }

      instrument = {
        id: instrumentId,
        name: baseName,
        format: 'sfz',
        source: 'library',
        zones,
      };
    } else {
      const destFilename = `${sanitizeFolderName(baseName)}${ext || '.wav'}`;
      await fs.copyFile(sourcePath, path.join(destDir, destFilename));

      instrument = {
        id: instrumentId,
        name: baseName,
        format: 'single',
        source: 'library',
        zones: [
          {
            filename: destFilename,
            url: makeLibraryAssetUrl(`${instrumentId}/${destFilename}`),
            rootNote: 60,
            loNote: 0,
            hiNote: 127,
          },
        ],
      };
    }

    const existing = await this.listSampleLibrary();
    await writeJson(this.sampleLibraryIndexFile, [...existing, instrument]);
    return instrument;
  }
}
