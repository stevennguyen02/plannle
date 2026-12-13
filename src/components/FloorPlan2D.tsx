import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  MousePointer2,
  SquareDashed,
  Lasso,
  PenTool,
  Pencil,
  MapPin,
  Magnet,
  Trash2,
  ImagePlus,
  Sparkles,
  Ruler,
  Undo2,
  Redo2,
} from 'lucide-react';
import type {
  LevelMeta,
  LoadedLevel,
  PoiData,
  SpatialUnit,
  StickyNoteData,
  WallSegment,
} from '../../shared/types';
import {
  SPATIAL_UNITS,
  SPATIAL_UNIT_LIST,
  formatLength,
  metersToUnit,
  unitToMeters,
} from '../utils/units';
import { ScrubNumberInput } from './ScrubNumberInput';

type ToolMode = 'select' | 'box' | 'lasso' | 'line' | 'pencil' | 'poi';
type SnapKind = 'none' | 'wall' | 'endpoint';

interface SnappedPoint {
  x: number;
  z: number;
  snapKind: SnapKind;
}

interface FloorPlan2DProps {
  level: LoadedLevel;
  onSaveMeta: (meta: LevelMeta) => Promise<void>;
  onSavePoi: (poi: Omit<PoiData, 'imageUrls'>) => Promise<PoiData>;
  onDeletePoi: (poiId: string) => Promise<void>;
  onAttachPoiImages: (poiId: string) => Promise<void>;
  onRemovePoiImage: (poiId: string, filename: string) => Promise<void>;
  onSaveSticky: (
    sticky: Omit<StickyNoteData, 'imageUrls'>,
  ) => Promise<StickyNoteData>;
  onDeleteSticky: (stickyId: string) => Promise<void>;
  onAttachStickyImages: (stickyId: string) => Promise<void>;
  onRemoveStickyImage: (stickyId: string, filename: string) => Promise<void>;
}

const POI_COLORS = [
  '#34d399',
  '#38bdf8',
  '#f472b6',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
];

const MAX_HISTORY = 80;

function dist(x1: number, z1: number, x2: number, z2: number): number {
  return Math.hypot(x2 - x1, z2 - z1);
}

function projectPointToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): { x: number; z: number; dist: number; t: number } {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) {
    return { x: x1, z: z1, dist: Math.hypot(px - x1, pz - z1), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  const x = x1 + t * dx;
  const z = z1 + t * dz;
  return { x, z, dist: Math.hypot(px - x, pz - z), t };
}

function simplifyPolyline(
  pts: Array<{ x: number; z: number }>,
  tolerance: number,
): Array<{ x: number; z: number }> {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];

  for (let i = 1; i < pts.length - 1; i++) {
    const d = projectPointToSegment(
      pts[i].x,
      pts[i].z,
      first.x,
      first.z,
      last.x,
      last.z,
    ).dist;
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }

  if (maxDist > tolerance) {
    const left = simplifyPolyline(pts.slice(0, maxIdx + 1), tolerance);
    const right = simplifyPolyline(pts.slice(maxIdx), tolerance);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function pointInPolygon(
  px: number,
  pz: number,
  poly: Array<{ x: number; z: number }>,
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function segmentIntersectsRect(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const inRect = (x: number, z: number) =>
    x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  if (inRect(x1, z1) || inRect(x2, z2)) return true;
  // Check midpoint and Liang-Barsky parametric clipping
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const checks: Array<[number, number]> = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dz, z1 - minZ],
    [dz, maxZ - z1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function cloneMeta(m: LevelMeta): LevelMeta {
  return {
    ...m,
    walls: m.walls.map((w) => ({ ...w })),
    spawnPoint: m.spawnPoint ? { ...m.spawnPoint } : m.spawnPoint ?? null,
  };
}

function normalizeMetaThickness(m: LevelMeta): LevelMeta {
  const defaultThick = m.defaultWallThickness || 0.25;
  let changed = m.defaultWallThickness !== defaultThick;
  const walls = m.walls.map((w) => {
    if (
      w.thickness !== undefined &&
      (w.thickness === null || Math.abs(w.thickness - defaultThick) <= 1e-4)
    ) {
      changed = true;
      const { thickness: _unused, ...rest } = w;
      return rest;
    }
    return w;
  });
  return changed ? { ...m, defaultWallThickness: defaultThick, walls } : m;
}

const HEIGHT_DEPTH_STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [28, 58, 138]],   // darker blue (closest to ground)
  [0.22, [37, 99, 235]],  // blue
  [0.42, [14, 165, 233]], // cyan / sky
  [0.62, [234, 179, 8]],  // warm amber
  [0.82, [220, 38, 38]],  // red
  [1.0, [127, 29, 29]],   // darker red (tallest walls)
];

function getWallHeightColors(
  heightMeters: number,
  maxHeightMeters: number,
): { outer: string; inner: string } {
  const minH = 0.5;
  const maxH = Math.max(10, maxHeightMeters);
  const t = Math.max(0, Math.min(1, (heightMeters - minH) / (maxH - minH)));

  let c0 = HEIGHT_DEPTH_STOPS[0];
  let c1 = HEIGHT_DEPTH_STOPS[HEIGHT_DEPTH_STOPS.length - 1];
  for (let i = 0; i < HEIGHT_DEPTH_STOPS.length - 1; i++) {
    if (t >= HEIGHT_DEPTH_STOPS[i][0] && t <= HEIGHT_DEPTH_STOPS[i + 1][0]) {
      c0 = HEIGHT_DEPTH_STOPS[i];
      c1 = HEIGHT_DEPTH_STOPS[i + 1];
      break;
    }
  }

  const localT = (t - c0[0]) / Math.max(1e-6, c1[0] - c0[0]);
  const r = Math.round(c0[1][0] + (c1[1][0] - c0[1][0]) * localT);
  const g = Math.round(c0[1][1] + (c1[1][1] - c0[1][1]) * localT);
  const b = Math.round(c0[1][2] + (c1[1][2] - c0[1][2]) * localT);

  const ir = Math.round(r * 0.42);
  const ig = Math.round(g * 0.42);
  const ib = Math.round(b * 0.42);

  return {
    outer: `rgb(${r}, ${g}, ${b})`,
    inner: `rgb(${ir}, ${ig}, ${ib})`,
  };
}

export const FloorPlan2D: React.FC<FloorPlan2DProps> = ({
  level,
  onSaveMeta,
  onSavePoi,
  onDeletePoi,
  onAttachPoiImages,
  onRemovePoiImage,
  onSaveSticky,
  onDeleteSticky,
  onAttachStickyImages,
  onRemoveStickyImage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<ToolMode>('select');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [meta, setMeta] = useState<LevelMeta>(() =>
    normalizeMetaThickness(level.meta),
  );

  // Undo / Redo history stacks
  const [undoStack, setUndoStack] = useState<LevelMeta[]>([]);
  const [redoStack, setRedoStack] = useState<LevelMeta[]>([]);
  const dragStartMetaRef = useRef<LevelMeta | null>(null);

  const activeUnit: SpatialUnit = meta.unit ?? 'm';
  const unitSpec = SPATIAL_UNITS[activeUnit] ?? SPATIAL_UNITS.m;

  // Camera state: pixels per meter + world offset
  const [zoom, setZoom] = useState(48);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  // Line tool state
  const [wallStart, setWallStart] = useState<{ x: number; z: number } | null>(
    null,
  );
  // Pencil freeform drawing state
  const [pencilPath, setPencilPath] = useState<Array<{ x: number; z: number }>>(
    [],
  );
  const isPencilDrawingRef = useRef(false);

  // Square (Box) & Lasso selection state
  const [boxSelect, setBoxSelect] = useState<{
    x1: number;
    z1: number;
    x2: number;
    z2: number;
  } | null>(null);
  const [lassoPath, setLassoPath] = useState<Array<{ x: number; z: number }>>(
    [],
  );
  const selectionAdditiveRef = useRef(false);

  const [cursorWorld, setCursorWorld] = useState<SnappedPoint>({
    x: 0,
    z: 0,
    snapKind: 'none',
  });

  // Multi-selection state
  const [selectedWallIds, setSelectedWallIds] = useState<string[]>([]);
  const [selectedPoiIds, setSelectedPoiIds] = useState<string[]>([]);
  const [selectedStickyId, setSelectedStickyId] = useState<string | null>(null);
  const draggingPoiRef = useRef<string | null>(null);
  const [livePoiPos, setLivePoiPos] = useState<{
    id: string;
    x: number;
    z: number;
  } | null>(null);
  const livePoiPosRef = useRef<{ id: string; x: number; z: number } | null>(
    null,
  );
  const poiMdTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draggingEndpointRef = useRef<{
    wallId: string;
    end: 1 | 2;
  } | null>(null);

  const singleSelectedPoi =
    selectedPoiIds.length === 1 &&
    selectedWallIds.length === 0 &&
    !selectedStickyId
      ? level.pois.find((p) => p.id === selectedPoiIds[0]) ?? null
      : null;
  const singleSelectedWall =
    selectedWallIds.length === 1 &&
    selectedPoiIds.length === 0 &&
    !selectedStickyId
      ? meta.walls.find((w) => w.id === selectedWallIds[0]) ?? null
      : null;
  const selectedSticky = selectedStickyId
    ? level.stickies.find((s) => s.id === selectedStickyId) ?? null
    : null;
  const totalSelectedCount = selectedWallIds.length + selectedPoiIds.length;

  const [poiTitleDraft, setPoiTitleDraft] = useState('');
  const [poiMdDraft, setPoiMdDraft] = useState('');
  const [stickyTitleDraft, setStickyTitleDraft] = useState('');
  const [stickyMdDraft, setStickyMdDraft] = useState('');

  // Reset history & selection only when switching to a different level
  const prevLevelPathRef = useRef(level.relPath);
  useEffect(() => {
    setMeta(normalizeMetaThickness(level.meta));
    if (prevLevelPathRef.current !== level.relPath) {
      prevLevelPathRef.current = level.relPath;
      setUndoStack([]);
      setRedoStack([]);
      setSelectedWallIds([]);
      setSelectedPoiIds([]);
      setSelectedStickyId(null);
      setWallStart(null);
      setPencilPath([]);
      setBoxSelect(null);
      setLassoPath([]);
      isPencilDrawingRef.current = false;
    }
  }, [level.relPath, level.meta]);

  useEffect(() => {
    if (singleSelectedPoi) {
      setPoiTitleDraft(singleSelectedPoi.title);
      setPoiMdDraft(singleSelectedPoi.noteMd);
    }
  }, [
    singleSelectedPoi?.id,
    singleSelectedPoi?.title,
    singleSelectedPoi?.noteMd,
  ]);

  useEffect(() => {
    if (selectedSticky) {
      setStickyTitleDraft(selectedSticky.title);
      setStickyMdDraft(selectedSticky.noteMd);
    }
  }, [
    selectedSticky?.id,
    selectedSticky?.title,
    selectedSticky?.noteMd,
  ]);

  const screenToWorld = useCallback(
    (sx: number, sy: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, z: 0 };
      const cx = canvas.clientWidth / 2 + pan.x;
      const cy = canvas.clientHeight / 2 + pan.y;
      return {
        x: (sx - cx) / zoom,
        z: (sy - cy) / zoom,
      };
    },
    [pan, zoom],
  );

  const worldToScreen = useCallback(
    (wx: number, wz: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const cx = canvas.clientWidth / 2 + pan.x;
      const cy = canvas.clientHeight / 2 + pan.y;
      return {
        x: cx + wx * zoom,
        y: cy + wz * zoom,
      };
    },
    [pan, zoom],
  );

  const snapWorldPoint = useCallback(
    (rawX: number, rawZ: number, excludeWallId?: string): SnappedPoint => {
      if (!snapEnabled) {
        return { x: rawX, z: rawZ, snapKind: 'none' };
      }

      const endpointRadius = 14 / zoom;
      let bestEnd: { x: number; z: number; d: number } | null = null;

      for (const w of meta.walls) {
        if (w.id === excludeWallId) continue;
        const d1 = dist(rawX, rawZ, w.x1, w.z1);
        if (d1 <= endpointRadius && (!bestEnd || d1 < bestEnd.d)) {
          bestEnd = { x: w.x1, z: w.z1, d: d1 };
        }
        const d2 = dist(rawX, rawZ, w.x2, w.z2);
        if (d2 <= endpointRadius && (!bestEnd || d2 < bestEnd.d)) {
          bestEnd = { x: w.x2, z: w.z2, d: d2 };
        }
      }

      if (bestEnd) {
        return { x: bestEnd.x, z: bestEnd.z, snapKind: 'endpoint' };
      }

      let bestWall: { x: number; z: number; d: number } | null = null;
      for (const w of meta.walls) {
        if (w.id === excludeWallId) continue;
        const wallThick = w.thickness ?? meta.defaultWallThickness ?? 0.25;
        const wallRadius = Math.max(12 / zoom, wallThick * 0.75);
        const proj = projectPointToSegment(rawX, rawZ, w.x1, w.z1, w.x2, w.z2);
        if (proj.dist <= wallRadius && (!bestWall || proj.dist < bestWall.d)) {
          bestWall = { x: proj.x, z: proj.z, d: proj.dist };
        }
      }

      if (bestWall) {
        return { x: bestWall.x, z: bestWall.z, snapKind: 'wall' };
      }

      return { x: rawX, z: rawZ, snapKind: 'none' };
    },
    [snapEnabled, meta.walls, zoom],
  );

  const commitMetaWithHistory = useCallback(
    async (next: LevelMeta, previousSnapshot?: LevelMeta) => {
      const prev = cloneMeta(previousSnapshot ?? meta);
      setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY - 1)), prev]);
      setRedoStack([]);
      setMeta(next);
      await onSaveMeta(next);
    },
    [meta, onSaveMeta],
  );

  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), cloneMeta(meta)]);
    setMeta(previous);
    setSelectedWallIds((ids) =>
      ids.filter((id) => previous.walls.some((w) => w.id === id)),
    );
    await onSaveMeta(previous);
  }, [undoStack, meta, onSaveMeta]);

  const handleRedo = useCallback(async () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), cloneMeta(meta)]);
    setMeta(next);
    setSelectedWallIds((ids) =>
      ids.filter((id) => next.walls.some((w) => w.id === id)),
    );
    await onSaveMeta(next);
  }, [redoStack, meta, onSaveMeta]);

  const handleDeleteSelection = useCallback(async () => {
    if (selectedStickyId) {
      const sid = selectedStickyId;
      setSelectedStickyId(null);
      await onDeleteSticky(sid);
      return;
    }
    if (selectedWallIds.length === 0 && selectedPoiIds.length === 0) return;
    if (selectedWallIds.length > 0) {
      const idSet = new Set(selectedWallIds);
      const next = {
        ...meta,
        walls: meta.walls.filter((w) => !idSet.has(w.id)),
      };
      setSelectedWallIds([]);
      await commitMetaWithHistory(next);
    }
    if (selectedPoiIds.length > 0) {
      const toDelete = [...selectedPoiIds];
      setSelectedPoiIds([]);
      for (const pid of toDelete) {
        await onDeletePoi(pid);
      }
    }
  }, [
    selectedStickyId,
    selectedWallIds,
    selectedPoiIds,
    meta,
    commitMetaWithHistory,
    onDeletePoi,
    onDeleteSticky,
  ]);

  const handleFitFloor = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const w of meta.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minZ = Math.min(minZ, w.z1, w.z2);
      maxZ = Math.max(maxZ, w.z1, w.z2);
    }
    for (const p of level.pois) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }

    if (!Number.isFinite(minX)) {
      setPan({ x: 0, y: 0 });
      setZoom(48);
      return;
    }

    const padPx = 96;
    const availW = Math.max(120, container.clientWidth - padPx * 2);
    const availH = Math.max(120, container.clientHeight - padPx * 2);
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const nextZoom = Math.max(
      12,
      Math.min(160, Math.min(availW / spanX, availH / spanZ)),
    );
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;

    setZoom(nextZoom);
    setPan({
      x: -centerX * nextZoom,
      y: -centerZ * nextZoom,
    });
  }, [meta.walls, level.pois]);

  // Keyboard shortcuts (including Cmd+Z / Shift+Cmd+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      const key = e.key.toLowerCase();

      if (e.key === 'Escape') {
        setWallStart(null);
        setPencilPath([]);
        setBoxSelect(null);
        setLassoPath([]);
        isPencilDrawingRef.current = false;
        setSelectedWallIds([]);
        setSelectedPoiIds([]);
        setSelectedStickyId(null);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        setWallStart(null);
        setTool((prev) => {
          if (prev === 'select') return 'box';
          if (prev === 'box') return 'lasso';
          return 'select';
        });
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && key === 's') {
        setTool('select');
        setWallStart(null);
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && key === 'l') {
        setTool('line');
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey && key === 'p') {
        setWallStart(null);
        if (e.shiftKey) {
          setTool('poi');
        } else {
          setTool('pencil');
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDeleteSelection]);

  // Render canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth;
    const height = container.clientHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    const cx = width / 2 + pan.x;
    const cy = height / 2 + pan.y;

    // Subtle reference grid scaled to active spatial unit
    const minorMeters = unitSpec.metersPerUnit * (activeUnit === 'in' ? 12 : 1);
    const stepPx = minorMeters * zoom;
    if (stepPx >= 10) {
      const startX = ((cx % stepPx) + stepPx) % stepPx;
      const startY = ((cy % stepPx) + stepPx) % stepPx;

      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      for (let x = startX; x < width; x += stepPx) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = startY; y < height; y += stepPx) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }

    const majorPx = stepPx * 4;
    if (majorPx >= 28) {
      const startX = ((cx % majorPx) + majorPx) % majorPx;
      const startY = ((cy % majorPx) + majorPx) % majorPx;
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.085)';
      ctx.lineWidth = 1;
      for (let x = startX; x < width; x += majorPx) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = startY; y < height; y += majorPx) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }

    // Origin crosshair
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy);
    ctx.lineTo(cx + 12, cy);
    ctx.moveTo(cx, cy - 12);
    ctx.lineTo(cx, cy + 12);
    ctx.stroke();

    const selectedWallSet = new Set(selectedWallIds);
    const selectedPoiSet = new Set(selectedPoiIds);

    let maxWallHeight = meta.wallHeight || 3.4;
    for (const w of meta.walls) {
      const h = w.height ?? meta.wallHeight ?? 3.4;
      if (h > maxWallHeight) maxWallHeight = h;
    }

    // Draw walls (default height stays white; custom heights use depth map: darker blue low -> darker red high)
    for (const wall of meta.walls) {
      const p1 = worldToScreen(wall.x1, wall.z1);
      const p2 = worldToScreen(wall.x2, wall.z2);
      const isSelected = selectedWallSet.has(wall.id);
      const wallThick = wall.thickness ?? meta.defaultWallThickness ?? 0.25;
      const defaultH = meta.wallHeight ?? 3.4;
      const isCustomHeight =
        wall.height !== undefined && Math.abs(wall.height - defaultH) > 1e-4;
      const wallPx = Math.max(4, wallThick * zoom);

      ctx.save();
      ctx.lineCap = 'round';

      if (isCustomHeight) {
        const depthColors = getWallHeightColors(wall.height!, maxWallHeight);
        if (isSelected) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = wallPx + 4;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
        ctx.strokeStyle = depthColors.outer;
        ctx.lineWidth = wallPx;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.strokeStyle = depthColors.inner;
        ctx.lineWidth = Math.max(2, wallPx - 3);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      } else {
        ctx.strokeStyle = isSelected ? '#38bdf8' : '#e4e4e7';
        ctx.lineWidth = wallPx;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        ctx.strokeStyle = isSelected ? '#0c4a6e' : '#27272a';
        ctx.lineWidth = Math.max(2, wallPx - 3);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      if (isSelected && selectedWallIds.length === 1) {
        for (const pt of [p1, p2]) {
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      const lengthM = dist(wall.x1, wall.z1, wall.x2, wall.z2);
      const segScreenLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (lengthM > 0.2 && (segScreenLen >= 42 || isSelected)) {
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const nx = -Math.sin(angle) * (wallPx / 2 + 14);
        const ny = Math.cos(angle) * (wallPx / 2 + 14);
        const label = formatLength(lengthM, activeUnit, 1);

        ctx.font = '600 11px "SF Mono", ui-monospace, monospace';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(9,9,11,0.85)';
        ctx.fillRect(mx + nx - tw / 2 - 4, my + ny - 8, tw + 8, 16);
        ctx.fillStyle = isSelected ? '#7dd3fc' : '#a1a1aa';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, mx + nx, my + ny);
      }
      ctx.restore();
    }

    // Active Line wall preview
    if (tool === 'line' && wallStart) {
      const p1 = worldToScreen(wallStart.x, wallStart.z);
      const p2 = worldToScreen(cursorWorld.x, cursorWorld.z);
      const lenM = dist(wallStart.x, wallStart.z, cursorWorld.x, cursorWorld.z);

      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(4, (meta.defaultWallThickness || 0.25) * zoom);
      ctx.lineCap = 'round';
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2 - 18;
      const text = formatLength(lenM, activeUnit);
      ctx.font = '700 12px "SF Mono", ui-monospace, monospace';
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.roundRect(mx - tw / 2 - 7, my - 10, tw + 14, 20, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, mx, my);
      ctx.restore();
    }

    // Active Pencil freeform stroke preview
    if (tool === 'pencil' && pencilPath.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(4, (meta.defaultWallThickness || 0.25) * zoom);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const first = worldToScreen(pencilPath[0].x, pencilPath[0].z);
      ctx.moveTo(first.x, first.y);
      let totalLenM = 0;
      for (let i = 1; i < pencilPath.length; i++) {
        const pt = worldToScreen(pencilPath[i].x, pencilPath[i].z);
        ctx.lineTo(pt.x, pt.y);
        totalLenM += dist(
          pencilPath[i - 1].x,
          pencilPath[i - 1].z,
          pencilPath[i].x,
          pencilPath[i].z,
        );
      }
      ctx.stroke();

      const lastScreen = worldToScreen(
        pencilPath[pencilPath.length - 1].x,
        pencilPath[pencilPath.length - 1].z,
      );
      const text = formatLength(totalLenM, activeUnit);
      ctx.font = '700 12px "SF Mono", ui-monospace, monospace';
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.roundRect(
        lastScreen.x - tw / 2 - 7,
        lastScreen.y - 28,
        tw + 14,
        20,
        6,
      );
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, lastScreen.x, lastScreen.y - 18);
      ctx.restore();
    }

    // Draw Spawn Point (single per level, amber target reticle)
    if (meta.spawnPoint) {
      const sp = worldToScreen(meta.spawnPoint.x, meta.spawnPoint.z);
      ctx.save();
      // Soft outer halo
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Inner reticle crosshair
      ctx.beginPath();
      ctx.moveTo(sp.x - 7, sp.y);
      ctx.lineTo(sp.x + 7, sp.y);
      ctx.moveTo(sp.x, sp.y - 7);
      ctx.lineTo(sp.x, sp.y + 7);
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Center dot
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Label
      const label = 'SPAWN';
      ctx.font = '700 10px "SF Mono", ui-monospace, monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(9,9,11,0.88)';
      ctx.beginPath();
      ctx.roundRect(sp.x - tw / 2 - 5, sp.y + 16, tw + 10, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, sp.x, sp.y + 24);
      ctx.restore();
    }

    // Draw Sticky Notes
    for (const sticky of level.stickies) {
      const pt = worldToScreen(sticky.position[0], sticky.position[2]);
      const isSelected = sticky.id === selectedStickyId;
      ctx.save();
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.25)';
        ctx.fill();
      }
      ctx.translate(pt.x, pt.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#7dd3fc';
      ctx.strokeStyle = isSelected ? '#ffffff' : '#0c4a6e';
      ctx.lineWidth = isSelected ? 2 : 1.5;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();

      if (isSelected) {
        ctx.save();
        ctx.font = '600 11px "SF Pro Text", -apple-system, sans-serif';
        const tw = ctx.measureText(sticky.title).width;
        ctx.fillStyle = 'rgba(9,9,11,0.88)';
        ctx.beginPath();
        ctx.roundRect(pt.x - tw / 2 - 6, pt.y + 13, tw + 12, 18, 5);
        ctx.fill();
        ctx.fillStyle = '#bae6fd';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sticky.title, pt.x, pt.y + 22);
        ctx.restore();
      }
    }

    // Draw POI pins
    for (const poi of level.pois) {
      const px = livePoiPos?.id === poi.id ? livePoiPos.x : poi.x;
      const pz = livePoiPos?.id === poi.id ? livePoiPos.z : poi.z;
      const pt = worldToScreen(px, pz);
      const isSelected = selectedPoiSet.has(poi.id);

      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isSelected ? 15 : 11, 0, Math.PI * 2);
      ctx.fillStyle = isSelected
        ? 'rgba(56, 189, 248, 0.25)'
        : 'rgba(52, 211, 153, 0.16)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = poi.color || '#34d399';
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#ffffff' : '#09090b';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '600 11px "SF Pro Text", -apple-system, sans-serif';
      const tw = ctx.measureText(poi.title).width;
      ctx.fillStyle = 'rgba(9,9,11,0.85)';
      ctx.beginPath();
      ctx.roundRect(pt.x - tw / 2 - 6, pt.y + 13, tw + 12, 18, 5);
      ctx.fill();
      ctx.fillStyle = isSelected ? '#ffffff' : '#e4e4e7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(poi.title, pt.x, pt.y + 22);
      ctx.restore();
    }

    // Square (Box) Selection marquee overlay
    if (boxSelect) {
      const p1 = worldToScreen(boxSelect.x1, boxSelect.z1);
      const p2 = worldToScreen(boxSelect.x2, boxSelect.z2);
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);

      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    // Lasso Selection polygon overlay
    if (lassoPath.length > 1) {
      ctx.save();
      ctx.beginPath();
      const first = worldToScreen(lassoPath[0].x, lassoPath[0].z);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < lassoPath.length; i++) {
        const pt = worldToScreen(lassoPath[i].x, lassoPath[i].z);
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Cursor draw dot + wall/endpoint snap indicator
    if (tool === 'line' || tool === 'pencil' || tool === 'poi') {
      const c = worldToScreen(cursorWorld.x, cursorWorld.z);
      ctx.save();
      if (cursorWorld.snapKind === 'endpoint') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      } else if (cursorWorld.snapKind === 'wall') {
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
      ctx.fillStyle =
        tool === 'poi'
          ? '#34d399'
          : cursorWorld.snapKind === 'endpoint'
            ? '#ffffff'
            : '#38bdf8';
      ctx.fill();
      ctx.restore();
    }
  }, [
    meta,
    activeUnit,
    unitSpec.metersPerUnit,
    level.pois,
    level.stickies,
    pan,
    zoom,
    tool,
    wallStart,
    pencilPath,
    boxSelect,
    lassoPath,
    cursorWorld,
    livePoiPos,
    selectedWallIds,
    selectedPoiIds,
    selectedStickyId,
    worldToScreen,
  ]);

  useEffect(() => {
    const onResize = () => setZoom((z) => z + 0.0001 - 0.0001);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleMouseDown = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (e.button === 1 || e.button === 2) {
      if (e.button === 2 && tool === 'select') {
        const raw = screenToWorld(sx, sy);
        await commitMetaWithHistory({
          ...meta,
          spawnPoint: { x: raw.x, z: raw.z },
        });
        return;
      }
      if (e.button === 2 && wallStart) {
        setWallStart(null);
        return;
      }
      isPanningRef.current = true;
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      return;
    }

    const rawWorld = screenToWorld(sx, sy);
    const snapped = snapWorldPoint(rawWorld.x, rawWorld.z);

    if (tool === 'box') {
      selectionAdditiveRef.current = e.shiftKey;
      setBoxSelect({
        x1: rawWorld.x,
        z1: rawWorld.z,
        x2: rawWorld.x,
        z2: rawWorld.z,
      });
      return;
    }

    if (tool === 'lasso') {
      selectionAdditiveRef.current = e.shiftKey;
      setLassoPath([{ x: rawWorld.x, z: rawWorld.z }]);
      return;
    }

    if (tool === 'line') {
      if (!wallStart) {
        setWallStart({ x: snapped.x, z: snapped.z });
      } else {
        const len = dist(wallStart.x, wallStart.z, snapped.x, snapped.z);
        if (len >= 0.08) {
          const newWall: WallSegment = {
            id: `wall-${Date.now().toString(36)}`,
            x1: wallStart.x,
            z1: wallStart.z,
            x2: snapped.x,
            z2: snapped.z,
          };
          const next = { ...meta, walls: [...meta.walls, newWall] };
          await commitMetaWithHistory(next);
          setWallStart({ x: snapped.x, z: snapped.z });
        }
      }
      return;
    }

    if (tool === 'pencil') {
      isPencilDrawingRef.current = true;
      setPencilPath([{ x: snapped.x, z: snapped.z }]);
      return;
    }

    if (tool === 'poi') {
      const now = new Date().toISOString();
      const id = `poi-${Date.now().toString(36)}`;
      const color = POI_COLORS[level.pois.length % POI_COLORS.length];
      const created = await onSavePoi({
        id,
        title: `POI ${level.pois.length + 1}`,
        x: snapped.x,
        z: snapped.z,
        color,
        images: [],
        noteMd: `# POI ${level.pois.length + 1}\n\nDescribe what should be placed here and attach reference images.\n`,
        createdAt: now,
        updatedAt: now,
      });
      setSelectedPoiIds([created.id]);
      setSelectedWallIds([]);
      setTool('select');
      return;
    }

    // Select mode: check POIs first
    for (const poi of level.pois) {
      const pt = worldToScreen(poi.x, poi.z);
      if (Math.hypot(sx - pt.x, sy - pt.y) <= 14) {
        setSelectedStickyId(null);
        if (e.shiftKey) {
          setSelectedPoiIds((prev) =>
            prev.includes(poi.id)
              ? prev.filter((id) => id !== poi.id)
              : [...prev, poi.id],
          );
        } else {
          setSelectedPoiIds([poi.id]);
          setSelectedWallIds([]);
          draggingPoiRef.current = poi.id;
        }
        return;
      }
    }

    // Check 3D Sticky Notes on the 2D map
    for (const sticky of level.stickies) {
      const pt = worldToScreen(sticky.position[0], sticky.position[2]);
      if (Math.hypot(sx - pt.x, sy - pt.y) <= 14) {
        setSelectedStickyId(sticky.id);
        setSelectedPoiIds([]);
        setSelectedWallIds([]);
        return;
      }
    }

    // Check single selected wall endpoints for dragging
    if (singleSelectedWall) {
      const p1 = worldToScreen(singleSelectedWall.x1, singleSelectedWall.z1);
      const p2 = worldToScreen(singleSelectedWall.x2, singleSelectedWall.z2);
      if (Math.hypot(sx - p1.x, sy - p1.y) <= 10) {
        dragStartMetaRef.current = cloneMeta(meta);
        draggingEndpointRef.current = { wallId: singleSelectedWall.id, end: 1 };
        return;
      }
      if (Math.hypot(sx - p2.x, sy - p2.y) <= 10) {
        dragStartMetaRef.current = cloneMeta(meta);
        draggingEndpointRef.current = { wallId: singleSelectedWall.id, end: 2 };
        return;
      }
    }

    // Check wall hit
    const hitThresholdMeters = Math.max(0.22, 10 / zoom);
    let hitWall: WallSegment | null = null;
    for (const w of meta.walls) {
      if (
        projectPointToSegment(rawWorld.x, rawWorld.z, w.x1, w.z1, w.x2, w.z2)
          .dist <= hitThresholdMeters
      ) {
        hitWall = w;
        break;
      }
    }

    if (hitWall) {
      setSelectedStickyId(null);
      if (e.shiftKey) {
        setSelectedWallIds((prev) =>
          prev.includes(hitWall!.id)
            ? prev.filter((id) => id !== hitWall!.id)
            : [...prev, hitWall!.id],
        );
      } else {
        setSelectedWallIds([hitWall.id]);
        setSelectedPoiIds([]);
      }
    } else {
      if (!e.shiftKey) {
        setSelectedWallIds([]);
        setSelectedPoiIds([]);
        setSelectedStickyId(null);
      }
      isPanningRef.current = true;
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (isPanningRef.current) {
      setPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
      });
      return;
    }

    const rawWorld = screenToWorld(sx, sy);

    if (tool === 'box' && boxSelect) {
      setBoxSelect((prev) =>
        prev ? { ...prev, x2: rawWorld.x, z2: rawWorld.z } : null,
      );
      return;
    }

    if (tool === 'lasso' && lassoPath.length > 0) {
      setLassoPath((prev) => {
        const last = prev[prev.length - 1];
        if (dist(last.x, last.z, rawWorld.x, rawWorld.z) >= 8 / zoom) {
          return [...prev, { x: rawWorld.x, z: rawWorld.z }];
        }
        return prev;
      });
      return;
    }

    if (draggingPoiRef.current) {
      const nextPos = {
        id: draggingPoiRef.current,
        x: rawWorld.x,
        z: rawWorld.z,
      };
      livePoiPosRef.current = nextPos;
      setLivePoiPos(nextPos);
      return;
    }

    const excludeId = draggingEndpointRef.current?.wallId;
    const snapped = snapWorldPoint(rawWorld.x, rawWorld.z, excludeId);
    setCursorWorld(snapped);

    if (tool === 'pencil' && isPencilDrawingRef.current) {
      setPencilPath((prev) => {
        if (prev.length === 0) return [{ x: snapped.x, z: snapped.z }];
        const last = prev[prev.length - 1];
        const minStep = Math.max(0.14, Math.min(0.4, 10 / zoom));
        if (dist(last.x, last.z, snapped.x, snapped.z) >= minStep) {
          return [...prev, { x: snapped.x, z: snapped.z }];
        }
        return prev;
      });
      return;
    }

    if (draggingEndpointRef.current) {
      const { wallId, end } = draggingEndpointRef.current;
      setMeta((prev) => ({
        ...prev,
        walls: prev.walls.map((w) =>
          w.id === wallId
            ? end === 1
              ? { ...w, x1: snapped.x, z1: snapped.z }
              : { ...w, x2: snapped.x, z2: snapped.z }
            : w,
        ),
      }));
    }
  };

  const handleMouseUp = async () => {
    isPanningRef.current = false;

    // Finalize Square (Box) Selection
    if (tool === 'box' && boxSelect) {
      const minX = Math.min(boxSelect.x1, boxSelect.x2);
      const maxX = Math.max(boxSelect.x1, boxSelect.x2);
      const minZ = Math.min(boxSelect.z1, boxSelect.z2);
      const maxZ = Math.max(boxSelect.z1, boxSelect.z2);

      const hitWallIds = meta.walls
        .filter((w) =>
          segmentIntersectsRect(w.x1, w.z1, w.x2, w.z2, minX, maxX, minZ, maxZ),
        )
        .map((w) => w.id);
      const hitPoiIds = level.pois
        .filter(
          (p) => p.x >= minX && p.x <= maxX && p.z >= minZ && p.z <= maxZ,
        )
        .map((p) => p.id);

      if (selectionAdditiveRef.current) {
        setSelectedWallIds((prev) => Array.from(new Set([...prev, ...hitWallIds])));
        setSelectedPoiIds((prev) => Array.from(new Set([...prev, ...hitPoiIds])));
      } else {
        setSelectedWallIds(hitWallIds);
        setSelectedPoiIds(hitPoiIds);
      }
      setBoxSelect(null);
      return;
    }

    // Finalize Lasso Selection
    if (tool === 'lasso' && lassoPath.length > 0) {
      if (lassoPath.length >= 3) {
        const hitWallIds = meta.walls
          .filter((w) => {
            const mx = (w.x1 + w.x2) / 2;
            const mz = (w.z1 + w.z2) / 2;
            return (
              pointInPolygon(w.x1, w.z1, lassoPath) ||
              pointInPolygon(w.x2, w.z2, lassoPath) ||
              pointInPolygon(mx, mz, lassoPath)
            );
          })
          .map((w) => w.id);
        const hitPoiIds = level.pois
          .filter((p) => pointInPolygon(p.x, p.z, lassoPath))
          .map((p) => p.id);

        if (selectionAdditiveRef.current) {
          setSelectedWallIds((prev) =>
            Array.from(new Set([...prev, ...hitWallIds])),
          );
          setSelectedPoiIds((prev) =>
            Array.from(new Set([...prev, ...hitPoiIds])),
          );
        } else {
          setSelectedWallIds(hitWallIds);
          setSelectedPoiIds(hitPoiIds);
        }
      }
      setLassoPath([]);
      return;
    }

    // Finalize Pencil Stroke
    if (tool === 'pencil' && isPencilDrawingRef.current) {
      isPencilDrawingRef.current = false;
      const rawPts = pencilPath;
      setPencilPath([]);

      if (rawPts.length >= 2) {
        const simplified = simplifyPolyline(rawPts, 0.06);
        const now = Date.now().toString(36);
        const newWalls: WallSegment[] = [];
        for (let i = 0; i < simplified.length - 1; i++) {
          const a = simplified[i];
          const b = simplified[i + 1];
          if (dist(a.x, a.z, b.x, b.z) < 0.08) continue;
          newWalls.push({
            id: `wall-${now}-${i}`,
            x1: a.x,
            z1: a.z,
            x2: b.x,
            z2: b.z,
          });
        }
        if (newWalls.length > 0) {
          await commitMetaWithHistory({
            ...meta,
            walls: [...meta.walls, ...newWalls],
          });
        }
      }
      return;
    }

    if (draggingEndpointRef.current) {
      draggingEndpointRef.current = null;
      const before = dragStartMetaRef.current;
      dragStartMetaRef.current = null;
      if (before) {
        await commitMetaWithHistory(meta, before);
      } else {
        await onSaveMeta(meta);
      }
    }

    if (draggingPoiRef.current) {
      const poiId = draggingPoiRef.current;
      draggingPoiRef.current = null;
      const dragged = livePoiPosRef.current;
      livePoiPosRef.current = null;
      setLivePoiPos(null);
      const poi = level.pois.find((p) => p.id === poiId);
      if (
        poi &&
        dragged &&
        dragged.id === poiId &&
        (poi.x !== dragged.x || poi.z !== dragged.z)
      ) {
        await onSavePoi({
          id: poi.id,
          title: poi.title,
          x: dragged.x,
          z: dragged.z,
          color: poi.color,
          images: poi.images,
          noteMd: poi.noteMd,
          createdAt: poi.createdAt,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  };

  // Non-passive wheel listener: two-finger trackpad scroll pans; Cmd+scroll or trackpad pinch zooms at cursor
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;

      if (e.metaKey || e.ctrlKey) {
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const halfW = canvas.clientWidth / 2;
        const halfH = canvas.clientHeight / 2;

        const worldX = (sx - halfW - curPan.x) / curZoom;
        const worldZ = (sy - halfH - curPan.y) / curZoom;

        const sensitivity = e.ctrlKey ? 0.01 : 0.004;
        const factor = Math.exp(
          Math.max(-0.5, Math.min(0.5, -e.deltaY * sensitivity)),
        );
        const nextZoom = Math.max(12, Math.min(180, curZoom * factor));

        zoomRef.current = nextZoom;
        const nextPan = {
          x: sx - halfW - worldX * nextZoom,
          y: sy - halfH - worldZ * nextZoom,
        };
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
      } else {
        const nextPan = {
          x: curPan.x - e.deltaX,
          y: curPan.y - e.deltaY,
        };
        panRef.current = nextPan;
        setPan(nextPan);
      }
    };

    // Two-finger touch pan & pinch-to-zoom on touch screens
    let prevTouchMid: { x: number; y: number } | null = null;
    let prevTouchDist = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        prevTouchMid = {
          x: (t0.clientX + t1.clientX) / 2,
          y: (t0.clientY + t1.clientY) / 2,
        };
        prevTouchDist = Math.hypot(
          t1.clientX - t0.clientX,
          t1.clientY - t0.clientY,
        );
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && prevTouchMid) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const mid = {
          x: (t0.clientX + t1.clientX) / 2,
          y: (t0.clientY + t1.clientY) / 2,
        };
        const d = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

        const curZoom = zoomRef.current;
        const curPan = panRef.current;
        let nextZoom = curZoom;
        let nextPan = {
          x: curPan.x + (mid.x - prevTouchMid.x),
          y: curPan.y + (mid.y - prevTouchMid.y),
        };

        if (prevTouchDist > 10 && d > 10) {
          const rect = canvas.getBoundingClientRect();
          const sx = mid.x - rect.left;
          const sy = mid.y - rect.top;
          const halfW = canvas.clientWidth / 2;
          const halfH = canvas.clientHeight / 2;
          const worldX = (sx - halfW - nextPan.x) / curZoom;
          const worldZ = (sy - halfH - nextPan.y) / curZoom;
          nextZoom = Math.max(12, Math.min(180, curZoom * (d / prevTouchDist)));
          nextPan = {
            x: sx - halfW - worldX * nextZoom,
            y: sy - halfH - worldZ * nextZoom,
          };
        }

        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
        prevTouchMid = mid;
        prevTouchDist = d;
      }
    };

    const onTouchEnd = () => {
      prevTouchMid = null;
      prevTouchDist = 0;
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd);
    return () => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  const handleSavePoiDraft = async () => {
    if (!singleSelectedPoi) return;
    await onSavePoi({
      id: singleSelectedPoi.id,
      title: poiTitleDraft.trim() || 'Untitled POI',
      x: singleSelectedPoi.x,
      z: singleSelectedPoi.z,
      color: singleSelectedPoi.color,
      images: singleSelectedPoi.images,
      noteMd: poiMdDraft,
      createdAt: singleSelectedPoi.createdAt,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveStickyDraft = async () => {
    if (!selectedSticky) return;
    await onSaveSticky({
      id: selectedSticky.id,
      title: stickyTitleDraft.trim() || 'Untitled Sticky Note',
      position: selectedSticky.position,
      normal: selectedSticky.normal,
      wallId: selectedSticky.wallId,
      images: selectedSticky.images,
      noteMd: stickyMdDraft,
      createdAt: selectedSticky.createdAt,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-zinc-950">
      {/* Main Canvas Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="h-12 shrink-0 px-3 border-b border-zinc-800/80 bg-zinc-900/50 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Selection Tools */}
            <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                title="Select (S / Tab)"
                onClick={() => {
                  setTool('select');
                  setWallStart(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  tool === 'select'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5" />
                Select
              </button>
              <button
                type="button"
                title="Square Select (Tab)"
                onClick={() => {
                  setTool('box');
                  setWallStart(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  tool === 'box'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <SquareDashed className="w-3.5 h-3.5" />
                Square
              </button>
              <button
                type="button"
                title="Lasso Select (Tab)"
                onClick={() => {
                  setTool('lasso');
                  setWallStart(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  tool === 'lasso'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Lasso className="w-3.5 h-3.5" />
                Lasso
              </button>
            </div>

            {/* Draw & Pin Tools */}
            <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                title="Line Wall (L)"
                onClick={() => setTool('line')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  tool === 'line'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                Line
              </button>
              <button
                type="button"
                title="Pencil Freeform Wall (P)"
                onClick={() => {
                  setTool('pencil');
                  setWallStart(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  tool === 'pencil'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                Pencil
              </button>
              <button
                type="button"
                title="Pin POI (⇧P)"
                onClick={() => {
                  setTool('poi');
                  setWallStart(null);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  tool === 'poi'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                Pin POI
              </button>
            </div>

            <div className="h-5 w-px bg-zinc-800 mx-0.5" />

            {/* Undo / Redo */}
            <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                type="button"
                title="Undo (⌘Z)"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                className="p-1.5 rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default transition-colors"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Redo (⇧⌘Z)"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                className="p-1.5 rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default transition-colors"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Snap On/Off */}
            <button
              type="button"
              onClick={() => setSnapEnabled((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                snapEnabled
                  ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
              Snap
            </button>

            {/* Wall Height (scrubbable, metric inside the box) */}
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400 ml-0.5">
              <span>Wall H</span>
              <ScrubNumberInput
                value={metersToUnit(meta.wallHeight, activeUnit)}
                unit={unitSpec.shortLabel}
                min={metersToUnit(0.5, activeUnit)}
                max={metersToUnit(30, activeUnit)}
                step={unitSpec.step}
                decimals={unitSpec.decimals}
                className="w-22"
                onChange={(val) => {
                  if (val === null) return;
                  setMeta((prev) => ({
                    ...prev,
                    wallHeight: Math.max(0.5, unitToMeters(val, activeUnit)),
                  }));
                }}
                onCommit={(val) => {
                  if (val === null) return;
                  commitMetaWithHistory({
                    ...meta,
                    wallHeight: Math.max(0.5, unitToMeters(val, activeUnit)),
                  });
                }}
              />
            </div>

            {/* Wall Width / Thickness (scrubbable, metric inside the box) */}
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <span>Wall W</span>
              <ScrubNumberInput
                value={metersToUnit(
                  meta.defaultWallThickness || 0.25,
                  activeUnit,
                )}
                unit={unitSpec.shortLabel}
                min={metersToUnit(0.05, activeUnit)}
                max={metersToUnit(3, activeUnit)}
                step={unitSpec.step * 0.5}
                decimals={unitSpec.decimals}
                className="w-22"
                onChange={(val) => {
                  if (val === null) return;
                  setMeta((prev) => ({
                    ...prev,
                    defaultWallThickness: Math.max(
                      0.05,
                      unitToMeters(val, activeUnit),
                    ),
                  }));
                }}
                onCommit={(val) => {
                  if (val === null) return;
                  commitMetaWithHistory({
                    ...meta,
                    defaultWallThickness: Math.max(
                      0.05,
                      unitToMeters(val, activeUnit),
                    ),
                  });
                }}
              />
            </div>

            {/* Spatial Metric Switcher */}
            <div className="inline-flex items-center gap-1 text-xs text-zinc-400">
              <Ruler className="w-3.5 h-3.5 text-zinc-500" />
              <select
                value={activeUnit}
                onChange={(e) =>
                  commitMetaWithHistory({
                    ...meta,
                    unit: e.target.value as SpatialUnit,
                  })
                }
                className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 rounded-lg px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-sky-500 cursor-pointer"
              >
                {SPATIAL_UNIT_LIST.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Fit Floor button */}
            <button
              type="button"
              onClick={handleFitFloor}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer transition-colors"
            >
              Fit Floor
            </button>
          </div>
        </div>

        {/* Canvas */}
        <div ref={containerRef} className="flex-1 relative overflow-hidden">
          <canvas
            ref={canvasRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onContextMenu={(e) => e.preventDefault()}
            className={`block w-full h-full ${
              tool === 'line' ||
              tool === 'pencil' ||
              tool === 'poi' ||
              tool === 'box' ||
              tool === 'lasso'
                ? 'cursor-crosshair'
                : 'cursor-default'
            }`}
          />
        </div>
      </div>

      {/* Right Inspector Panel */}
      <aside className="w-80 shrink-0 border-l border-zinc-800/80 bg-zinc-900/40 flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-zinc-800/80">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {selectedSticky
              ? 'Sticky Note Inspector'
              : singleSelectedPoi
                ? 'POI Inspector'
                : singleSelectedWall
                  ? 'Wall Inspector'
                  : totalSelectedCount > 1
                    ? 'Selection Inspector'
                    : 'Level Overview'}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {selectedSticky ? (
            <>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={stickyTitleDraft}
                  onChange={(e) => setStickyTitleDraft(e.target.value)}
                  onBlur={handleSaveStickyDraft}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
                <div className="bg-zinc-950 border border-zinc-800/80 rounded-lg px-2 py-1.5 text-zinc-400 truncate">
                  X:{' '}
                  <span className="text-zinc-200">
                    {formatLength(selectedSticky.position[0], activeUnit, 1)}
                  </span>
                </div>
                <div className="bg-zinc-950 border border-zinc-800/80 rounded-lg px-2 py-1.5 text-zinc-400 truncate">
                  H:{' '}
                  <span className="text-zinc-200">
                    {formatLength(selectedSticky.position[1], activeUnit, 1)}
                  </span>
                </div>
                <div className="bg-zinc-950 border border-zinc-800/80 rounded-lg px-2 py-1.5 text-zinc-400 truncate">
                  Y:{' '}
                  <span className="text-zinc-200">
                    {formatLength(selectedSticky.position[2], activeUnit, 1)}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Reference Images ({selectedSticky.images.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onAttachStickyImages(selectedSticky.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                  >
                    <ImagePlus className="w-3 h-3 text-sky-400" />
                    Add
                  </button>
                </div>

                {selectedSticky.images.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 bg-zinc-950/60 border border-dashed border-zinc-800 rounded-lg p-3 text-center">
                    No images
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {selectedSticky.images.map((img, i) => (
                      <div
                        key={img}
                        className="group relative rounded-lg overflow-hidden border border-zinc-800 aspect-square bg-zinc-950"
                      >
                        <img
                          src={selectedSticky.imageUrls[i]}
                          alt={img}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onRemoveStickyImage(selectedSticky.id, img)
                          }
                          className="absolute top-1 right-1 p-1 rounded bg-black/75 text-zinc-300 hover:text-rose-400 opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-zinc-400">
                    Markdown (<code className="text-zinc-500">note.md</code>)
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveStickyDraft}
                    className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
                <textarea
                  value={stickyMdDraft}
                  onChange={(e) => setStickyMdDraft(e.target.value)}
                  onBlur={handleSaveStickyDraft}
                  onWheel={(e) => {
                    const el = e.currentTarget;
                    if (el.scrollHeight <= el.clientHeight) return;
                    const atTop = el.scrollTop <= 0 && e.deltaY < 0;
                    const atBottom =
                      el.scrollTop + el.clientHeight >= el.scrollHeight - 1 &&
                      e.deltaY > 0;
                    if (!atTop && !atBottom) {
                      e.stopPropagation();
                      el.scrollTop += e.deltaY;
                    }
                  }}
                  rows={8}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-sky-500 overflow-y-auto resize-y leading-relaxed"
                />
              </div>

              <button
                type="button"
                onClick={handleDeleteSelection}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Sticky Note
              </button>
            </>
          ) : singleSelectedPoi ? (
            <>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={poiTitleDraft}
                  onChange={(e) => setPoiTitleDraft(e.target.value)}
                  onBlur={handleSavePoiDraft}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-zinc-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    X
                  </label>
                  <ScrubNumberInput
                    value={metersToUnit(
                      livePoiPos?.id === singleSelectedPoi.id
                        ? livePoiPos.x
                        : singleSelectedPoi.x,
                      activeUnit,
                    )}
                    unit={unitSpec.shortLabel}
                    min={-10000}
                    max={10000}
                    step={unitSpec.step}
                    decimals={unitSpec.decimals}
                    className="w-full py-1.5 px-2.5"
                    onChange={(val) => {
                      if (val === null) return;
                      const nx = unitToMeters(val, activeUnit);
                      const nz =
                        livePoiPos?.id === singleSelectedPoi.id
                          ? livePoiPos.z
                          : singleSelectedPoi.z;
                      const nextPos = { id: singleSelectedPoi.id, x: nx, z: nz };
                      livePoiPosRef.current = nextPos;
                      setLivePoiPos(nextPos);
                    }}
                    onCommit={async (val) => {
                      if (val === null) return;
                      const nx = unitToMeters(val, activeUnit);
                      const nz =
                        livePoiPosRef.current?.id === singleSelectedPoi.id
                          ? livePoiPosRef.current.z
                          : singleSelectedPoi.z;
                      livePoiPosRef.current = null;
                      setLivePoiPos(null);
                      await onSavePoi({
                        id: singleSelectedPoi.id,
                        title: poiTitleDraft || singleSelectedPoi.title,
                        x: nx,
                        z: nz,
                        color: singleSelectedPoi.color,
                        images: singleSelectedPoi.images,
                        noteMd: poiMdDraft,
                        createdAt: singleSelectedPoi.createdAt,
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Y
                  </label>
                  <ScrubNumberInput
                    value={metersToUnit(
                      livePoiPos?.id === singleSelectedPoi.id
                        ? livePoiPos.z
                        : singleSelectedPoi.z,
                      activeUnit,
                    )}
                    unit={unitSpec.shortLabel}
                    min={-10000}
                    max={10000}
                    step={unitSpec.step}
                    decimals={unitSpec.decimals}
                    className="w-full py-1.5 px-2.5"
                    onChange={(val) => {
                      if (val === null) return;
                      const nz = unitToMeters(val, activeUnit);
                      const nx =
                        livePoiPos?.id === singleSelectedPoi.id
                          ? livePoiPos.x
                          : singleSelectedPoi.x;
                      const nextPos = { id: singleSelectedPoi.id, x: nx, z: nz };
                      livePoiPosRef.current = nextPos;
                      setLivePoiPos(nextPos);
                    }}
                    onCommit={async (val) => {
                      if (val === null) return;
                      const nz = unitToMeters(val, activeUnit);
                      const nx =
                        livePoiPosRef.current?.id === singleSelectedPoi.id
                          ? livePoiPosRef.current.x
                          : singleSelectedPoi.x;
                      livePoiPosRef.current = null;
                      setLivePoiPos(null);
                      await onSavePoi({
                        id: singleSelectedPoi.id,
                        title: poiTitleDraft || singleSelectedPoi.title,
                        x: nx,
                        z: nz,
                        color: singleSelectedPoi.color,
                        images: singleSelectedPoi.images,
                        noteMd: poiMdDraft,
                        createdAt: singleSelectedPoi.createdAt,
                        updatedAt: new Date().toISOString(),
                      });
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5">
                  Pin Accent
                </label>
                <div className="flex items-center gap-2">
                  {POI_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        onSavePoi({
                          id: singleSelectedPoi.id,
                          title: poiTitleDraft || singleSelectedPoi.title,
                          x: singleSelectedPoi.x,
                          z: singleSelectedPoi.z,
                          color: c,
                          images: singleSelectedPoi.images,
                          noteMd: poiMdDraft,
                          createdAt: singleSelectedPoi.createdAt,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                        singleSelectedPoi.color === c
                          ? 'ring-2 ring-white scale-110'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Reference Images ({singleSelectedPoi.images.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => onAttachPoiImages(singleSelectedPoi.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                  >
                    <ImagePlus className="w-3 h-3 text-sky-400" />
                    Add
                  </button>
                </div>

                {singleSelectedPoi.images.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 bg-zinc-950/60 border border-dashed border-zinc-800 rounded-lg p-3 text-center">
                    No images
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {singleSelectedPoi.images.map((img, i) => (
                      <div
                        key={img}
                        className="group relative rounded-lg overflow-hidden border border-zinc-800 aspect-square bg-zinc-950"
                      >
                        <img
                          src={singleSelectedPoi.imageUrls[i]}
                          alt={img}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onRemovePoiImage(singleSelectedPoi.id, img)
                          }
                          className="absolute top-1 right-1 p-1 rounded bg-black/75 text-zinc-300 hover:text-rose-400 opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-zinc-400">
                    Markdown (<code className="text-zinc-500">note.md</code>)
                  </label>
                  <button
                    type="button"
                    onClick={handleSavePoiDraft}
                    className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
                <textarea
                  ref={poiMdTextareaRef}
                  value={poiMdDraft}
                  onChange={(e) => setPoiMdDraft(e.target.value)}
                  onBlur={handleSavePoiDraft}
                  onWheel={(e) => {
                    const el = e.currentTarget;
                    if (el.scrollHeight <= el.clientHeight) return;
                    const atTop = el.scrollTop <= 0 && e.deltaY < 0;
                    const atBottom =
                      el.scrollTop + el.clientHeight >= el.scrollHeight - 1 &&
                      e.deltaY > 0;
                    if (!atTop && !atBottom) {
                      e.stopPropagation();
                      el.scrollTop += e.deltaY;
                    }
                  }}
                  rows={8}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-sky-500 overflow-y-auto resize-y leading-relaxed"
                />
              </div>

              <button
                type="button"
                onClick={handleDeleteSelection}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete POI
              </button>
            </>
          ) : singleSelectedWall ? (
            <>
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2 text-xs font-mono">
                <div className="flex justify-between text-zinc-400">
                  <span>Length</span>
                  <span className="text-sky-300 font-semibold">
                    {formatLength(
                      dist(
                        singleSelectedWall.x1,
                        singleSelectedWall.z1,
                        singleSelectedWall.x2,
                        singleSelectedWall.z2,
                      ),
                      activeUnit,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Start</span>
                  <span className="text-zinc-200">
                    ({formatLength(singleSelectedWall.x1, activeUnit, 1)},{' '}
                    {formatLength(singleSelectedWall.z1, activeUnit, 1)})
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>End</span>
                  <span className="text-zinc-200">
                    ({formatLength(singleSelectedWall.x2, activeUnit, 1)},{' '}
                    {formatLength(singleSelectedWall.z2, activeUnit, 1)})
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] text-zinc-400">
                    Custom Thickness
                  </label>
                  {singleSelectedWall.thickness != null &&
                    Math.abs(
                      singleSelectedWall.thickness -
                        (meta.defaultWallThickness || 0.25),
                    ) > 1e-4 && (
                      <button
                        type="button"
                        onClick={() => {
                          commitMetaWithHistory({
                            ...meta,
                            walls: meta.walls.map((w) => {
                              if (w.id !== singleSelectedWall.id) return w;
                              const { thickness: _unused, ...rest } = w;
                              return rest;
                            }),
                          });
                        }}
                        className="text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                </div>
                <ScrubNumberInput
                  value={
                    singleSelectedWall.thickness != null &&
                    Math.abs(
                      singleSelectedWall.thickness -
                        (meta.defaultWallThickness || 0.25),
                    ) > 1e-4
                      ? metersToUnit(singleSelectedWall.thickness, activeUnit)
                      : null
                  }
                  fallbackValue={metersToUnit(
                    meta.defaultWallThickness || 0.25,
                    activeUnit,
                  )}
                  unit={unitSpec.shortLabel}
                  min={metersToUnit(0.05, activeUnit)}
                  max={metersToUnit(3, activeUnit)}
                  step={unitSpec.step * 0.5}
                  decimals={unitSpec.decimals}
                  placeholder={`Default (${Number(
                    metersToUnit(
                      meta.defaultWallThickness || 0.25,
                      activeUnit,
                    ).toFixed(unitSpec.decimals),
                  )})`}
                  allowEmpty
                  className="w-full py-1.5 px-3"
                  onChange={(val) => {
                    const defaultThick = meta.defaultWallThickness || 0.25;
                    const rawMeters =
                      val !== null
                        ? Math.max(0.05, unitToMeters(val, activeUnit))
                        : undefined;
                    const thickness =
                      rawMeters !== undefined &&
                      Math.abs(rawMeters - defaultThick) > 1e-4
                        ? rawMeters
                        : undefined;
                    setMeta((prev) => ({
                      ...prev,
                      walls: prev.walls.map((w) => {
                        if (w.id !== singleSelectedWall.id) return w;
                        if (thickness === undefined) {
                          const { thickness: _unused, ...rest } = w;
                          return rest;
                        }
                        return { ...w, thickness };
                      }),
                    }));
                  }}
                  onCommit={(val) => {
                    const defaultThick = meta.defaultWallThickness || 0.25;
                    const rawMeters =
                      val !== null
                        ? Math.max(0.05, unitToMeters(val, activeUnit))
                        : undefined;
                    const thickness =
                      rawMeters !== undefined &&
                      Math.abs(rawMeters - defaultThick) > 1e-4
                        ? rawMeters
                        : undefined;
                    commitMetaWithHistory({
                      ...meta,
                      walls: meta.walls.map((w) => {
                        if (w.id !== singleSelectedWall.id) return w;
                        if (thickness === undefined) {
                          const { thickness: _unused, ...rest } = w;
                          return rest;
                        }
                        return { ...w, thickness };
                      }),
                    });
                  }}
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Custom Height
                </label>
                <ScrubNumberInput
                  value={
                    singleSelectedWall.height !== undefined
                      ? metersToUnit(singleSelectedWall.height, activeUnit)
                      : null
                  }
                  fallbackValue={metersToUnit(meta.wallHeight, activeUnit)}
                  unit={unitSpec.shortLabel}
                  min={metersToUnit(0.5, activeUnit)}
                  max={metersToUnit(30, activeUnit)}
                  step={unitSpec.step}
                  decimals={unitSpec.decimals}
                  placeholder={`Default (${Number(
                    metersToUnit(meta.wallHeight, activeUnit).toFixed(
                      unitSpec.decimals,
                    ),
                  )})`}
                  allowEmpty
                  className="w-full py-1.5 px-3"
                  onChange={(val) => {
                    const height =
                      val !== null
                        ? Math.max(0.5, unitToMeters(val, activeUnit))
                        : undefined;
                    setMeta((prev) => ({
                      ...prev,
                      walls: prev.walls.map((w) =>
                        w.id === singleSelectedWall.id ? { ...w, height } : w,
                      ),
                    }));
                  }}
                  onCommit={(val) => {
                    const height =
                      val !== null
                        ? Math.max(0.5, unitToMeters(val, activeUnit))
                        : undefined;
                    commitMetaWithHistory({
                      ...meta,
                      walls: meta.walls.map((w) =>
                        w.id === singleSelectedWall.id ? { ...w, height } : w,
                      ),
                    });
                  }}
                />
              </div>

              <button
                type="button"
                onClick={handleDeleteSelection}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Wall
              </button>
            </>
          ) : totalSelectedCount > 1 ? (
            <>
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-1.5 text-xs font-mono">
                <div className="flex justify-between text-zinc-400">
                  <span>Walls</span>
                  <span className="text-sky-300 font-semibold">
                    {selectedWallIds.length}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>POIs</span>
                  <span className="text-emerald-300 font-semibold">
                    {selectedPoiIds.length}
                  </span>
                </div>
              </div>

              {selectedWallIds.length > 0 && (() => {
                const defaultThick = meta.defaultWallThickness || 0.25;
                const selWallSet = new Set(selectedWallIds);
                const selWalls = meta.walls.filter((w) => selWallSet.has(w.id));
                const customThicks = selWalls.map((w) =>
                  w.thickness != null &&
                  Math.abs(w.thickness - defaultThick) > 1e-4
                    ? w.thickness
                    : null,
                );
                const anyCustomThick = customThicks.some((t) => t !== null);
                const firstThick = customThicks[0] ?? null;
                const allSameCustomThick =
                  firstThick !== null &&
                  customThicks.every(
                    (t) => t !== null && Math.abs(t - firstThick) <= 1e-4,
                  );
                const multiThickPlaceholder = anyCustomThick
                  ? 'Mixed'
                  : `Default (${Number(
                      metersToUnit(defaultThick, activeUnit).toFixed(
                        unitSpec.decimals,
                      ),
                    )})`;
                return (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] text-zinc-400">
                        Set Custom Thickness ({selectedWallIds.length} walls)
                      </label>
                      {anyCustomThick && (
                        <button
                          type="button"
                          onClick={() => {
                            const idSet = new Set(selectedWallIds);
                            commitMetaWithHistory({
                              ...meta,
                              walls: meta.walls.map((w) => {
                                if (!idSet.has(w.id)) return w;
                                const { thickness: _unused, ...rest } = w;
                                return rest;
                              }),
                            });
                          }}
                          className="text-[10px] text-sky-400 hover:text-sky-300 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <ScrubNumberInput
                      value={
                        allSameCustomThick && firstThick !== null
                          ? metersToUnit(firstThick, activeUnit)
                          : null
                      }
                      fallbackValue={metersToUnit(defaultThick, activeUnit)}
                      unit={unitSpec.shortLabel}
                      min={metersToUnit(0.05, activeUnit)}
                      max={metersToUnit(3, activeUnit)}
                      step={unitSpec.step * 0.5}
                      decimals={unitSpec.decimals}
                      placeholder={multiThickPlaceholder}
                      allowEmpty
                      className="w-full py-1.5 px-3"
                      onChange={(val) => {
                        const rawMeters =
                          val !== null
                            ? Math.max(0.05, unitToMeters(val, activeUnit))
                            : undefined;
                        const thickness =
                          rawMeters !== undefined &&
                          Math.abs(rawMeters - defaultThick) > 1e-4
                            ? rawMeters
                            : undefined;
                        const idSet = new Set(selectedWallIds);
                        setMeta((prev) => ({
                          ...prev,
                          walls: prev.walls.map((w) => {
                            if (!idSet.has(w.id)) return w;
                            if (thickness === undefined) {
                              const { thickness: _unused, ...rest } = w;
                              return rest;
                            }
                            return { ...w, thickness };
                          }),
                        }));
                      }}
                      onCommit={(val) => {
                        const rawMeters =
                          val !== null
                            ? Math.max(0.05, unitToMeters(val, activeUnit))
                            : undefined;
                        const thickness =
                          rawMeters !== undefined &&
                          Math.abs(rawMeters - defaultThick) > 1e-4
                            ? rawMeters
                            : undefined;
                        const idSet = new Set(selectedWallIds);
                        commitMetaWithHistory({
                          ...meta,
                          walls: meta.walls.map((w) => {
                            if (!idSet.has(w.id)) return w;
                            if (thickness === undefined) {
                              const { thickness: _unused, ...rest } = w;
                              return rest;
                            }
                            return { ...w, thickness };
                          }),
                        });
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Set Custom Height ({selectedWallIds.length} walls)
                    </label>
                    <ScrubNumberInput
                      value={null}
                      fallbackValue={metersToUnit(meta.wallHeight, activeUnit)}
                      unit={unitSpec.shortLabel}
                      min={metersToUnit(0.5, activeUnit)}
                      max={metersToUnit(30, activeUnit)}
                      step={unitSpec.step}
                      decimals={unitSpec.decimals}
                      placeholder="Mixed / Default"
                      allowEmpty
                      className="w-full py-1.5 px-3"
                      onChange={(val) => {
                        const height =
                          val !== null
                            ? Math.max(0.5, unitToMeters(val, activeUnit))
                            : undefined;
                        const idSet = new Set(selectedWallIds);
                        setMeta((prev) => ({
                          ...prev,
                          walls: prev.walls.map((w) =>
                            idSet.has(w.id) ? { ...w, height } : w,
                          ),
                        }));
                      }}
                      onCommit={(val) => {
                        const height =
                          val !== null
                            ? Math.max(0.5, unitToMeters(val, activeUnit))
                            : undefined;
                        const idSet = new Set(selectedWallIds);
                        commitMetaWithHistory({
                          ...meta,
                          walls: meta.walls.map((w) =>
                            idSet.has(w.id) ? { ...w, height } : w,
                          ),
                        });
                      }}
                    />
                  </div>
                </>
                );
              })()}

              <button
                type="button"
                onClick={handleDeleteSelection}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({totalSelectedCount})
              </button>
            </>
          ) : (
            <>
              <div>
                <div className="text-sm font-semibold text-white">
                  {meta.name}
                </div>
                <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                  levels/{level.relPath}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Pinned POIs ({level.pois.length})
                </div>
                {level.pois.length === 0 ? (
                  <p className="text-xs text-zinc-500">None</p>
                ) : (
                  <div className="space-y-1.5">
                    {level.pois.map((poi) => (
                      <button
                        key={poi.id}
                        type="button"
                        onClick={() => {
                          setSelectedPoiIds([poi.id]);
                          setSelectedWallIds([]);
                          setTool('select');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-zinc-950/70 hover:bg-zinc-800 border border-zinc-800/80 text-left cursor-pointer transition-colors"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: poi.color || '#34d399' }}
                        />
                        <span className="text-xs text-zinc-200 truncate flex-1">
                          {poi.title}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500">
                          {poi.images.length} img
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  <Sparkles className="w-3 h-3 text-sky-400" />
                  3D Sticky Notes ({level.stickies.length})
                </div>
                {level.stickies.length === 0 ? (
                  <p className="text-xs text-zinc-500">None</p>
                ) : (
                  <div className="space-y-1.5">
                    {level.stickies.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedStickyId(s.id);
                          setSelectedPoiIds([]);
                          setSelectedWallIds([]);
                          setTool('select');
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg bg-sky-500/5 hover:bg-sky-500/15 border border-sky-500/20 text-xs text-sky-200 text-left cursor-pointer transition-colors"
                      >
                        <Sparkles className="w-3 h-3 text-sky-300 shrink-0" />
                        <span className="truncate flex-1">{s.title}</span>
                        <span className="text-[10px] font-mono text-sky-400/70">
                          {s.images.length} img
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
