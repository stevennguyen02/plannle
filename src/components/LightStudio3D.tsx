import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  Lightbulb,
  Flashlight,
  Square,
  Minus,
  Circle,
  Sun,
  Contrast,
  Plus,
  ChevronDown,
  SlidersHorizontal,
  Trash2,
  ClipboardCheck,
  Rotate3D,
  Layers,
  Box,
} from 'lucide-react';
import type {
  LevelTreeNode,
  LightArtifact,
  LightConfig,
  LightKind,
  LightRoomSettings,
  LoadedLevel,
  PlacedLight,
} from '../../shared/types';
import {
  LIGHT_HOTBAR_BY_KIND,
  LIGHT_HOTBAR_ITEMS,
  createPlacedLight,
} from '../utils/lightPresets';
import { LightInspectorPanel, RoomSettingsPanel } from './LightInspectorPanel';

let rectAreaUniformsInitialized = false;
function ensureRectAreaUniforms() {
  if (!rectAreaUniformsInitialized) {
    RectAreaLightUniformsLib.init();
    rectAreaUniformsInitialized = true;
  }
}

const ROOM_HALF_W = 8; // 16m wide
const ROOM_HALF_D = 8; // 16m deep
const ROOM_H = 7; // 7m tall

const LIGHT_ICONS: Record<LightKind, React.FC<{ className?: string }>> = {
  point: Lightbulb,
  spot: Flashlight,
  area: Square,
  tube: Minus,
  orb: Circle,
  directional: Sun,
  hemisphere: Contrast,
};

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

function buildLightGroup(light: PlacedLight, isGhost = false): THREE.Group {
  const group = new THREE.Group();
  group.position.set(light.position[0], light.position[1], light.position[2]);
  group.rotation.set(
    light.rotation[0],
    light.rotation[1],
    light.rotation[2],
    'YXZ',
  );

  const color = new THREE.Color(light.color || '#ffffff');
  const groundColor = new THREE.Color(light.groundColor || '#3f3a36');
  const effectiveIntensity = light.enabled ? light.intensity : 0;
  const castShadow = !isGhost && light.enabled && light.castShadow;

  const tagPickable = (obj: THREE.Object3D) => {
    if (!isGhost) {
      obj.userData.plannleLightId = light.id;
      obj.userData.plannleLightName = light.name;
    }
  };

  // 1. Actual Three.js Light
  if (light.kind === 'point' || light.kind === 'orb') {
    const pt = new THREE.PointLight(
      color,
      effectiveIntensity,
      light.distance,
      light.decay,
    );
    pt.castShadow = castShadow;
    if (castShadow) {
      pt.shadow.mapSize.set(1024, 1024);
      pt.shadow.bias = light.shadowBias;
      pt.shadow.radius = light.shadowRadius;
    }
    group.add(pt);
  } else if (light.kind === 'spot') {
    const spot = new THREE.SpotLight(
      color,
      effectiveIntensity,
      light.distance,
      THREE.MathUtils.degToRad(Math.max(4, Math.min(85, light.angle))),
      light.penumbra,
      light.decay,
    );
    spot.castShadow = castShadow;
    if (castShadow) {
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.bias = light.shadowBias;
      spot.shadow.radius = light.shadowRadius;
    }
    const target = new THREE.Object3D();
    target.position.set(0, 0, -2);
    group.add(target);
    spot.target = target;
    group.add(spot);
  } else if (light.kind === 'area' || light.kind === 'tube') {
    ensureRectAreaUniforms();
    const w = Math.max(0.1, light.width);
    const h = Math.max(0.05, light.height);
    const area = new THREE.RectAreaLight(color, effectiveIntensity, w, h);
    group.add(area);
  } else if (light.kind === 'directional') {
    const dir = new THREE.DirectionalLight(color, effectiveIntensity);
    dir.castShadow = castShadow;
    if (castShadow) {
      dir.shadow.mapSize.set(2048, 2048);
      dir.shadow.camera.near = 0.5;
      dir.shadow.camera.far = 30;
      const d = 10;
      dir.shadow.camera.left = -d;
      dir.shadow.camera.right = d;
      dir.shadow.camera.top = d;
      dir.shadow.camera.bottom = -d;
      dir.shadow.bias = light.shadowBias;
      dir.shadow.radius = light.shadowRadius;
    }
    const target = new THREE.Object3D();
    target.position.set(0, 0, -3);
    group.add(target);
    dir.target = target;
    group.add(dir);
  } else if (light.kind === 'hemisphere') {
    const hemi = new THREE.HemisphereLight(
      color,
      groundColor,
      effectiveIntensity,
    );
    group.add(hemi);
  }

  // 2. Visible 3D Fixture / Mesh Light Geometry
  const showVis = isGhost || light.showFixture;
  const ghostOpacity = isGhost ? 0.65 : 1.0;

  if (showVis) {
    if (light.kind === 'point') {
      const bulbMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: light.enabled ? 2.4 : 0.15,
        roughness: 0.2,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 18, 18), bulbMat);
      tagPickable(bulb);
      group.add(bulb);

      const cage = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.24, 0)),
        new THREE.LineBasicMaterial({
          color: isGhost ? 0x38bdf8 : color,
          transparent: true,
          opacity: isGhost ? 0.85 : 0.45,
        }),
      );
      group.add(cage);
    } else if (light.kind === 'spot') {
      const housingMat = new THREE.MeshStandardMaterial({
        color: 0x27272a,
        roughness: 0.5,
        metalness: 0.6,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      const housing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.18, 0.34, 20),
        housingMat,
      );
      housing.rotation.x = Math.PI / 2;
      tagPickable(housing);
      group.add(housing);

      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.16, 20),
        new THREE.MeshBasicMaterial({
          color: light.enabled ? color : 0x3f3f46,
          side: THREE.DoubleSide,
          transparent: isGhost,
          opacity: ghostOpacity,
        }),
      );
      lens.position.set(0, 0, -0.175);
      tagPickable(lens);
      group.add(lens);

      // Subtle directional beam cone wireframe
      const coneLen = isGhost ? 1.6 : 0.9;
      const coneRad =
        Math.tan(THREE.MathUtils.degToRad(Math.min(70, light.angle))) * coneLen;
      const coneGeo = new THREE.ConeGeometry(coneRad, coneLen, 16, 1, true);
      const coneWire = new THREE.LineSegments(
        new THREE.EdgesGeometry(coneGeo),
        new THREE.LineBasicMaterial({
          color: isGhost ? 0x38bdf8 : color,
          transparent: true,
          opacity: isGhost ? 0.65 : 0.25,
        }),
      );
      coneWire.rotation.x = Math.PI / 2;
      coneWire.position.set(0, 0, -coneLen / 2 - 0.17);
      group.add(coneWire);
    } else if (light.kind === 'area') {
      const w = Math.max(0.1, light.width);
      const h = Math.max(0.05, light.height);
      // Emissive front face (facing -Z, matching RectAreaLight emission)
      const faceMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: light.enabled ? light.emissiveIntensity : 0.1,
        roughness: 0.25,
        metalness: 0.05,
        side: THREE.FrontSide,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
      front.rotation.y = Math.PI; // face -Z
      tagPickable(front);
      group.add(front);

      // Matte dark softbox backing
      const backMat = new THREE.MeshStandardMaterial({
        color: 0x18181b,
        roughness: 0.75,
        metalness: 0.3,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.06), backMat);
      back.position.set(0, 0, 0.035);
      tagPickable(back);
      group.add(back);

      if (isGhost) {
        const arrow = new THREE.ArrowHelper(
          new THREE.Vector3(0, 0, -1),
          new THREE.Vector3(0, 0, 0),
          0.9,
          0x38bdf8,
          0.22,
          0.14,
        );
        group.add(arrow);
      }
    } else if (light.kind === 'tube') {
      const len = Math.max(0.2, light.width);
      const rad = Math.max(0.025, light.height / 2);
      const tubeMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: light.enabled ? light.emissiveIntensity : 0.1,
        roughness: 0.18,
        metalness: 0.05,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(rad, rad, len, 20),
        tubeMat,
      );
      tube.rotation.z = Math.PI / 2;
      tagPickable(tube);
      group.add(tube);

      const capMat = new THREE.MeshStandardMaterial({
        color: 0x27272a,
        roughness: 0.5,
        metalness: 0.7,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      for (const side of [-1, 1]) {
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(rad * 1.15, rad * 1.15, 0.06, 16),
          capMat,
        );
        cap.rotation.z = Math.PI / 2;
        cap.position.set(side * (len / 2 + 0.03), 0, 0);
        tagPickable(cap);
        group.add(cap);
      }

      if (isGhost) {
        const arrow = new THREE.ArrowHelper(
          new THREE.Vector3(0, 0, -1),
          new THREE.Vector3(0, 0, 0),
          0.75,
          0x38bdf8,
          0.2,
          0.12,
        );
        group.add(arrow);
      }
    } else if (light.kind === 'orb') {
      const r = Math.max(0.06, light.radius);
      const orbMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: light.enabled ? light.emissiveIntensity : 0.1,
        roughness: 0.15,
        metalness: 0.05,
        transparent: isGhost,
        opacity: ghostOpacity,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 28), orbMat);
      tagPickable(orb);
      group.add(orb);
    } else if (light.kind === 'directional') {
      const sunRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.035, 12, 28),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: light.enabled ? 2.0 : 0.15,
          transparent: isGhost,
          opacity: ghostOpacity,
        }),
      );
      tagPickable(sunRing);
      group.add(sunRing);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 16, 16),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: light.enabled ? 2.4 : 0.15,
          transparent: isGhost,
          opacity: ghostOpacity,
        }),
      );
      tagPickable(core);
      group.add(core);

      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, 0, -1),
        new THREE.Vector3(0, 0, 0),
        1.1,
        isGhost ? 0x38bdf8 : color.getHex(),
        0.26,
        0.16,
      );
      group.add(arrow);
    } else if (light.kind === 'hemisphere') {
      const topDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: light.enabled ? 1.5 : 0.15,
          transparent: isGhost,
          opacity: ghostOpacity,
        }),
      );
      tagPickable(topDome);
      group.add(topDome);

      const botDome = new THREE.Mesh(
        new THREE.SphereGeometry(
          0.2,
          20,
          12,
          0,
          Math.PI * 2,
          Math.PI / 2,
          Math.PI / 2,
        ),
        new THREE.MeshStandardMaterial({
          color: groundColor,
          emissive: groundColor,
          emissiveIntensity: light.enabled ? 0.6 : 0.1,
          transparent: isGhost,
          opacity: ghostOpacity,
        }),
      );
      tagPickable(botDome);
      group.add(botDome);
    }
  } else if (!isGhost) {
    // Hidden fixture: tiny subtle marker so user can still aim & inspect
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 10, 10),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.3,
      }),
    );
    tagPickable(dot);
    group.add(dot);
  }

  // Invisible generous raycast hitbox for placed lights so aiming is effortless
  if (!isGhost) {
    const hitRadius =
      light.kind === 'orb'
        ? Math.max(0.28, light.radius + 0.08)
        : light.kind === 'area' || light.kind === 'tube'
          ? 0.25
          : 0.3;
    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(hitRadius, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    tagPickable(hitMesh);
    group.add(hitMesh);
  }

  return group;
}

