import type { LightConfig, LightKind, PlacedLight } from '../../shared/types';

export interface LightHotbarItem {
  kind: LightKind;
  slot: number;
  label: string;
  shortLabel: string;
  accent: string;
  defaults: LightConfig;
}

export const LIGHT_HOTBAR_ITEMS: LightHotbarItem[] = [
  {
    kind: 'point',
    slot: 1,
    label: 'Point Light',
    shortLabel: 'Point',
    accent: '#fbbf24',
    defaults: {
      enabled: true,
      color: '#ffebd2',
      groundColor: '#3f3a36',
      intensity: 18,
      distance: 16,
      decay: 2,
      angle: 35,
      penumbra: 0.4,
      width: 2,
      height: 1,
      radius: 0.25,
      emissiveIntensity: 2,
      castShadow: true,
      shadowBias: -0.0005,
      shadowRadius: 3,
      showFixture: true,
    },
  },
  {
    kind: 'spot',
    slot: 2,
    label: 'Spot Light',
    shortLabel: 'Spot',
    accent: '#38bdf8',
    defaults: {
      enabled: true,
      color: '#ffffff',
      groundColor: '#3f3a36',
      intensity: 34,
      distance: 20,
      decay: 2,
      angle: 32,
      penumbra: 0.45,
      width: 2,
      height: 1,
      radius: 0.25,
      emissiveIntensity: 2,
      castShadow: true,
      shadowBias: -0.0004,
      shadowRadius: 3,
      showFixture: true,
    },
  },
  {
    kind: 'area',
    slot: 3,
    label: 'Mesh Area Light',
    shortLabel: 'Area',
    accent: '#e4e4e7',
    defaults: {
      enabled: true,
      color: '#f5f8ff',
      groundColor: '#3f3a36',
      intensity: 8,
      distance: 16,
      decay: 2,
      angle: 35,
      penumbra: 0.4,
      width: 2.2,
      height: 1.2,
      radius: 0.25,
      emissiveIntensity: 2.2,
      castShadow: false,
      shadowBias: -0.0005,
      shadowRadius: 2,
      showFixture: true,
    },
  },
  {
    kind: 'tube',
    slot: 4,
    label: 'Mesh Tube Light',
    shortLabel: 'Tube',
    accent: '#f472b6',
    defaults: {
      enabled: true,
      color: '#7dd3fc',
      groundColor: '#3f3a36',
      intensity: 10,
      distance: 16,
      decay: 2,
      angle: 35,
      penumbra: 0.4,
      width: 2.6,
      height: 0.14,
      radius: 0.25,
      emissiveIntensity: 3.0,
      castShadow: false,
      shadowBias: -0.0005,
      shadowRadius: 2,
      showFixture: true,
    },
  },
  {
    kind: 'orb',
    slot: 5,
    label: 'Mesh Orb Light',
    shortLabel: 'Orb',
    accent: '#a78bfa',
    defaults: {
      enabled: true,
      color: '#ffe4c4',
      groundColor: '#3f3a36',
      intensity: 16,
      distance: 14,
      decay: 2,
      angle: 35,
      penumbra: 0.4,
      width: 2,
      height: 1,
      radius: 0.28,
      emissiveIntensity: 2.6,
      castShadow: true,
      shadowBias: -0.0005,
      shadowRadius: 3,
      showFixture: true,
    },
  },
  {
    kind: 'directional',
    slot: 6,
    label: 'Directional Sun',
    shortLabel: 'Sun',
    accent: '#fcd34d',
    defaults: {
      enabled: true,
      color: '#fff6e5',
      groundColor: '#3f3a36',
      intensity: 2.6,
      distance: 0,
      decay: 2,
      angle: 35,
      penumbra: 0.4,
      width: 2,
      height: 1,
      radius: 0.25,
      emissiveIntensity: 2,
      castShadow: true,
      shadowBias: -0.0006,
      shadowRadius: 3,
      showFixture: true,
    },
  },
  {
    kind: 'hemisphere',
    slot: 7,
    label: 'Hemisphere Fill',
    shortLabel: 'Hemi',
    accent: '#34d399',
    defaults: {
      enabled: true,
      color: '#cfe4ff',
      groundColor: '#4a423b',
      intensity: 0.85,
      distance: 0,
      decay: 2,
      angle: 35,
      penumbra: 0.4,
      width: 2,
      height: 1,
      radius: 0.25,
      emissiveIntensity: 1.5,
      castShadow: false,
      shadowBias: -0.0005,
      shadowRadius: 2,
      showFixture: true,
    },
  },
];

export const LIGHT_HOTBAR_BY_KIND: Record<LightKind, LightHotbarItem> =
  LIGHT_HOTBAR_ITEMS.reduce(
    (acc, item) => {
      acc[item.kind] = item;
      return acc;
    },
    {} as Record<LightKind, LightHotbarItem>,
  );

export const LIGHT_COLOR_PRESETS = [
  { label: '2700K', hex: '#ffcb8c' },
  { label: '3800K', hex: '#ffe3bf' },
  { label: '5600K', hex: '#ffffff' },
  { label: '7500K', hex: '#cce4ff' },
  { label: 'Sky', hex: '#38bdf8' },
  { label: 'Rose', hex: '#f472b6' },
  { label: 'Mint', hex: '#34d399' },
  { label: 'Amber', hex: '#fbbf24' },
];

export function extractLightConfig(light: PlacedLight): LightConfig {
  return {
    enabled: light.enabled,
    color: light.color,
    groundColor: light.groundColor,
    intensity: light.intensity,
    distance: light.distance,
    decay: light.decay,
    angle: light.angle,
    penumbra: light.penumbra,
    width: light.width,
    height: light.height,
    radius: light.radius,
    emissiveIntensity: light.emissiveIntensity,
    castShadow: light.castShadow,
    shadowBias: light.shadowBias,
    shadowRadius: light.shadowRadius,
    showFixture: light.showFixture,
  };
}

export function createPlacedLight(
  kind: LightKind,
  position: [number, number, number],
  rotation: [number, number, number],
  existingCount: number,
  copiedConfig?: LightConfig | null,
): PlacedLight {
  const item = LIGHT_HOTBAR_BY_KIND[kind];
  const baseConfig: LightConfig = copiedConfig
    ? { ...item.defaults, ...copiedConfig }
    : { ...item.defaults };

  return {
    id: `light-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${item.shortLabel} ${existingCount + 1}`,
    kind,
    position: [
      Number(position[0].toFixed(3)),
      Number(position[1].toFixed(3)),
      Number(position[2].toFixed(3)),
    ],
    rotation: [
      Number(rotation[0].toFixed(4)),
      Number(rotation[1].toFixed(4)),
      Number(rotation[2].toFixed(4)),
    ],
    ...baseConfig,
  };
}
