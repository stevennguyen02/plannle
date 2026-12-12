import type { SpatialUnit } from '../../shared/types';

export interface UnitSpec {
  id: SpatialUnit;
  label: string;
  shortLabel: string;
  /** Meters per 1 unit */
  metersPerUnit: number;
  decimals: number;
  step: number;
}

export const SPATIAL_UNITS: Record<SpatialUnit, UnitSpec> = {
  m: {
    id: 'm',
    label: 'Meters (m)',
    shortLabel: 'm',
    metersPerUnit: 1,
    decimals: 2,
    step: 0.1,
  },
  ft: {
    id: 'ft',
    label: 'Feet (ft)',
    shortLabel: 'ft',
    metersPerUnit: 0.3048,
    decimals: 1,
    step: 0.5,
  },
  in: {
    id: 'in',
    label: 'Inches (in)',
    shortLabel: 'in',
    metersPerUnit: 0.0254,
    decimals: 1,
    step: 1,
  },
  unity: {
    id: 'unity',
    label: 'Unity Units (u)',
    shortLabel: 'u',
    metersPerUnit: 1,
    decimals: 2,
    step: 0.1,
  },
  studs: {
    id: 'studs',
    label: 'Roblox Studs',
    shortLabel: 'studs',
    metersPerUnit: 0.28,
    decimals: 1,
    step: 0.5,
  },
};

export const SPATIAL_UNIT_LIST: UnitSpec[] = [
  SPATIAL_UNITS.m,
  SPATIAL_UNITS.ft,
  SPATIAL_UNITS.in,
  SPATIAL_UNITS.unity,
  SPATIAL_UNITS.studs,
];

export function metersToUnit(meters: number, unit: SpatialUnit = 'm'): number {
  const spec = SPATIAL_UNITS[unit] ?? SPATIAL_UNITS.m;
  return meters / spec.metersPerUnit;
}

export function unitToMeters(value: number, unit: SpatialUnit = 'm'): number {
  const spec = SPATIAL_UNITS[unit] ?? SPATIAL_UNITS.m;
  return value * spec.metersPerUnit;
}

export function formatLength(
  meters: number,
  unit: SpatialUnit = 'm',
  overrideDecimals?: number,
): string {
  const spec = SPATIAL_UNITS[unit] ?? SPATIAL_UNITS.m;
  const val = meters / spec.metersPerUnit;
  const dec = overrideDecimals ?? spec.decimals;
  const numStr = Number(val.toFixed(dec)).toString();
  const sep = spec.shortLabel.length > 2 ? ' ' : '';
  return `${numStr}${sep}${spec.shortLabel}`;
}
