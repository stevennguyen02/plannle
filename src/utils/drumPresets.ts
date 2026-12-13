import type { DawDrumPad, DawSampleInstrument } from '../../shared/types';

export interface DefaultDrumPadSpec {
  padIndex: number; // 0..15 (Pad 1 = bottom-left .. Pad 16 = top-right)
  midi: number; // 36..51
  name: string;
  synthKind:
    | 'kick'
    | 'rim'
    | 'snare'
    | 'clap'
    | 'lowTom'
    | 'closedHat'
    | 'midTom'
    | 'pedalHat'
    | 'highTom'
    | 'openHat'
    | 'shaker'
    | 'cowbell'
    | 'crash'
    | 'ride'
    | 'perc1'
    | 'perc2';
  chokeGroup?: string;
  accent: string;
}

/**
 * Standard 4x4 MPC / General MIDI Drum Pad layout (MIDI 36..51).
 * Pad 1 (index 0) is bottom-left, Pad 16 (index 15) is top-right.
 */
export const DEFAULT_DRUM_PADS: DefaultDrumPadSpec[] = [
  // Row 1 (Bottom): Core Groove
  { padIndex: 0, midi: 36, name: 'Kick', synthKind: 'kick', accent: '#f43f5e' },
  { padIndex: 1, midi: 37, name: 'Rim', synthKind: 'rim', accent: '#fb923c' },
  { padIndex: 2, midi: 38, name: 'Snare', synthKind: 'snare', accent: '#fbbf24' },
  { padIndex: 3, midi: 39, name: 'Clap', synthKind: 'clap', accent: '#f472b6' },

  // Row 2: Hats & Low Tom
  {
    padIndex: 4,
    midi: 40,
    name: 'Closed Hat',
    synthKind: 'closedHat',
    chokeGroup: 'hat',
    accent: '#38bdf8',
  },
  {
    padIndex: 5,
    midi: 41,
    name: 'Low Tom',
    synthKind: 'lowTom',
    accent: '#a78bfa',
  },
  {
    padIndex: 6,
    midi: 42,
    name: 'Pedal Hat',
    synthKind: 'pedalHat',
    chokeGroup: 'hat',
    accent: '#0ea5e9',
  },
  {
    padIndex: 7,
    midi: 43,
    name: 'Mid Tom',
    synthKind: 'midTom',
    accent: '#8b5cf6',
  },

  // Row 3: Open Hat, High Tom, Percs
  {
    padIndex: 8,
    midi: 44,
    name: 'Open Hat',
    synthKind: 'openHat',
    chokeGroup: 'hat',
    accent: '#22d3ee',
  },
  {
    padIndex: 9,
    midi: 45,
    name: 'High Tom',
    synthKind: 'highTom',
    accent: '#c084fc',
  },
  {
    padIndex: 10,
    midi: 46,
    name: 'Shaker',
    synthKind: 'shaker',
    accent: '#34d399',
  },
  {
    padIndex: 11,
    midi: 47,
    name: 'Cowbell',
    synthKind: 'cowbell',
    accent: '#facc15',
  },

  // Row 4 (Top): Cymbals & FX
  {
    padIndex: 12,
    midi: 48,
    name: 'Crash',
    synthKind: 'crash',
    accent: '#fde047',
  },
  { padIndex: 13, midi: 49, name: 'Ride', synthKind: 'ride', accent: '#93c5fd' },
  {
    padIndex: 14,
    midi: 50,
    name: 'Perc 1',
    synthKind: 'perc1',
    accent: '#4ade80',
  },
  {
    padIndex: 15,
    midi: 51,
    name: 'Perc 2',
    synthKind: 'perc2',
    accent: '#2dd4bf',
  },
];

export const DRUM_PAD_BY_MIDI: Record<number, DefaultDrumPadSpec> =
  DEFAULT_DRUM_PADS.reduce(
    (acc, spec) => {
      acc[spec.midi] = spec;
      return acc;
    },
    {} as Record<number, DefaultDrumPadSpec>,
  );

export function createDefaultDrumPads(): DawDrumPad[] {
  return DEFAULT_DRUM_PADS.map((spec) => ({
    midi: spec.midi,
    name: spec.name,
    sample: null,
    chokeGroup: spec.chokeGroup ?? null,
  }));
}

export function getResolvedDrumPads(
  existing?: DawDrumPad[] | null,
): DawDrumPad[] {
  const defaults = createDefaultDrumPads();
  if (!existing || existing.length === 0) return defaults;
  const byMidi = new Map(existing.map((p) => [p.midi, p]));
  return defaults.map((def) => {
    const saved = byMidi.get(def.midi);
    return saved ? { ...def, ...saved } : def;
  });
}

/** Check whether a given pad MIDI has a mapped zone inside a loaded whole-kit SFZ */
export function findSfzZoneForDrumMidi(
  kit: DawSampleInstrument | null,
  midi: number,
): string | null {
  if (!kit || kit.format !== 'sfz') return null;
  const match = kit.zones.find((z) => midi >= z.loNote && midi <= z.hiNote);
  if (!match) return null;
  return match.filename.replace(/\.[^.]+$/, '');
}
