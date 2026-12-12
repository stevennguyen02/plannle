import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  LevelMeta,
  LevelTreeNode,
  LightArtifact,
  LoadedLevel,
  PoiData,
  ProjectMeta,
  ProjectSummary,
  RecentProject,
  StickyNoteData,
} from '../shared/types';

const LEVELS_DIR = 'levels';
const LIGHTING_DIR = 'lighting';
const POIS_DIR = 'pois';
const STICKIES_DIR = 'stickies';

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

  constructor(userDataDir: string) {
    this.recentFile = path.join(userDataDir, 'recent-projects.json');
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
          room: {
            backdropColor: data.room?.backdropColor ?? '#7a7a7e',
            ambientIntensity: data.room?.ambientIntensity ?? 0.14,
            ambientColor: data.room?.ambientColor ?? '#ffffff',
            exposure: data.room?.exposure ?? 1.0,
            showReferenceProps: data.room?.showReferenceProps ?? true,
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
      room: {
        backdropColor: '#7a7a7e',
        ambientIntensity: 0.14,
        ambientColor: '#ffffff',
        exposure: 1.0,
        showReferenceProps: true,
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
}