interface FlatLevelOption {
  relPath: string;
  label: string;
}

function flattenLevelTree(
  nodes: LevelTreeNode[],
  prefix = '',
): FlatLevelOption[] {
  const out: FlatLevelOption[] = [];
  for (const n of nodes) {
    const label = prefix ? `${prefix} / ${n.name}` : n.name;
    if (n.hasLevelData) {
      out.push({ relPath: n.relPath, label });
    }
    if (n.children.length > 0) {
      out.push(...flattenLevelTree(n.children, label));
    }
  }
  return out;
}

interface LightStudio3DProps {
  levelTree: LevelTreeNode[];
}

export const LightStudio3D: React.FC<LightStudio3DProps> = ({ levelTree }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const roomMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const levelMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const roomBoxRef = useRef<THREE.Mesh | null>(null);
  const levelBackdropGroupRef = useRef<THREE.Group | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const refPropsGroupRef = useRef<THREE.Group | null>(null);
  const lightsGroupRef = useRef<THREE.Group | null>(null);
  const ghostGroupRef = useRef<THREE.Group | null>(null);
  const pendingPlayerTeleportRef = useRef<THREE.Vector3 | null>(null);

  const flatLevels = flattenLevelTree(levelTree);

  // Light Artifact management
  const [artifacts, setArtifacts] = useState<LightArtifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<LightArtifact | null>(
    null,
  );
  const [artifactMenuOpen, setArtifactMenuOpen] = useState(false);
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const [newArtifactName, setNewArtifactName] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);
  const [backdropLevel, setBackdropLevel] = useState<LoadedLevel | null>(null);

  // Hotbar & placement state
  const [activeKind, setActiveKind] = useState<LightKind | null>('point');
  const [placeDist, setPlaceDist] = useState(4.0);
  const [isRotateMode, setIsRotateMode] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [hasLockedOnce, setHasLockedOnce] = useState(false);
  const [isFlying, setIsFlying] = useState(false);
  const [aimedLight, setAimedLight] = useState<{
    id: string;
    name: string;
  } | null>(null);

  // Inspector & Room Settings state
  const [inspectedLightId, setInspectedLightId] = useState<string | null>(null);
  const [originalLightSnapshot, setOriginalLightSnapshot] =
    useState<PlacedLight | null>(null);
  const [roomPanelOpen, setRoomPanelOpen] = useState(false);

  // Copy / Paste Light Config clipboard
  const [copiedConfig, setCopiedConfig] = useState<LightConfig | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [useCopiedOnPlace, setUseCopiedOnPlace] = useState(false);

  // Refs synced with latest state for 3D loop
  const activeArtifactRef = useRef<LightArtifact | null>(activeArtifact);
  activeArtifactRef.current = activeArtifact;
  const activeKindRef = useRef<LightKind | null>(activeKind);
  activeKindRef.current = activeKind;
  const placeDistRef = useRef(placeDist);
  placeDistRef.current = placeDist;
  const rotateModeRef = useRef(isRotateMode);
  rotateModeRef.current = isRotateMode;
  const inspectedLightIdRef = useRef<string | null>(inspectedLightId);
  inspectedLightIdRef.current = inspectedLightId;
  const roomPanelOpenRef = useRef(roomPanelOpen);
  roomPanelOpenRef.current = roomPanelOpen;
  const aimedLightRef = useRef<{ id: string; name: string } | null>(aimedLight);
  aimedLightRef.current = aimedLight;
  const copiedConfigRef = useRef<LightConfig | null>(copiedConfig);
  copiedConfigRef.current = copiedConfig;
  const useCopiedOnPlaceRef = useRef(useCopiedOnPlace);
  useCopiedOnPlaceRef.current = useCopiedOnPlace;
  const backdropLevelRef = useRef<LoadedLevel | null>(backdropLevel);
  backdropLevelRef.current = backdropLevel;

  // Ghost live transform refs
  const ghostPosRef = useRef(new THREE.Vector3(0, 2.2, -2));
  const ghostRotRef = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  // Load light artifacts on mount (auto-create first studio if empty so user is immediately in 3D)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await window.plannle.listLightArtifacts();
      if (cancelled) return;
      if (list.length === 0) {
        const starter = await window.plannle.createLightArtifact('Studio 1');
        if (cancelled) return;
        setArtifacts([starter]);
        setActiveArtifact(starter);
      } else {
        setArtifacts(list);
        setActiveArtifact(list[0]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistArtifact = useCallback(async (next: LightArtifact) => {
    setActiveArtifact(next);
    setArtifacts((prev) => prev.map((a) => (a.id === next.id ? next : a)));
    const saved = await window.plannle.saveLightArtifact(next);
    setActiveArtifact((curr) => (curr && curr.id === saved.id ? saved : curr));
    setArtifacts((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
  }, []);

  const handleCreateArtifact = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const name = newArtifactName.trim() || `Studio ${artifacts.length + 1}`;
    const created = await window.plannle.createLightArtifact(name);
    setArtifacts((prev) => [...prev, created]);
    setActiveArtifact(created);
    setInspectedLightId(null);
    setOriginalLightSnapshot(null);
    setNewArtifactName('');
    setCreatingNew(false);
    setArtifactMenuOpen(false);
  };

  const handleDeleteArtifact = async (id: string) => {
    await window.plannle.deleteLightArtifact(id);
    const remaining = artifacts.filter((a) => a.id !== id);
    if (remaining.length === 0) {
      const fresh = await window.plannle.createLightArtifact('Studio 1');
      setArtifacts([fresh]);
      setActiveArtifact(fresh);
    } else {
      setArtifacts(remaining);
      if (activeArtifact?.id === id) {
        setActiveArtifact(remaining[0]);
      }
    }
    setInspectedLightId(null);
    setOriginalLightSnapshot(null);
  };

  const openInspector = useCallback((lightId: string) => {
    const art = activeArtifactRef.current;
    if (!art) return;
    const found = art.lights.find((l) => l.id === lightId);
    if (!found) return;
    document.exitPointerLock?.();
    setRoomPanelOpen(false);
    setIsRotateMode(false);
    setOriginalLightSnapshot({ ...found, position: [...found.position], rotation: [...found.rotation] });
    setInspectedLightId(lightId);
  }, []);

  const openInspectorRef = useRef(openInspector);
  openInspectorRef.current = openInspector;

  const confirmPlacement = useCallback(() => {
    const art = activeArtifactRef.current;
    const kind = activeKindRef.current;
    if (!art || !kind) return;

    const p = ghostPosRef.current;
    const r = ghostRotRef.current;
    const configToApply =
      useCopiedOnPlaceRef.current && copiedConfigRef.current
        ? copiedConfigRef.current
        : null;

    const placed = createPlacedLight(
      kind,
      [p.x, p.y, p.z],
      [r.x, r.y, r.z],
      art.lights.length,
      configToApply,
    );
    setIsRotateMode(false);
    persistArtifact({
      ...art,
      lights: [...art.lights, placed],
    });
  }, [persistArtifact]);

  const confirmPlacementRef = useRef(confirmPlacement);
  confirmPlacementRef.current = confirmPlacement;

  // Rebuild placed lights whenever activeArtifact.lights changes
  const rebuildLights = useCallback(() => {
    const group = lightsGroupRef.current;
    const art = activeArtifactRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject3D(child);
    }

    if (!art) return;
    for (const light of art.lights) {
      const node = buildLightGroup(light, false);
      group.add(node);
    }
  }, []);

  useEffect(() => {
    rebuildLights();
  }, [activeArtifact?.id, activeArtifact?.lights, rebuildLights]);

  // Rebuild ghost whenever activeKind or copiedConfig/useCopiedOnPlace changes
  const rebuildGhost = useCallback(() => {
    const host = ghostGroupRef.current;
    if (!host) return;
    while (host.children.length > 0) {
      const child = host.children[0];
      host.remove(child);
      disposeObject3D(child);
    }

    const kind = activeKindRef.current;
    if (!kind) return;

    const preview = createPlacedLight(
      kind,
      [0, 0, 0],
      [0, 0, 0],
      0,
      useCopiedOnPlaceRef.current && copiedConfigRef.current
        ? copiedConfigRef.current
        : null,
    );
    const ghostNode = buildLightGroup(preview, true);
    host.add(ghostNode);
  }, []);

  useEffect(() => {
    rebuildGhost();
  }, [activeKind, copiedConfig, useCopiedOnPlace, rebuildGhost]);

  // Load linked level whenever activeArtifact.levelRelPath changes
  useEffect(() => {
    const relPath = activeArtifact?.levelRelPath ?? null;
    if (!relPath) {
      setBackdropLevel(null);
      pendingPlayerTeleportRef.current = new THREE.Vector3(0, 1.68, 4.6);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const loaded = await window.plannle.loadLevel(relPath);
        if (cancelled) return;
        setBackdropLevel(loaded);
        if (loaded.meta.spawnPoint) {
          pendingPlayerTeleportRef.current = new THREE.Vector3(
            loaded.meta.spawnPoint.x,
            1.68,
            loaded.meta.spawnPoint.z,
          );
        } else if (loaded.meta.walls.length > 0) {
          let minX = Infinity;
          let maxX = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          for (const w of loaded.meta.walls) {
            minX = Math.min(minX, w.x1, w.x2);
            maxX = Math.max(maxX, w.x1, w.x2);
            minZ = Math.min(minZ, w.z1, w.z2);
            maxZ = Math.max(maxZ, w.z1, w.z2);
          }
          pendingPlayerTeleportRef.current = new THREE.Vector3(
            (minX + maxX) / 2,
            1.68,
            (minZ + maxZ) / 2,
          );
        } else {
          pendingPlayerTeleportRef.current = new THREE.Vector3(0, 1.68, 4.6);
        }
      } catch {
        if (!cancelled) setBackdropLevel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeArtifact?.id, activeArtifact?.levelRelPath]);

  // Rebuild neutral-material level backdrop geometry whenever backdropLevel or showCeiling changes
  const rebuildLevelBackdrop = useCallback(() => {
    const group = levelBackdropGroupRef.current;
    const roomBox = roomBoxRef.current;
    const levelMat = levelMatRef.current;
    if (!group || !roomBox || !levelMat) return;

    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      // Dispose only per-mesh geometries (levelMat is shared)
      child.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }

    const lvl = backdropLevelRef.current;
    if (!lvl) {
      roomBox.visible = true;
      return;
    }

    roomBox.visible = false;

    // Neutral matte studio floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), levelMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Level walls rendered with the exact same neutral matte lighting material
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const defaultH = lvl.meta.wallHeight || 3.4;
    const defaultT = lvl.meta.defaultWallThickness || 0.25;

    for (const w of lvl.meta.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      maxX = Math.max(maxX, w.x1, w.x2);
      minZ = Math.min(minZ, w.z1, w.z2);
      maxZ = Math.max(maxZ, w.z1, w.z2);

      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;

      const h = w.height ?? defaultH;
      const thick = w.thickness ?? defaultT;
      const geo = new THREE.BoxGeometry(len, h, thick);
      const mesh = new THREE.Mesh(geo, levelMat);
      mesh.position.set((w.x1 + w.x2) / 2, h / 2, (w.z1 + w.z2) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Optional neutral matte ceiling matching the level's default wall height
    const showCeiling = activeArtifactRef.current?.room.showCeiling !== false;
    if (showCeiling) {
      const pad = 1.5;
      const cx = Number.isFinite(minX) ? (minX + maxX) / 2 : 0;
      const cz = Number.isFinite(minZ) ? (minZ + maxZ) / 2 : 0;
      const cw = Number.isFinite(minX) ? Math.max(12, maxX - minX + pad * 2) : 20;
      const cd = Number.isFinite(minZ) ? Math.max(12, maxZ - minZ + pad * 2) : 20;
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), levelMat);
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(cx, defaultH, cz);
      ceiling.castShadow = true;
      ceiling.receiveShadow = true;
      group.add(ceiling);
    }
  }, []);

  useEffect(() => {
    rebuildLevelBackdrop();
  }, [backdropLevel, activeArtifact?.room.showCeiling, rebuildLevelBackdrop]);

  // Sync Room settings (backdrop color, ambient fill, exposure, reference props)
  useEffect(() => {
    const room = activeArtifact?.room;
    if (!room) return;
    if (roomMatRef.current) {
      roomMatRef.current.color.set(room.backdropColor || '#7a7a7e');
    }
    if (levelMatRef.current) {
      levelMatRef.current.color.set(room.backdropColor || '#7a7a7e');
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.color.set(room.ambientColor || '#ffffff');
      ambientLightRef.current.intensity = room.ambientIntensity;
    }
    if (rendererRef.current) {
      rendererRef.current.toneMappingExposure = room.exposure;
    }
    if (refPropsGroupRef.current) {
      refPropsGroupRef.current.visible = room.showReferenceProps;
    }
  }, [activeArtifact?.room]);

  // Main Three.js Scene & First-Person Studio Loop
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    ensureRectAreaUniforms();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x18181b);

    const camera = new THREE.PerspectiveCamera(
      70,
      mount.clientWidth / Math.max(1, mount.clientHeight),
      0.08,
      80,
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = activeArtifactRef.current?.room.exposure ?? 1.0;
    mount.appendChild(renderer.domElement);
    canvasElRef.current = renderer.domElement;
    rendererRef.current = renderer;

    // Subtle baseline ambient fill
    const ambient = new THREE.AmbientLight(
      activeArtifactRef.current?.room.ambientColor ?? '#ffffff',
      activeArtifactRef.current?.room.ambientIntensity ?? 0.14,
    );
    scene.add(ambient);
    ambientLightRef.current = ambient;

    // Neutral Matte Cyclorama Studio Room (16m x 16m x 7m)
    const roomMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(
        activeArtifactRef.current?.room.backdropColor ?? '#7a7a7e',
      ),
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.BackSide,
    });
    roomMatRef.current = roomMat;

    const roomBox = new THREE.Mesh(
      new THREE.BoxGeometry(ROOM_HALF_W * 2, ROOM_H, ROOM_HALF_D * 2),
      roomMat,
    );
    roomBox.position.set(0, ROOM_H / 2, 0);
    roomBox.receiveShadow = true;
    scene.add(roomBox);
    roomBoxRef.current = roomBox;

    // Shared neutral matte material for loaded Level geometry (FrontSide/DoubleSide)
    const levelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(
        activeArtifactRef.current?.room.backdropColor ?? '#7a7a7e',
      ),
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    levelMatRef.current = levelMat;

    const levelBackdropGroup = new THREE.Group();
    scene.add(levelBackdropGroup);
    levelBackdropGroupRef.current = levelBackdropGroup;
    rebuildLevelBackdrop();

    // Subtle studio floor grid lines for spatial scale
    const grid = new THREE.GridHelper(
      ROOM_HALF_W * 2,
      ROOM_HALF_W * 2,
      0x52525b,
      0x3f3f46,
    );
    grid.position.y = 0.004;
    const gridMats = Array.isArray(grid.material)
      ? grid.material
      : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.22;
    });
    scene.add(grid);

    // Look-Dev Reference Props (Matte Sphere, Chrome Sphere, Satin Sphere, Neutral Plinth)
    const refProps = new THREE.Group();
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.75, 1.1),
      new THREE.MeshStandardMaterial({
        color: 0x808084,
        roughness: 0.78,
        metalness: 0.05,
      }),
    );
    plinth.position.set(0, 0.375, -1.5);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    refProps.add(plinth);

    const matteBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 36, 36),
      new THREE.MeshStandardMaterial({
        color: 0xb4b4b8,
        roughness: 0.92,
        metalness: 0.0,
      }),
    );
    matteBall.position.set(-0.82, 1.11, -1.5);
    matteBall.castShadow = true;
    matteBall.receiveShadow = true;
    refProps.add(matteBall);

    const chromeBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 36, 36),
      new THREE.MeshStandardMaterial({
        color: 0xe4e4e7,
        roughness: 0.08,
        metalness: 0.95,
      }),
    );
    chromeBall.position.set(0, 1.11, -1.5);
    chromeBall.castShadow = true;
    chromeBall.receiveShadow = true;
    refProps.add(chromeBall);

    const darkSatinBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 36, 36),
      new THREE.MeshStandardMaterial({
        color: 0x3f3f46,
        roughness: 0.38,
        metalness: 0.25,
      }),
    );
    darkSatinBall.position.set(0.82, 1.11, -1.5);
    darkSatinBall.castShadow = true;
    darkSatinBall.receiveShadow = true;
    refProps.add(darkSatinBall);

    refProps.visible = activeArtifactRef.current?.room.showReferenceProps ?? true;
    scene.add(refProps);
    refPropsGroupRef.current = refProps;

    // Dynamic Placed Lights Group
    const lightsGroup = new THREE.Group();
    scene.add(lightsGroup);
    lightsGroupRef.current = lightsGroup;

    // Live Placement Ghost Group
    const ghostGroup = new THREE.Group();
    scene.add(ghostGroup);
    ghostGroupRef.current = ghostGroup;

    rebuildLights();
    rebuildGhost();

    // Player physics & Minecraft-style controls
    const EYE_HEIGHT = 1.68;
    const WALK_SPEED = 4.6;
    const SPRINT_SPEED = 8.2;
    const FLY_SPEED = 6.8;
    const GRAVITY = -22;
    const JUMP_VEL = 7.4;

    const playerPos = new THREE.Vector3(0, EYE_HEIGHT, 4.6);
    const velocity = new THREE.Vector3();
    let yaw = 0;
    let pitch = -0.1;
    let onGround = true;
    let flying = false;
    let sprinting = false;
    let lastWTap = 0;
    let lastSpaceTap = 0;

    const keys = new Set<string>();
    const raycaster = new THREE.Raycaster();
    const screenCenter = new THREE.Vector2(0, 0);
    const forwardVec = new THREE.Vector3();

    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === renderer.domElement;
      setIsLocked(locked);
      if (locked) {
        setHasLockedOnce(true);
      } else {
        keys.clear();
        sprinting = false;
        setIsRotateMode(false);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement) return;

      if (rotateModeRef.current && activeKindRef.current) {
        if (e.shiftKey) {
          ghostRotRef.current.z += e.movementX * 0.008;
        } else {
          ghostRotRef.current.y -= e.movementX * 0.007;
          ghostRotRef.current.x -= e.movementY * 0.007;
        }
        return;
      }

      yaw -= e.movementX * 0.0022;
      pitch -= e.movementY * 0.0022;
      pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, pitch));
    };

    const handleWheel = (e: WheelEvent) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      if (!activeKindRef.current) return;
      e.preventDefault();
      // Continuous delta scaling works smoothly for both macOS trackpad two-finger scroll and mouse wheels
      const scale = e.shiftKey ? 0.0025 : 0.008;
      const delta = Math.max(-0.55, Math.min(0.55, -e.deltaY * scale));
      const next = Math.max(
        1.2,
        Math.min(13.5, placeDistRef.current + delta),
      );
      placeDistRef.current = next;
      setPlaceDist(Number(next.toFixed(2)));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (inspectedLightIdRef.current || roomPanelOpenRef.current) return;

      const code = e.code;

      // Minecraft hotbar 1..7 + holster 0 / Q
      if (code.startsWith('Digit') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const num = Number(code.replace('Digit', ''));
        if (num === 0) {
          setActiveKind(null);
          setIsRotateMode(false);
          return;
        }
        const item = LIGHT_HOTBAR_ITEMS.find((i) => i.slot === num);
        if (item) {
          setActiveKind((prev) => (prev === item.kind ? null : item.kind));
          setIsRotateMode(false);
          return;
        }
      }

      if (code === 'KeyQ' && !e.repeat) {
        setActiveKind(null);
        setIsRotateMode(false);
        return;
      }

      if (code === 'KeyR' && !e.repeat && activeKindRef.current) {
        setIsRotateMode((prev) => !prev);
        return;
      }

      if (code === 'KeyE' && !e.repeat) {
        const target = aimedLightRef.current;
        if (target) {
          openInspectorRef.current(target.id);
        }
        return;
      }

      if (document.pointerLockElement !== renderer.domElement) return;

      if (!e.repeat) {
        const now = performance.now();
        if (code === 'KeyW') {
          if (now - lastWTap < 280) {
            sprinting = true;
          }
          lastWTap = now;
        }
        if (code === 'Space') {
          e.preventDefault();
          if (now - lastSpaceTap < 280) {
            flying = !flying;
            velocity.y = 0;
            setIsFlying(flying);
            lastSpaceTap = 0;
          } else {
            lastSpaceTap = now;
            if (!flying && onGround) {
              velocity.y = JUMP_VEL;
              onGround = false;
            }
          }
        }
      }
      keys.add(code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      if (e.code === 'KeyW') {
        sprinting = false;
      }
    };

    const requestLock = () => {
      if (inspectedLightIdRef.current || roomPanelOpenRef.current) return;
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

    const handleMouseDown = (e: MouseEvent) => {
      if (inspectedLightIdRef.current || roomPanelOpenRef.current) return;

      if (document.pointerLockElement !== renderer.domElement) {
        return;
      }

      if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
        if (aimedLightRef.current) {
          openInspectorRef.current(aimedLightRef.current.id);
        }
      } else if (e.button === 0) {
        if (activeKindRef.current) {
          confirmPlacementRef.current();
        } else if (aimedLightRef.current) {
          openInspectorRef.current(aimedLightRef.current.id);
        }
      }
    };

    const handleCanvasClick = () => {
      if (inspectedLightIdRef.current || roomPanelOpenRef.current) return;
      if (document.pointerLockElement !== renderer.domElement) {
        requestLock();
      }
    };

    // Touch support (1-finger drag to look/rotate, tap to place/inspect, 2-finger drag to adjust distance)
    let touchLast: { x: number; y: number } | null = null;
    let touchStartPt: { x: number; y: number } | null = null;
    let touchMoved = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (inspectedLightIdRef.current || roomPanelOpenRef.current) return;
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
      if (
        inspectedLightIdRef.current ||
        roomPanelOpenRef.current ||
        !touchLast
      )
        return;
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
        if (rotateModeRef.current && activeKindRef.current) {
          ghostRotRef.current.y -= dx * 0.008;
          ghostRotRef.current.x -= dy * 0.008;
        } else {
          yaw -= dx * 0.004;
          pitch = Math.max(
            -Math.PI / 2 + 0.04,
            Math.min(Math.PI / 2 - 0.04, pitch - dy * 0.004),
          );
        }
      } else if (e.touches.length === 2 && activeKindRef.current) {
        const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const dy = cy - touchLast.y;
        touchLast = {
          x: (e.touches[0].clientX + e.touches[1].clientX) / 2,
          y: cy,
        };
        const next = Math.max(
          1.2,
          Math.min(13.5, placeDistRef.current - dy * 0.02),
        );
        placeDistRef.current = next;
        setPlaceDist(Number(next.toFixed(2)));
      }
    };

    const handleTouchEnd = () => {
      if (
        !touchMoved &&
        !inspectedLightIdRef.current &&
        !roomPanelOpenRef.current
      ) {
        if (activeKindRef.current) {
          confirmPlacementRef.current();
        } else if (aimedLightRef.current) {
          openInspectorRef.current(aimedLightRef.current.id);
        }
      }
      touchLast = null;
      touchStartPt = null;
    };

    const handleContextMenu = (e: MouseEvent) => e.preventDefault();

    const handleResize = () => {
      if (!mount) return;
      const w = mount.clientWidth;
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('wheel', handleWheel, { passive: false });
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

    let rafId = 0;
    let lastTime = performance.now();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (pendingPlayerTeleportRef.current) {
        playerPos.copy(pendingPlayerTeleportRef.current);
        velocity.set(0, 0, 0);
        pendingPlayerTeleportRef.current = null;
      }

      const hasLevel = Boolean(backdropLevelRef.current);
      const maxX = hasLevel ? 60 : ROOM_HALF_W - 0.5;
      const maxZ = hasLevel ? 60 : ROOM_HALF_D - 0.5;
      const maxY = hasLevel ? 30 : ROOM_H - 0.5;

      // Movement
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
          const speed = flying
            ? sprinting
              ? FLY_SPEED * 1.6
              : FLY_SPEED
            : sprinting
              ? SPRINT_SPEED
              : WALK_SPEED;
          playerPos.x += move.x * speed * dt;
          playerPos.z += move.z * speed * dt;
        }

        if (flying) {
          if (keys.has('Space')) playerPos.y += FLY_SPEED * dt;
          if (keys.has('ShiftLeft') || keys.has('ShiftRight'))
            playerPos.y -= FLY_SPEED * dt;
          if (playerPos.y <= EYE_HEIGHT) {
            playerPos.y = EYE_HEIGHT;
            onGround = true;
          }
        } else {
          velocity.y += GRAVITY * dt;
          playerPos.y += velocity.y * dt;
          if (playerPos.y <= EYE_HEIGHT) {
            playerPos.y = EYE_HEIGHT;
            velocity.y = 0;
            onGround = true;
          }
        }

        // Keep player inside the active studio or level bounds
        playerPos.x = Math.max(-maxX, Math.min(maxX, playerPos.x));
        playerPos.z = Math.max(-maxZ, Math.min(maxZ, playerPos.z));
        playerPos.y = Math.max(EYE_HEIGHT, Math.min(maxY, playerPos.y));
      }

      camera.position.copy(playerPos);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;

      // Update live placement ghost along camera aim ray
      const showGhost =
        Boolean(activeKindRef.current) &&
        !inspectedLightIdRef.current &&
        !roomPanelOpenRef.current;
      ghostGroup.visible = showGhost;
      if (showGhost) {
        camera.getWorldDirection(forwardVec);
        const gMaxX = hasLevel ? 60 : ROOM_HALF_W - 0.25;
        const gMaxZ = hasLevel ? 60 : ROOM_HALF_D - 0.25;
        const gMaxY = hasLevel ? 30 : ROOM_H - 0.25;
        const gx = Math.max(
          -gMaxX,
          Math.min(gMaxX, playerPos.x + forwardVec.x * placeDistRef.current),
        );
        const gy = Math.max(
          0.15,
          Math.min(gMaxY, playerPos.y + forwardVec.y * placeDistRef.current),
        );
        const gz = Math.max(
          -gMaxZ,
          Math.min(gMaxZ, playerPos.z + forwardVec.z * placeDistRef.current),
        );
        ghostPosRef.current.set(gx, gy, gz);
        ghostGroup.position.copy(ghostPosRef.current);
        ghostGroup.rotation.copy(ghostRotRef.current);
      }

      // Raycast center crosshair against placed lights
      if (
        document.pointerLockElement === renderer.domElement &&
        !inspectedLightIdRef.current &&
        !roomPanelOpenRef.current
      ) {
        raycaster.setFromCamera(screenCenter, camera);
        const hits = raycaster.intersectObjects(lightsGroup.children, true);
        let found: { id: string; name: string } | null = null;
        for (const hit of hits) {
          if (hit.distance > 18) break;
          let obj: THREE.Object3D | null = hit.object;
          while (obj) {
            if (obj.userData?.plannleLightId) {
              found = {
                id: obj.userData.plannleLightId as string,
                name: (obj.userData.plannleLightName as string) || 'Light',
              };
              break;
            }
            obj = obj.parent;
          }
          if (found) break;
        }
        const prev = aimedLightRef.current;
        if (prev?.id !== found?.id || prev?.name !== found?.name) {
          setAimedLight(found);
        }
      } else if (aimedLightRef.current !== null) {
        setAimedLight(null);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      document.exitPointerLock?.();
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('mousedown', handleMouseDown);
      renderer.domElement.removeEventListener('click', handleCanvasClick);
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
      renderer.domElement.removeEventListener('touchstart', handleTouchStart);
      renderer.domElement.removeEventListener('touchmove', handleTouchMove);
      renderer.domElement.removeEventListener('touchend', handleTouchEnd);
      disposeObject3D(lightsGroup);
      disposeObject3D(ghostGroup);
      levelMat.dispose();
      renderer.dispose();
      canvasElRef.current = null;
      rendererRef.current = null;
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [rebuildLights, rebuildGhost, rebuildLevelBackdrop]);

  const inspectedLight =
    inspectedLightId && activeArtifact
      ? activeArtifact.lights.find((l) => l.id === inspectedLightId) ?? null
      : null;

  const handleLiveLightChange = (updated: PlacedLight) => {
    if (!activeArtifact) return;
    setActiveArtifact({
      ...activeArtifact,
      lights: activeArtifact.lights.map((l) =>
        l.id === updated.id ? updated : l,
      ),
    });
  };

  const handleApplyInspected = async () => {
    if (!activeArtifact) return;
    await persistArtifact(activeArtifact);
    setInspectedLightId(null);
    setOriginalLightSnapshot(null);
    canvasElRef.current?.requestPointerLock?.();
  };

  const handleRevertInspected = () => {
    if (activeArtifact && originalLightSnapshot) {
      setActiveArtifact({
        ...activeArtifact,
        lights: activeArtifact.lights.map((l) =>
          l.id === originalLightSnapshot.id ? originalLightSnapshot : l,
        ),
      });
    }
    setInspectedLightId(null);
    setOriginalLightSnapshot(null);
    canvasElRef.current?.requestPointerLock?.();
  };

  const handlePasteToInspected = () => {
    if (!inspectedLight || !copiedConfig) return;
    handleLiveLightChange({
      ...inspectedLight,
      ...copiedConfig,
    });
  };

  const handleDeleteInspected = async () => {
    if (!activeArtifact || !inspectedLightId) return;
    const next: LightArtifact = {
      ...activeArtifact,
      lights: activeArtifact.lights.filter((l) => l.id !== inspectedLightId),
    };
    await persistArtifact(next);
    setInspectedLightId(null);
    setOriginalLightSnapshot(null);
    canvasElRef.current?.requestPointerLock?.();
  };

  const handleRoomChange = (room: LightRoomSettings) => {
    if (!activeArtifact) return;
    persistArtifact({ ...activeArtifact, room });
  };

  const activeSpec = activeKind ? LIGHT_HOTBAR_BY_KIND[activeKind] : null;

  return (
    <div className="flex-1 relative overflow-hidden bg-zinc-950">
      {/* 3D Canvas Mount */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Left: Light Artifact Switcher & Create */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute top-3 left-3 z-20 flex items-center gap-1.5"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => setArtifactMenuOpen((o) => !o)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950/85 backdrop-blur-md border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer shadow-lg transition-colors"
          >
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span className="max-w-[180px] truncate">
              {activeArtifact?.name ?? 'Light Studio'}
            </span>
            <span className="text-[10px] font-mono text-zinc-500">
              {activeArtifact?.lights.length ?? 0}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
          </button>

          {artifactMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-64 bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-xl shadow-2xl overflow-hidden">
              <div className="max-h-56 overflow-y-auto py-1">
                {artifacts.map((art) => {
                  const selected = art.id === activeArtifact?.id;
                  return (
                    <div
                      key={art.id}
                      className={`group flex items-center justify-between px-3 py-1.5 text-xs ${
                        selected
                          ? 'bg-sky-500/15 text-sky-200'
                          : 'text-zinc-300 hover:bg-zinc-800/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveArtifact(art);
                          setInspectedLightId(null);
                          setOriginalLightSnapshot(null);
                          setArtifactMenuOpen(false);
                        }}
                        className="flex-1 text-left truncate cursor-pointer"
                      >
                        {art.name}
                      </button>
                      <span className="text-[10px] font-mono text-zinc-500 mr-1.5">
                        {art.lights.length}
                      </span>
                      <button
                        type="button"
                        title="Delete artifact"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteArtifact(art.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-zinc-800 p-2">
                {creatingNew ? (
                  <form onSubmit={handleCreateArtifact} className="flex gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={newArtifactName}
                      onChange={(e) => setNewArtifactName(e.target.value)}
                      placeholder="Artifact name"
                      className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-semibold cursor-pointer"
                    >
                      Add
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCreatingNew(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-sky-400" />
                    New Light Artifact
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setLevelMenuOpen(false);
            setArtifactMenuOpen(true);
            setCreatingNew(true);
          }}
          title="Create new light artifact"
          className="p-1.5 rounded-xl bg-zinc-950/85 backdrop-blur-md border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-sky-300 cursor-pointer shadow-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
        </button>

        {/* Neutral Backdrop / Level Loader */}
        <div className="relative ml-1">
          <button
            type="button"
            onClick={() => {
              setArtifactMenuOpen(false);
              setLevelMenuOpen((o) => !o);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950/85 backdrop-blur-md border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer shadow-lg transition-colors"
          >
            {activeArtifact?.levelRelPath ? (
              <Layers className="w-3.5 h-3.5 text-sky-400" />
            ) : (
              <Box className="w-3.5 h-3.5 text-zinc-400" />
            )}
            <span className="max-w-[170px] truncate">
              {backdropLevel?.meta.name ?? 'Neutral Room'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
          </button>

          {levelMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-64 bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-xl shadow-2xl overflow-hidden py-1">
              <button
                type="button"
                onClick={() => {
                  if (activeArtifact) {
                    persistArtifact({ ...activeArtifact, levelRelPath: null });
                  }
                  setLevelMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left cursor-pointer ${
                  !activeArtifact?.levelRelPath
                    ? 'bg-sky-500/15 text-sky-200'
                    : 'text-zinc-300 hover:bg-zinc-800/80'
                }`}
              >
                <Box className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <span className="truncate">Neutral Studio Room</span>
              </button>

              {flatLevels.length > 0 && (
                <>
                  <div className="my-1 border-t border-zinc-800" />
                  <div className="max-h-56 overflow-y-auto">
                    {flatLevels.map((opt) => {
                      const selected =
                        activeArtifact?.levelRelPath === opt.relPath;
                      return (
                        <button
                          key={opt.relPath}
                          type="button"
                          onClick={() => {
                            if (activeArtifact) {
                              persistArtifact({
                                ...activeArtifact,
                                levelRelPath: opt.relPath,
                              });
                            }
                            setLevelMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left cursor-pointer ${
                            selected
                              ? 'bg-sky-500/15 text-sky-200'
                              : 'text-zinc-300 hover:bg-zinc-800/80'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5 text-sky-400/80 shrink-0" />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Top-Right: Copied Config Pill + Room Settings Toggle */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute top-3 right-3 z-20 flex items-center gap-2"
      >
        {copiedConfig && (
          <button
            type="button"
            onClick={() => setUseCopiedOnPlace((v) => !v)}
            title="Apply copied light config automatically to newly placed lights"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl backdrop-blur-md border text-[11px] font-medium cursor-pointer shadow-lg transition-colors ${
              useCopiedOnPlace
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-zinc-950/85 border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-sky-400" />
            <span>
              {useCopiedOnPlace
                ? `Placing: ${copiedLabel ?? 'Copied'}`
                : `Copied: ${copiedLabel ?? 'Config'}`}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (!roomPanelOpen) {
              document.exitPointerLock?.();
              setInspectedLightId(null);
            }
            setRoomPanelOpen((o) => !o);
          }}
          title="Studio Room Settings"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl backdrop-blur-md border text-xs font-medium cursor-pointer shadow-lg transition-colors ${
            roomPanelOpen
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              : 'bg-zinc-950/85 border-zinc-800 hover:border-zinc-700 text-zinc-300'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Room
        </button>
      </div>

      {/* Top-Center: Active Rotate Mode or Fly badge */}
      {(isRotateMode || isFlying) && isLocked && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex items-center gap-2">
          {isRotateMode && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/50 text-sky-200 text-xs font-medium backdrop-blur-md">
              <Rotate3D className="w-3.5 h-3.5" />
              Rotate Mode
            </span>
          )}
          {isFlying && (
            <span className="px-2.5 py-1 rounded-full bg-zinc-950/80 border border-zinc-800 text-zinc-300 text-[11px] font-medium backdrop-blur-md">
              Fly
            </span>
          )}
        </div>
      )}

      {/* Center Minimal White-Dot Crosshair */}
      {isLocked && !inspectedLight && !roomPanelOpen && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
          <div className="w-1.5 h-1.5 rounded-full bg-white/90 shadow-[0_0_6px_rgba(0,0,0,0.85)]" />
        </div>
      )}

      {/* Compact Target Badge when aiming at a placed light */}
      {isLocked && aimedLight && !inspectedLight && !roomPanelOpen && (
        <div className="absolute top-[55%] left-1/2 -translate-x-1/2 pointer-events-none z-10">
          <div className="px-3 py-1 rounded-full bg-zinc-950/85 border border-sky-400/40 text-xs font-medium text-sky-200 backdrop-blur-md shadow-lg">
            [E] {aimedLight.name}
          </div>
        </div>
      )}

      {/* One-time Click to Enter pill */}
      {!isLocked && !hasLockedOnce && !inspectedLight && !roomPanelOpen && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
          <div className="px-4 py-2 rounded-full bg-zinc-950/85 border border-zinc-800 text-xs font-medium text-zinc-200 backdrop-blur-md shadow-xl">
            Click to enter studio
          </div>
        </div>
      )}

      {/* Bottom Minecraft-Style Light Hotbar */}
      {!inspectedLight && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5"
        >
          {activeSpec && (
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-zinc-950/80 border border-zinc-800/90 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
              <span>{activeSpec.label}</span>
              <span className="font-mono text-[10px] text-zinc-400">
                {placeDist.toFixed(1)}m
              </span>
            </div>
          )}

          <div className="flex items-center gap-1 p-1.5 rounded-2xl bg-zinc-950/85 backdrop-blur-md border border-zinc-800 shadow-2xl">
            {LIGHT_HOTBAR_ITEMS.map((item) => {
              const Icon = LIGHT_ICONS[item.kind];
              const selected = activeKind === item.kind;
              return (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => {
                    setActiveKind((prev) =>
                      prev === item.kind ? null : item.kind,
                    );
                    setIsRotateMode(false);
                  }}
                  title={`${item.label} (${item.slot})`}
                  className={`relative w-13 h-13 rounded-xl flex flex-col items-center justify-center gap-0.5 border cursor-pointer transition-all ${
                    selected
                      ? 'bg-sky-500/20 border-sky-400 text-white shadow-[0_0_16px_rgba(56,189,248,0.22)] -translate-y-0.5'
                      : 'bg-zinc-900/70 border-zinc-800/90 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <span className="absolute top-1 left-1.5 text-[9px] font-mono text-zinc-500">
                    {item.slot}
                  </span>
                  <Icon
                    className="w-4 h-4"
                  />
                  <span className="text-[10px] font-medium leading-none">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Light Inspector Panel (Live 3D Preview + Sliders + Scrubbers + Copy/Paste) */}
      {inspectedLight && (
        <LightInspectorPanel
          light={inspectedLight}
          copiedConfig={copiedConfig}
          copiedLabel={copiedLabel}
          onChange={handleLiveLightChange}
          onApply={handleApplyInspected}
          onRevertAndClose={handleRevertInspected}
          onCopyConfig={(cfg, name) => {
            setCopiedConfig(cfg);
            setCopiedLabel(name);
          }}
          onPasteConfig={handlePasteToInspected}
          onDelete={handleDeleteInspected}
        />
      )}

      {/* Studio Room Settings Panel */}
      {roomPanelOpen && activeArtifact && (
        <RoomSettingsPanel
          room={activeArtifact.room}
          hasLevelBackdrop={Boolean(activeArtifact.levelRelPath)}
          onChange={handleRoomChange}
          onClose={() => {
            setRoomPanelOpen(false);
            canvasElRef.current?.requestPointerLock?.();
          }}
        />
      )}
    </div>
  );
};
