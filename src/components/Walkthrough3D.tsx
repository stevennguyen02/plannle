import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Sparkles,
  MapPin,
  Feather,
  Footprints,
  Zap,
} from 'lucide-react';
import type {
  LoadedLevel,
  PoiData,
  StickyNoteData,
} from '../../shared/types';
import { NoteModal } from './NoteModal';
import { formatLength } from '../utils/units';

interface Walkthrough3DProps {
  level: LoadedLevel;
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

interface TargetHover {
  kind: 'poi' | 'sticky' | 'wall';
  id: string;
  label: string;
  point?: THREE.Vector3;
  normal?: THREE.Vector3;
}

function createFloorGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14151a';
  ctx.fillRect(0, 0, size, size);

  // Subtle subgrid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const p = (i * size) / 4;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Major 1m border
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createPoiFallbackTexture(
  title: string,
  accent: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 640);
  grad.addColorStop(0, '#18181b');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 640);

  // Accent frame
  ctx.strokeStyle = accent || '#34d399';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, 472, 600);

  // Pin badge
  ctx.fillStyle = accent || '#34d399';
  ctx.beginPath();
  ctx.arc(256, 200, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 42px "SF Pro Display", -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POI', 256, 202);

  // Title wrapped
  ctx.fillStyle = '#fafafa';
  ctx.font = 'bold 34px "SF Pro Display", -apple-system, sans-serif';
  const words = title.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 400 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => {
    ctx.fillText(l, 256, 350 + i * 44);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSparkleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.25, 'rgba(186, 230, 253, 0.95)');
  grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.45)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 4-point star flare
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(half, 4);
  ctx.lineTo(half + 5, half - 5);
  ctx.lineTo(size - 4, half);
  ctx.lineTo(half + 5, half + 5);
  ctx.lineTo(half, size - 4);
  ctx.lineTo(half - 5, half + 5);
  ctx.lineTo(4, half);
  ctx.lineTo(half - 5, half - 5);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Walkthrough3D: React.FC<Walkthrough3DProps> = ({
  level,
  onSavePoi,
  onDeletePoi,
  onAttachPoiImages,
  onRemovePoiImage,
  onSaveSticky,
  onDeleteSticky,
  onAttachStickyImages,
  onRemoveStickyImage,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [isLocked, setIsLocked] = useState(false);
  const [hasLockedOnce, setHasLockedOnce] = useState(false);
  const [moveMode, setMoveMode] = useState<'walk' | 'sprint' | 'fly'>('walk');
  const [hoverTarget, setHoverTarget] = useState<TargetHover | null>(null);

  // Active modal item (POI or Sticky)
  const [activeModal, setActiveModal] = useState<{
    kind: 'poi' | 'sticky';
    id: string;
  } | null>(null);

  // Keep fresh refs to props/state for the animation & event loop
  const levelRef = useRef(level);
  levelRef.current = level;
  const activeModalRef = useRef(activeModal);
  activeModalRef.current = activeModal;
  const hoverTargetRef = useRef<TargetHover | null>(null);
  const onSaveStickyRef = useRef(onSaveSticky);
  onSaveStickyRef.current = onSaveSticky;

  // Dynamic scene groups so POIs & Stickies rebuild cleanly when edited without resetting player position
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const poiGroupRef = useRef<THREE.Group | null>(null);
  const stickyGroupRef = useRef<THREE.Group | null>(null);
  const animatedPoisRef = useRef<
    Array<{ mesh: THREE.Object3D; baseY: number; phase: number }>
  >([]);
  const animatedSparklesRef = useRef<
    Array<{
      sprite: THREE.Sprite;
      basePos: THREE.Vector3;
      phase: number;
      speed: number;
    }>
  >([]);

  const rebuildPois = () => {
    const group = poiGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    animatedPoisRef.current = [];

    const loader = new THREE.TextureLoader();

    levelRef.current.pois.forEach((poi, idx) => {
      const container = new THREE.Group();
      container.position.set(poi.x, 0, poi.z);

      // Subtle glowing floor ring marking the exact pin spot
      const ringGeo = new THREE.RingGeometry(0.28, 0.4, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(poi.color || '#34d399'),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      container.add(ring);

      // Vertical tether beam
      const beamGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.75, 8);
      const beamMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(poi.color || '#34d399'),
        transparent: true,
        opacity: 0.35,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 0.38;
      container.add(beam);

      // Floating spinning/swiveling architectural slab
      const slabGeo = new THREE.BoxGeometry(1.15, 1.45, 0.09);
      const sideMat = new THREE.MeshStandardMaterial({
        color: 0x27272a,
        roughness: 0.35,
        metalness: 0.4,
      });

      const fallbackTex = createPoiFallbackTexture(poi.title, poi.color);
      const faceMat = new THREE.MeshStandardMaterial({
        map: fallbackTex,
        roughness: 0.4,
        metalness: 0.08,
      });

      if (poi.imageUrls.length > 0) {
        loader.load(poi.imageUrls[0], (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 8;
          faceMat.map = tex;
          faceMat.needsUpdate = true;
        });
      }

      const materials = [
        sideMat,
        sideMat,
        sideMat,
        sideMat,
        faceMat,
        faceMat,
      ];

      const slab = new THREE.Mesh(slabGeo, materials);
      const baseY = 1.5;
      slab.position.y = baseY;
      slab.castShadow = true;
      slab.userData = {
        plannleKind: 'poi',
        plannleId: poi.id,
        plannleLabel: poi.title,
      };
      container.add(slab);

      group.add(container);
      animatedPoisRef.current.push({
        mesh: slab,
        baseY,
        phase: idx * 1.37,
      });
    });
  };

  const rebuildStickies = () => {
    const group = stickyGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    animatedSparklesRef.current = [];

    const sparkleTex = createSparkleTexture();

    levelRef.current.stickies.forEach((sticky, idx) => {
      const stickyRoot = new THREE.Group();
      const pos = new THREE.Vector3(...sticky.position);
      const normal = new THREE.Vector3(...sticky.normal).normalize();

      // Offset slightly off the wall to prevent z-fighting
      stickyRoot.position.copy(pos).addScaledVector(normal, 0.025);

      // Align local +Z with the wall normal
      const quat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        normal,
      );
      stickyRoot.quaternion.copy(quat);

      // Bright baby-blue sticky note body
      const noteGeo = new THREE.BoxGeometry(0.42, 0.42, 0.018);
      const noteMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.42,
        roughness: 0.35,
        metalness: 0.05,
      });
      const noteMesh = new THREE.Mesh(noteGeo, noteMat);
      noteMesh.userData = {
        plannleKind: 'sticky',
        plannleId: sticky.id,
        plannleLabel: sticky.title,
      };
      stickyRoot.add(noteMesh);

      // Subtle darker baby-blue top tape/strip
      const stripGeo = new THREE.PlaneGeometry(0.42, 0.065);
      const stripMat = new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
      });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 0.175, 0.011);
      stickyRoot.add(strip);

      // Pulsing sparkles orbiting/floating around the sticky note
      const sparkleCount = 9;
      for (let s = 0; s < sparkleCount; s++) {
        const angle = (s / sparkleCount) * Math.PI * 2 + idx;
        const radius = 0.24 + (s % 3) * 0.07;
        const localPos = new THREE.Vector3(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          0.04 + (s % 2) * 0.035,
        );

        const spMat = new THREE.SpriteMaterial({
          map: sparkleTex,
          color: 0xbae6fd,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(spMat);
        sprite.position.copy(localPos);
        sprite.scale.set(0.11, 0.11, 1);
        stickyRoot.add(sprite);

        animatedSparklesRef.current.push({
          sprite,
          basePos: localPos.clone(),
          phase: idx * 2.1 + s * 0.85,
          speed: 2.2 + (s % 3) * 0.65,
        });
      }

      group.add(stickyRoot);
    });
  };

  // Rebuild POI slabs whenever POIs change
  useEffect(() => {
    rebuildPois();
  }, [level.pois]);

  // Rebuild Sticky Notes whenever Stickies change
  useEffect(() => {
    rebuildStickies();
  }, [level.stickies]);

  // Main Three.js setup & game loop
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c0e14');
    scene.fog = new THREE.FogExp2('#0c0e14', 0.018);

    const camera = new THREE.PerspectiveCamera(
      72,
      mount.clientWidth / Math.max(1, mount.clientHeight),
      0.08,
      200,
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    canvasElRef.current = renderer.domElement;
    mount.appendChild(renderer.domElement);

    // Studio default lighting (future Light Studio artifacts will drive this)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e1b2e, 0.85);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    dirLight.position.set(14, 24, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 80;
    const d = 28;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.35);
    fillLight.position.set(-12, 10, -10);
    scene.add(fillLight);

    // Floor plane
    const floorSize = 120;
    const floorTex = createFloorGridTexture();
    floorTex.repeat.set(floorSize / 2, floorSize / 2);
    const floorGeo = new THREE.PlaneGeometry(floorSize, floorSize);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.85,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Extruded walls
    const wallsGroup = new THREE.Group();
    const wallMeshes: THREE.Mesh[] = [];
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      roughness: 0.78,
      metalness: 0.06,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x3f3f46,
      transparent: true,
      opacity: 0.55,
    });

    for (const w of level.meta.walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;

      const h = w.height ?? level.meta.wallHeight ?? 3.4;
      const thick = w.thickness ?? level.meta.defaultWallThickness ?? 0.25;
      const geo = new THREE.BoxGeometry(len, h, thick);
      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.position.set((w.x1 + w.x2) / 2, h / 2, (w.z1 + w.z2) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = {
        plannleKind: 'wall',
        plannleId: w.id,
        plannleLabel: 'Wall',
      };

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        edgeMat,
      );
      mesh.add(edges);

      wallsGroup.add(mesh);
      wallMeshes.push(mesh);
    }
    scene.add(wallsGroup);

    // Dynamic POI & Sticky groups
    const poiGroup = new THREE.Group();
    const stickyGroup = new THREE.Group();
    scene.add(poiGroup);
    scene.add(stickyGroup);
    poiGroupRef.current = poiGroup;
    stickyGroupRef.current = stickyGroup;
    rebuildPois();
    rebuildStickies();

    // Player physics & Minecraft-style controls
    const EYE_HEIGHT = 1.68;
    const WALK_SPEED = 4.8;
    const SPRINT_SPEED = 8.4;
    const FLY_SPEED = 8.5;
    const JUMP_VELOCITY = 6.8;
    const GRAVITY = 19.5;
    const DOUBLE_TAP_MS = 280;

    // Spawn player at custom level spawn point, or center of walls, or (0, EYE_HEIGHT, 2)
    let spawnX = 0;
    let spawnZ = 2;
    if (level.meta.spawnPoint) {
      spawnX = level.meta.spawnPoint.x;
      spawnZ = level.meta.spawnPoint.z;
    } else if (level.meta.walls.length > 0) {
      let sx = 0;
      let sz = 0;
      for (const w of level.meta.walls) {
        sx += w.x1 + w.x2;
        sz += w.z1 + w.z2;
      }
      spawnX = sx / (level.meta.walls.length * 2);
      spawnZ = sz / (level.meta.walls.length * 2);
    }

    const playerPos = new THREE.Vector3(spawnX, EYE_HEIGHT, spawnZ);
    let velY = 0;
    let yaw = 0;
    let pitch = 0;
    let isGrounded = true;
    let isFlying = false;
    let isSprinting = false;

    const keys = new Set<string>();
    let lastWTap = 0;
    let lastSpaceTap = 0;

    const updateModeBadge = () => {
      if (isFlying) setMoveMode('fly');
      else if (isSprinting) setMoveMode('sprint');
      else setMoveMode('walk');
    };

    const raycaster = new THREE.Raycaster();
    const centerNDC = new THREE.Vector2(0, 0);

    const requestLock = () => {
      if (activeModalRef.current) return;
      try {
        const res = renderer.domElement.requestPointerLock?.() as
          | Promise<void>
          | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // ignore pointer lock rejections
      }
    };

    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === renderer.domElement;
      setIsLocked(locked);
      if (locked) {
        setHasLockedOnce(true);
      } else {
        keys.clear();
        isSprinting = false;
        updateModeBadge();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      const sensitivity = 0.0022;
      yaw -= e.movementX * sensitivity;
      pitch -= e.movementY * sensitivity;
      const maxPitch = Math.PI / 2 - 0.04;
      pitch = Math.max(-maxPitch, Math.min(maxPitch, pitch));
    };

    const createStickyAtHover = async () => {
      const target = hoverTargetRef.current;
      if (!target || target.kind !== 'wall' || !target.point || !target.normal) {
        return;
      }
      document.exitPointerLock?.();
      const now = new Date().toISOString();
      const id = `sticky-${Date.now().toString(36)}`;
      const created = await onSaveStickyRef.current({
        id,
        title: `Sticky Note ${levelRef.current.stickies.length + 1}`,
        position: [target.point.x, target.point.y, target.point.z],
        normal: [target.normal.x, target.normal.y, target.normal.z],
        wallId: target.id,
        images: [],
        noteMd: `# Surface Note\n\nDescribe what should go on this wall/surface.\n`,
        createdAt: now,
        updatedAt: now,
      });
      setActiveModal({ kind: 'sticky', id: created.id });
    };

    const interactWithHover = () => {
      const target = hoverTargetRef.current;
      if (!target) return;
      if (target.kind === 'poi' || target.kind === 'sticky') {
        document.exitPointerLock?.();
        setActiveModal({ kind: target.kind, id: target.id });
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (activeModalRef.current) return;
      if (document.pointerLockElement !== renderer.domElement) {
        return;
      }
      if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
        createStickyAtHover();
      } else if (e.button === 0) {
        interactWithHover();
      }
    };

    const handleCanvasClick = () => {
      if (activeModalRef.current) return;
      if (document.pointerLockElement !== renderer.domElement) {
        requestLock();
      }
    };

    // Touch support (1-finger drag to look, tap to interact, 2-finger drag to move)
    let touchLast: { x: number; y: number } | null = null;
    let touchStartPt: { x: number; y: number } | null = null;
    let touchMoved = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (activeModalRef.current) return;
      e.preventDefault();
      if (e.touches.length === 1) {
        touchLast = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        touchStartPt = { ...touchLast };
        touchMoved = false;
      } else if (e.touches.length === 2) {
        touchLast = {
          x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
          y: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        };
        touchMoved = true;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (activeModalRef.current || !touchLast) return;
      e.preventDefault();
      if (e.touches.length === 1) {
        const x = e.touches[0].clientX;
        const y = e.touches[0].clientY;
        const dx = x - touchLast.x;
        const dy = y - touchLast.y;
        touchLast = { x, y };
        if (
          touchStartPt &&
          Math.hypot(x - touchStartPt.x, y - touchStartPt.y) > 8
        ) {
          touchMoved = true;
        }
        yaw -= dx * 0.004;
        pitch = Math.max(
          -Math.PI / 2 + 0.04,
          Math.min(Math.PI / 2 - 0.04, pitch - dy * 0.004),
        );
      } else if (e.touches.length === 2) {
        const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const dx = cx - touchLast.x;
        const dy = cy - touchLast.y;
        touchLast = { x: cx, y: cy };
        const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const rgt = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const nx = playerPos.x + (fwd.x * -dy + rgt.x * dx) * 0.02;
        const nz = playerPos.z + (fwd.z * -dy + rgt.z * dx) * 0.02;
        if (!collidesWithWalls(nx, playerPos.z)) playerPos.x = nx;
        if (!collidesWithWalls(playerPos.x, nz)) playerPos.z = nz;
      }
    };

    const handleTouchEnd = () => {
      if (!touchMoved && !activeModalRef.current) {
        interactWithHover();
      }
      touchLast = null;
      touchStartPt = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeModalRef.current) {
        if (e.key === 'Escape') {
          setActiveModal(null);
          canvasElRef.current?.requestPointerLock?.();
        }
        return;
      }
      if (document.pointerLockElement !== renderer.domElement) return;

      const code = e.code;
      const now = performance.now();

      if (!e.repeat) {
        // Double-tap W (or ArrowUp) to sprint
        if (code === 'KeyW' || code === 'ArrowUp') {
          if (now - lastWTap <= DOUBLE_TAP_MS) {
            isSprinting = true;
            updateModeBadge();
          }
          lastWTap = now;
        }

        // Space: jump or double-tap fast to toggle Fly Mode
        if (code === 'Space') {
          e.preventDefault();
          if (now - lastSpaceTap <= DOUBLE_TAP_MS) {
            isFlying = !isFlying;
            velY = 0;
            updateModeBadge();
            lastSpaceTap = 0;
          } else {
            lastSpaceTap = now;
            if (!isFlying && isGrounded) {
              velY = JUMP_VELOCITY;
              isGrounded = false;
            }
          }
        }

        if (code === 'KeyE') {
          interactWithHover();
        }
        if (code === 'KeyN') {
          createStickyAtHover();
        }
      }

      keys.add(code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      keys.delete(code);
      if (code === 'KeyW' || code === 'ArrowUp') {
        if (isSprinting) {
          isSprinting = false;
          updateModeBadge();
        }
      }
    };

    const handleContextMenu = (e: MouseEvent) => e.preventDefault();

    const handleResize = () => {
      if (!mount) return;
      camera.aspect = mount.clientWidth / Math.max(1, mount.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);
    renderer.domElement.addEventListener('mousedown', handleMouseDown);
    renderer.domElement.addEventListener('click', handleCanvasClick);
    renderer.domElement.addEventListener('contextmenu', handleContextMenu);
    renderer.domElement.addEventListener('touchstart', handleTouchStart, {
      passive: false,
    });
    renderer.domElement.addEventListener('touchmove', handleTouchMove, {
      passive: false,
    });
    renderer.domElement.addEventListener('touchend', handleTouchEnd);

    // Wall collision helper (circle vs 2D wall segments)
    const collidesWithWalls = (nx: number, nz: number): boolean => {
      const radius = 0.34;
      for (const w of levelRef.current.meta.walls) {
        const dx = w.x2 - w.x1;
        const dz = w.z2 - w.z1;
        const lenSq = dx * dx + dz * dz;
        if (lenSq === 0) continue;
        const t = Math.max(
          0,
          Math.min(1, ((nx - w.x1) * dx + (nz - w.z1) * dz) / lenSq),
        );
        const cx = w.x1 + t * dx;
        const cz = w.z1 + t * dz;
        const minDist =
          radius +
          (w.thickness ?? levelRef.current.meta.defaultWallThickness ?? 0.25) /
            2;
        if (Math.hypot(nx - cx, nz - cz) < minDist) {
          return true;
        }
      }
      return false;
    };

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      // Animate POI slabs: slow spin + gentle swivel + bob
      for (const item of animatedPoisRef.current) {
        item.mesh.rotation.y = elapsed * 0.48 + item.phase;
        item.mesh.rotation.x = Math.sin(elapsed * 0.85 + item.phase) * 0.075;
        item.mesh.rotation.z = Math.cos(elapsed * 0.65 + item.phase) * 0.055;
        item.mesh.position.y =
          item.baseY + Math.sin(elapsed * 1.15 + item.phase) * 0.07;
      }

      // Animate Sticky Note pulsing sparkles
      for (const sp of animatedSparklesRef.current) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * sp.speed + sp.phase);
        const s = 0.055 + pulse * 0.085;
        sp.sprite.scale.set(s, s, 1);
        (sp.sprite.material as THREE.SpriteMaterial).opacity =
          0.25 + pulse * 0.75;
        sp.sprite.position.z =
          sp.basePos.z + Math.sin(elapsed * 1.7 + sp.phase) * 0.018;
      }

      // Movement when pointer locked
      if (document.pointerLockElement === renderer.domElement) {
        const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const move = new THREE.Vector3();

        if (keys.has('KeyW') || keys.has('ArrowUp')) move.add(forward);
        if (keys.has('KeyS') || keys.has('ArrowDown')) move.sub(forward);
        if (keys.has('KeyD') || keys.has('ArrowRight')) move.add(right);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) move.sub(right);

        if (move.lengthSq() > 0) {
          move.normalize();
          const speed = isFlying
            ? isSprinting
              ? FLY_SPEED * 1.45
              : FLY_SPEED
            : isSprinting
              ? SPRINT_SPEED
              : WALK_SPEED;

          const stepX = move.x * speed * dt;
          const stepZ = move.z * speed * dt;

          if (isFlying) {
            playerPos.x += stepX;
            playerPos.z += stepZ;
          } else {
            if (!collidesWithWalls(playerPos.x + stepX, playerPos.z)) {
              playerPos.x += stepX;
            }
            if (!collidesWithWalls(playerPos.x, playerPos.z + stepZ)) {
              playerPos.z += stepZ;
            }
          }
        }

        if (isFlying) {
          let vert = 0;
          if (keys.has('Space')) vert += 1;
          if (keys.has('ShiftLeft') || keys.has('ShiftRight')) vert -= 1;
          playerPos.y = Math.max(
            EYE_HEIGHT * 0.5,
            playerPos.y + vert * 5.8 * dt,
          );
          isGrounded = false;
        } else {
          velY -= GRAVITY * dt;
          playerPos.y += velY * dt;
          if (playerPos.y <= EYE_HEIGHT) {
            playerPos.y = EYE_HEIGHT;
            velY = 0;
            isGrounded = true;
          }
        }
      }

      // Smooth sprint FOV boost
      const targetFov = isSprinting ? 80 : 72;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
        camera.updateProjectionMatrix();
      }

      camera.position.copy(playerPos);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;

      // Center crosshair raycast for POIs, Stickies, and Walls
      raycaster.setFromCamera(centerNDC, camera);
      const interactables: THREE.Object3D[] = [];
      poiGroup.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData?.plannleKind === 'poi') {
          interactables.push(o);
        }
      });
      stickyGroup.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData?.plannleKind === 'sticky') {
          interactables.push(o);
        }
      });

      const hits = raycaster.intersectObjects(
        [...interactables, ...wallMeshes],
        false,
      );

      let nextHover: TargetHover | null = null;
      if (hits.length > 0 && hits[0].distance <= 9) {
        const hit = hits[0];
        const kind = hit.object.userData?.plannleKind as
          | 'poi'
          | 'sticky'
          | 'wall'
          | undefined;
        if (kind === 'poi' || kind === 'sticky') {
          nextHover = {
            kind,
            id: hit.object.userData.plannleId,
            label: hit.object.userData.plannleLabel,
          };
        } else if (kind === 'wall' && hit.face) {
          const worldNormal = hit.face.normal
            .clone()
            .transformDirection(hit.object.matrixWorld)
            .normalize();
          // Ensure non-floor surface (avoid horizontal top/bottom caps)
          if (Math.abs(worldNormal.y) < 0.85) {
            nextHover = {
              kind: 'wall',
              id: hit.object.userData.plannleId,
              label: 'Wall Surface',
              point: hit.point.clone(),
              normal: worldNormal,
            };
          }
        }
      }

      const prev = hoverTargetRef.current;
      hoverTargetRef.current = nextHover;
      if (
        prev?.kind !== nextHover?.kind ||
        prev?.id !== nextHover?.id ||
        prev?.label !== nextHover?.label
      ) {
        setHoverTarget(nextHover);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      document.exitPointerLock?.();
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('mousedown', handleMouseDown);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
      renderer.domElement.removeEventListener('touchstart', handleTouchStart);
      renderer.domElement.removeEventListener('touchmove', handleTouchMove);
      renderer.domElement.removeEventListener('touchend', handleTouchEnd);
      renderer.dispose();
      canvasElRef.current = null;
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [
    level.relPath,
    level.meta.walls,
    level.meta.wallHeight,
    level.meta.defaultWallThickness,
    level.meta.spawnPoint?.x,
    level.meta.spawnPoint?.z,
  ]);

  const closeModalAndResume = () => {
    setActiveModal(null);
    canvasElRef.current?.requestPointerLock?.();
  };

  // Resolve active modal entity
  const activePoi =
    activeModal?.kind === 'poi'
      ? level.pois.find((p) => p.id === activeModal.id) ?? null
      : null;
  const activeSticky =
    activeModal?.kind === 'sticky'
      ? level.stickies.find((s) => s.id === activeModal.id) ?? null
      : null;

  return (
    <div className="flex-1 relative overflow-hidden bg-zinc-950">
      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Centered White Dot Crosshair */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
        <div
          className={`rounded-full bg-white transition-transform duration-100 shadow-[0_0_6px_rgba(0,0,0,0.95)] ${
            hoverTarget?.kind === 'poi' || hoverTarget?.kind === 'sticky'
              ? 'w-2 h-2 scale-125 ring-2 ring-sky-400/80'
              : 'w-1.5 h-1.5'
          }`}
        />
      </div>

      {/* Minimal Top HUD */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between z-20">
        <div className="px-2.5 py-1 rounded-lg bg-zinc-900/75 border border-zinc-800/80 text-xs font-medium text-zinc-200 backdrop-blur">
          {level.meta.name}
        </div>

        {/* Movement Mode Pill */}
        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold backdrop-blur ${
            moveMode === 'fly'
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              : moveMode === 'sprint'
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-zinc-900/75 border-zinc-800/80 text-zinc-300'
          }`}
        >
          {moveMode === 'fly' ? (
            <Feather className="w-3 h-3" />
          ) : moveMode === 'sprint' ? (
            <Zap className="w-3 h-3" />
          ) : (
            <Footprints className="w-3 h-3" />
          )}
          {moveMode.toUpperCase()}
        </div>
      </div>

      {/* Minimal Target Prompt (POI / Sticky only) */}
      {isLocked &&
        hoverTarget &&
        (hoverTarget.kind === 'poi' || hoverTarget.kind === 'sticky') &&
        !activeModal && (
          <div className="pointer-events-none absolute bottom-10 inset-x-0 flex justify-center z-20">
            {hoverTarget.kind === 'poi' && (
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-zinc-900/90 border border-emerald-400/40 text-xs text-zinc-100 shadow-xl backdrop-blur">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-medium">{hoverTarget.label}</span>
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-emerald-300 font-mono text-[10px]">
                  E
                </kbd>
              </div>
            )}

            {hoverTarget.kind === 'sticky' && (
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-zinc-900/90 border border-sky-400/50 text-xs text-zinc-100 shadow-xl backdrop-blur">
                <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                <span className="font-medium">{hoverTarget.label}</span>
                <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-sky-300 font-mono text-[10px]">
                  E
                </kbd>
              </div>
            )}
          </div>
        )}

      {/* Initial-entry Click-to-Explore pill (shown once on entering 3D, never again) */}
      {!hasLockedOnce && !isLocked && !activeModal && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
          <div className="px-4 py-2 rounded-xl bg-zinc-950/75 border border-zinc-800 text-xs font-medium text-zinc-200 backdrop-blur-md shadow-xl">
            Click to explore
          </div>
        </div>
      )}

      {/* POI Inspector Modal */}
      {activePoi && (
        <NoteModal
          kind="poi"
          title={activePoi.title}
          subtitle={`POI · (${formatLength(activePoi.x, level.meta.unit)}, ${formatLength(activePoi.z, level.meta.unit)}) · pois/${activePoi.id}/note.md`}
          noteMd={activePoi.noteMd}
          images={activePoi.images}
          imageUrls={activePoi.imageUrls}
          onSave={async (title, noteMd) => {
            await onSavePoi({
              id: activePoi.id,
              title,
              x: activePoi.x,
              z: activePoi.z,
              color: activePoi.color,
              images: activePoi.images,
              noteMd,
              createdAt: activePoi.createdAt,
              updatedAt: new Date().toISOString(),
            });
          }}
          onAttachImages={() => onAttachPoiImages(activePoi.id)}
          onRemoveImage={(fname) => onRemovePoiImage(activePoi.id, fname)}
          onDelete={async () => {
            const id = activePoi.id;
            closeModalAndResume();
            await onDeletePoi(id);
          }}
          onClose={closeModalAndResume}
        />
      )}

      {/* Sticky Note Modal */}
      {activeSticky && (
        <NoteModal
          kind="sticky"
          title={activeSticky.title}
          subtitle={`Sticky Note · (${activeSticky.position.map((v) => formatLength(v, level.meta.unit)).join(', ')}) · stickies/${activeSticky.id}/note.md`}
          noteMd={activeSticky.noteMd}
          images={activeSticky.images}
          imageUrls={activeSticky.imageUrls}
          onSave={async (title, noteMd) => {
            await onSaveSticky({
              id: activeSticky.id,
              title,
              position: activeSticky.position,
              normal: activeSticky.normal,
              wallId: activeSticky.wallId,
              images: activeSticky.images,
              noteMd,
              createdAt: activeSticky.createdAt,
              updatedAt: new Date().toISOString(),
            });
          }}
          onAttachImages={() => onAttachStickyImages(activeSticky.id)}
          onRemoveImage={(fname) => onRemoveStickyImage(activeSticky.id, fname)}
          onDelete={async () => {
            const id = activeSticky.id;
            closeModalAndResume();
            await onDeleteSticky(id);
          }}
          onClose={closeModalAndResume}
        />
      )}
    </div>
  );
};
