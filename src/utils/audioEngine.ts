import type {
  DawDrumPad,
  DawLine,
  DawMixSettings,
  DawNoteEvent,
  DawSampleInstrument,
  DawSampleZone,
  DawTrack,
  SoundArtifact,
} from '../../shared/types';
import { DRUM_PAD_BY_MIDI, type DefaultDrumPadSpec } from './drumPresets';

export const DEFAULT_MIX: DawMixSettings = { volume: 1, pan: 0 };

export function normalizeMix(mix?: DawMixSettings | null): DawMixSettings {
  return {
    volume:
      typeof mix?.volume === 'number' && Number.isFinite(mix.volume)
        ? Math.max(0, Math.min(1.5, mix.volume))
        : 1,
    pan:
      typeof mix?.pan === 'number' && Number.isFinite(mix.pan)
        ? Math.max(-1, Math.min(1, mix.pan))
        : 0,
  };
}

export function isMixModified(mix?: DawMixSettings | null): boolean {
  if (!mix) return false;
  return Math.abs(mix.volume - 1) > 0.005 || Math.abs(mix.pan) > 0.005;
}

export function formatMixValues(mix?: DawMixSettings | null): string {
  const m = normalizeMix(mix);
  const parts: string[] = [];
  const volPct = Math.round(m.volume * 100);
  const panPct = Math.round(m.pan * 100);
  if (Math.abs(m.volume - 1) > 0.005) parts.push(`Vol ${volPct}%`);
  if (Math.abs(m.pan) > 0.005) {
    parts.push(`Pan ${panPct < 0 ? `${Math.abs(panPct)}L` : `${panPct}R`}`);
  }
  return parts.join(', ') || 'Default';
}

export interface MixHoverInfo {
  isMixed: boolean;
  lines: string[];
}

export function getSoundMixInfo(artifact: SoundArtifact): MixHoverInfo {
  const lines: string[] = [];
  if (isMixModified(artifact.mix)) {
    lines.push(`Sound: ${formatMixValues(artifact.mix)}`);
  }

  let nestedTracks = 0;
  let nestedLines = 0;
  let nestedLayers = 0;
  let nestedNotes = 0;

  for (const t of artifact.tracks) {
    if (isMixModified(t.mix)) nestedTracks++;
    for (const l of t.lines) {
      if (isMixModified(l.mix)) nestedLines++;
      if (l.layerMix) {
        for (const lm of Object.values(l.layerMix)) {
          if (isMixModified(lm)) nestedLayers++;
        }
      }
      for (const s of l.segments) {
        for (const n of s.notes) {
          if (isMixModified(n.mix)) nestedNotes++;
        }
      }
    }
  }

  if (nestedTracks > 0)
    lines.push(
      `Nested Track${nestedTracks > 1 ? 's' : ''}: ${nestedTracks} mixed`,
    );
  if (nestedLines > 0)
    lines.push(`Nested Line${nestedLines > 1 ? 's' : ''}: ${nestedLines} mixed`);
  if (nestedLayers > 0)
    lines.push(
      `Nested Layer${nestedLayers > 1 ? 's' : ''}: ${nestedLayers} mixed`,
    );
  if (nestedNotes > 0)
    lines.push(`Nested Note${nestedNotes > 1 ? 's' : ''}: ${nestedNotes} mixed`);

  return { isMixed: lines.length > 0, lines };
}

export function getTrackMixInfo(
  track: DawTrack,
  soundMix?: DawMixSettings,
): MixHoverInfo {
  const lines: string[] = [];
  if (isMixModified(soundMix)) {
    lines.push(`Sound: ${formatMixValues(soundMix)}`);
  }
  if (isMixModified(track.mix)) {
    lines.push(`Track: ${formatMixValues(track.mix)}`);
  }

  let nestedLines = 0;
  let nestedLayers = 0;
  let nestedNotes = 0;
  for (const l of track.lines) {
    if (isMixModified(l.mix)) nestedLines++;
    if (l.layerMix) {
      for (const lm of Object.values(l.layerMix)) {
        if (isMixModified(lm)) nestedLayers++;
      }
    }
    for (const s of l.segments) {
      for (const n of s.notes) {
        if (isMixModified(n.mix)) nestedNotes++;
      }
    }
  }

  if (nestedLines > 0)
    lines.push(`Nested Line${nestedLines > 1 ? 's' : ''}: ${nestedLines} mixed`);
  if (nestedLayers > 0)
    lines.push(
      `Nested Layer${nestedLayers > 1 ? 's' : ''}: ${nestedLayers} mixed`,
    );
  if (nestedNotes > 0)
    lines.push(`Nested Note${nestedNotes > 1 ? 's' : ''}: ${nestedNotes} mixed`);

  return { isMixed: lines.length > 0, lines };
}

export function getLineMixInfo(
  line: DawLine,
  soundMix?: DawMixSettings,
  trackMix?: DawMixSettings,
): MixHoverInfo {
  const lines: string[] = [];
  if (isMixModified(soundMix)) {
    lines.push(`Sound: ${formatMixValues(soundMix)}`);
  }
  if (isMixModified(trackMix)) {
    lines.push(`Track: ${formatMixValues(trackMix)}`);
  }
  if (isMixModified(line.mix)) {
    lines.push(`Line: ${formatMixValues(line.mix)}`);
  }

  let nestedLayers = 0;
  let nestedNotes = 0;
  if (line.layerMix) {
    for (const lm of Object.values(line.layerMix)) {
      if (isMixModified(lm)) nestedLayers++;
    }
  }
  for (const s of line.segments) {
    for (const n of s.notes) {
      if (isMixModified(n.mix)) nestedNotes++;
    }
  }

  if (nestedLayers > 0)
    lines.push(
      `Nested Layer${nestedLayers > 1 ? 's' : ''}: ${nestedLayers} mixed`,
    );
  if (nestedNotes > 0)
    lines.push(`Nested Note${nestedNotes > 1 ? 's' : ''}: ${nestedNotes} mixed`);

  return { isMixed: lines.length > 0, lines };
}

export function getLayerMixInfo(
  line: DawLine,
  lane: number,
  soundMix?: DawMixSettings,
  trackMix?: DawMixSettings,
): MixHoverInfo {
  const lines: string[] = [];
  if (isMixModified(soundMix)) {
    lines.push(`Sound: ${formatMixValues(soundMix)}`);
  }
  if (isMixModified(trackMix)) {
    lines.push(`Track: ${formatMixValues(trackMix)}`);
  }
  if (isMixModified(line.mix)) {
    lines.push(`Line: ${formatMixValues(line.mix)}`);
  }
  const layerMix = line.layerMix?.[String(lane)];
  if (isMixModified(layerMix)) {
    lines.push(`Layer ${lane + 1}: ${formatMixValues(layerMix)}`);
  }

  let nestedNotes = 0;
  for (const s of line.segments) {
    if (s.lane !== lane) continue;
    for (const n of s.notes) {
      if (isMixModified(n.mix)) nestedNotes++;
    }
  }
  if (nestedNotes > 0)
    lines.push(`Nested Note${nestedNotes > 1 ? 's' : ''}: ${nestedNotes} mixed`);

  return { isMixed: lines.length > 0, lines };
}

export function getNoteMixInfo(
  note: DawNoteEvent,
  lane: number,
  line: DawLine,
  soundMix?: DawMixSettings,
  trackMix?: DawMixSettings,
): MixHoverInfo {
  const lines: string[] = [];
  if (isMixModified(soundMix)) {
    lines.push(`Sound: ${formatMixValues(soundMix)}`);
  }
  if (isMixModified(trackMix)) {
    lines.push(`Track: ${formatMixValues(trackMix)}`);
  }
  if (isMixModified(line.mix)) {
    lines.push(`Line: ${formatMixValues(line.mix)}`);
  }
  const layerMix = line.layerMix?.[String(lane)];
  if (isMixModified(layerMix)) {
    lines.push(`Layer ${lane + 1}: ${formatMixValues(layerMix)}`);
  }
  if (isMixModified(note.mix)) {
    lines.push(`Note: ${formatMixValues(note.mix)}`);
  }
  return { isMixed: lines.length > 0, lines };
}

export function composeMix(
  ...layers: Array<DawMixSettings | null | undefined>
): DawMixSettings {
  let volume = 1;
  let pan = 0;
  for (const m of layers) {
    if (!m) continue;
    volume *= Math.max(0, Math.min(1.5, m.volume));
    pan += Math.max(-1, Math.min(1, m.pan));
  }
  return {
    volume: Math.max(0, Math.min(2, volume)),
    pan: Math.max(-1, Math.min(1, pan)),
  };
}

const NOTE_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export function midiToName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[midi % 12]}${octave}`;
}

export function isBlackKey(midi: number): boolean {
  const pc = midi % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface LiveVoiceHandle {
  stop: () => void;
  setPressure: (pressure: number) => void;
}

/** Natural piano-like velocity response curve (soft touches stay delicate, hard strikes punch) */
function velocityToGain(velocity: number): number {
  const clamped = Math.max(0.01, Math.min(1, velocity));
  return Math.pow(clamped, 1.65);
}

/** Compute SFZ lowpass cutoff in Hz (SFZ cutoff_oncc131 is specified in cents, not Hz) */
function computeSfzCutoffHz(zone: DawSampleZone, velocity: number): number | null {
  if (!zone.cutoff || zone.cutoff <= 0) return null;
  const velScale = Math.min(1, Math.max(0, velocity * 1.15));
  const cents = (zone.cutoffVel ?? 2400) * velScale;
  const freq = zone.cutoff * Math.pow(2, cents / 1200);
  if (freq >= 15000) return null;
  return Math.max(600, Math.min(18000, freq));
}

class DawAudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private scheduledStops = new Set<() => void>();
  private activeChokeStops = new Map<string, Set<() => void>>();

  private getNoiseBuffer(): AudioBuffer {
    const ctx = this.getContext();
    if (!this.noiseBuffer) {
      const length = ctx.sampleRate * 1.5;
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.noiseBuffer;
  }

  private chokeGroupNow(chokeGroup: string) {
    const set = this.activeChokeStops.get(chokeGroup);
    if (!set) return;
    for (const stop of Array.from(set)) {
      stop();
    }
    set.clear();
  }

  private registerChokeStop(chokeGroup: string, stopFn: () => void) {
    let set = this.activeChokeStops.get(chokeGroup);
    if (!set) {
      set = new Set();
      this.activeChokeStops.set(chokeGroup, set);
    }
    set.add(stopFn);
  }

  getContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      // Master safety limiter prevents digital clipping/crinkling on chords and loud notes
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      limiter.connect(this.ctx.destination);
      this.masterBus = limiter;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getOutputNode(): AudioNode {
    const ctx = this.getContext();
    return this.masterBus ?? ctx.destination;
  }

  async preloadInstrument(
    instrument: DawSampleInstrument | null,
  ): Promise<void> {
    if (!instrument) return;
    await Promise.all(
      instrument.zones.map((z) => this.loadZoneBuffer(z.url)),
    );
  }

  private async loadZoneBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) return cached;

    const inFlight = this.loadingPromises.get(url);
    if (inFlight) return inFlight;

    const promise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const ctx = this.getContext();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        this.bufferCache.set(url, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(url);
      }
    })();

    this.loadingPromises.set(url, promise);
    return promise;
  }

  private pickZone(
    instrument: DawSampleInstrument,
    midi: number,
    velocity = 0.85,
  ): { zone: DawSampleZone; buffer: AudioBuffer } | null {
    const vel127 = Math.max(0, Math.min(127, Math.round(velocity * 127)));
    const keyMatches = instrument.zones.filter(
      (z) =>
        midi >= z.loNote &&
        midi <= z.hiNote &&
        this.bufferCache.has(z.url),
    );
    const velMatches = keyMatches.filter(
      (z) => vel127 >= (z.loVel ?? 0) && vel127 <= (z.hiVel ?? 127),
    );
    const pool =
      velMatches.length > 0
        ? velMatches
        : keyMatches.length > 0
          ? keyMatches
          : instrument.zones.filter((z) => this.bufferCache.has(z.url));

    if (pool.length === 0) return null;
    let best = pool[0];
    let bestScore =
      Math.abs(midi - best.rootNote) * 10 +
      Math.abs(vel127 - ((best.loVel ?? 0) + (best.hiVel ?? 127)) / 2) * 0.05;
    for (let i = 1; i < pool.length; i++) {
      const z = pool[i];
      const score =
        Math.abs(midi - z.rootNote) * 10 +
        Math.abs(vel127 - ((z.loVel ?? 0) + (z.hiVel ?? 127)) / 2) * 0.05;
      if (score < bestScore) {
        best = z;
        bestScore = score;
      }
    }
    const buffer = this.bufferCache.get(best.url);
    return buffer ? { zone: best, buffer } : null;
  }

  /** Play a live note immediately and return a voice handle (stop + real-time key pressure) */
  noteOn(
    midi: number,
    instrument: DawSampleInstrument | null,
    velocity = 0.85,
    volume = 0.85,
    pan = 0,
  ): LiveVoiceHandle {
    const ctx = this.getContext();
    const outNode = this.getOutputNode();
    const now = ctx.currentTime;
    const curvedVel = velocityToGain(velocity);
    const baseGain = Math.max(0.0001, Math.min(1.2, curvedVel * volume * 0.85));
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
    panner.connect(outNode);

    if (instrument) {
      const picked = this.pickZone(instrument, midi, velocity);
      if (picked) {
        const { zone, buffer } = picked;
        if (zone.pan) {
          panner.pan.setValueAtTime(
            Math.max(-1, Math.min(1, pan + zone.pan)),
            now,
          );
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const cents = zone.tune ?? 0;
        src.playbackRate.value = Math.pow(
          2,
          (midi - zone.rootNote + cents / 100) / 12,
        );

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(baseGain, now + 0.006);

        let filter: BiquadFilterNode | null = null;
        const cutoffHz = computeSfzCutoffHz(zone, velocity);
        if (cutoffHz !== null) {
          filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(cutoffHz, now);
          src.connect(filter);
          filter.connect(gain);
        } else {
          src.connect(gain);
        }
        gain.connect(panner);

        const offsetSec =
          zone.offset && zone.offset > 0
            ? Math.min(buffer.duration - 0.01, zone.offset / buffer.sampleRate)
            : 0;
        src.start(now, Math.max(0, offsetSec));

        const relSec = Math.max(0.08, Math.min(1.5, zone.releaseSec ?? 0.35));
        let released = false;
        return {
          setPressure: (pressure: number) => {
            if (released) return;
            const p = Math.max(0, Math.min(1, pressure));
            const target = Math.max(
              0.0001,
              Math.min(1.3, baseGain * (1 + p * 0.35)),
            );
            gain.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
            if (filter) {
              const targetFreq =
                computeSfzCutoffHz(zone, Math.min(1, velocity + p * 0.4)) ??
                18000;
              filter.frequency.setTargetAtTime(
                targetFreq,
                ctx.currentTime,
                0.025,
              );
            }
          },
          stop: () => {
            if (released) return;
            released = true;
            if (zone.oneShot) return;
            const t = ctx.currentTime;
            gain.gain.cancelScheduledValues(t);
            gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + relSec);
            try {
              src.stop(t + relSec + 0.03);
            } catch {
              // already stopped
            }
          },
        };
      }
    }

    // Built-in warm electric-piano fallback synth (velocity + pressure sensitive filter & gain)
    const freq = midiToFreq(midi);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    const baseCutoff = Math.min(8200, freq * (2.4 + curvedVel * 5.2));
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(baseCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(480, baseCutoff * 0.42),
      now + 0.55,
    );

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.12 + curvedVel * 0.16;

    const env = ctx.createGain();
    const sustainGain = Math.max(0.0001, baseGain * 0.24);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(
      Math.max(0.0001, baseGain * 0.46),
      now + 0.008,
    );
    env.gain.exponentialRampToValueAtTime(sustainGain, now + 0.35);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(panner);

    osc1.start(now);
    osc2.start(now);

    let released = false;
    return {
      setPressure: (pressure: number) => {
        if (released) return;
        const p = Math.max(0, Math.min(1, pressure));
        const t = ctx.currentTime;
        const targetGain = Math.max(
          0.0001,
          Math.min(1.5, sustainGain * (1 + p * 0.65)),
        );
        const targetCutoff = Math.min(9500, baseCutoff * (0.65 + p * 1.1));
        env.gain.setTargetAtTime(targetGain, t, 0.02);
        filter.frequency.setTargetAtTime(targetCutoff, t, 0.025);
      },
      stop: () => {
        if (released) return;
        released = true;
        const t = ctx.currentTime;
        env.gain.cancelScheduledValues(t);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        try {
          osc1.stop(t + 0.18);
          osc2.stop(t + 0.18);
        } catch {
          // already stopped
        }
      },
    };
  }

  /** Schedule a note at an offset (in seconds from now) for timeline playback */
  scheduleNote(
    midi: number,
    offsetSec: number,
    durationSec: number,
    instrument: DawSampleInstrument | null,
    velocity = 0.85,
    volume = 0.85,
    pan = 0,
  ): void {
    const ctx = this.getContext();
    const outNode = this.getOutputNode();
    const startAt = ctx.currentTime + Math.max(0, offsetSec);
    const endAt = startAt + Math.max(0.05, durationSec);
    const curvedVel = velocityToGain(velocity);
    const gainLevel = Math.max(
      0.0001,
      Math.min(1.2, curvedVel * volume * 0.85),
    );
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startAt);
    panner.connect(outNode);

    if (instrument) {
      const picked = this.pickZone(instrument, midi, velocity);
      if (picked) {
        const { zone, buffer } = picked;
        if (zone.pan) {
          panner.pan.setValueAtTime(
            Math.max(-1, Math.min(1, pan + zone.pan)),
            startAt,
          );
        }

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const cents = zone.tune ?? 0;
        src.playbackRate.value = Math.pow(
          2,
          (midi - zone.rootNote + cents / 100) / 12,
        );

        const gain = ctx.createGain();
        const relSec = Math.max(0.08, Math.min(1.5, zone.releaseSec ?? 0.35));
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.linearRampToValueAtTime(gainLevel, startAt + 0.006);
        if (!zone.oneShot) {
          gain.gain.setValueAtTime(
            gainLevel,
            Math.max(startAt + 0.01, endAt - 0.02),
          );
          gain.gain.exponentialRampToValueAtTime(0.0001, endAt + relSec);
        }

        const cutoffHz = computeSfzCutoffHz(zone, velocity);
        if (cutoffHz !== null) {
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(cutoffHz, startAt);
          src.connect(filter);
          filter.connect(gain);
        } else {
          src.connect(gain);
        }
        gain.connect(panner);

        const offsetS =
          zone.offset && zone.offset > 0
            ? Math.min(buffer.duration - 0.01, zone.offset / buffer.sampleRate)
            : 0;
        src.start(startAt, Math.max(0, offsetS));
        if (!zone.oneShot) {
          src.stop(endAt + relSec + 0.04);
        }

        const stopFn = () => {
          try {
            src.stop();
          } catch {
            // ignore
          }
          gain.disconnect();
          panner.disconnect();
          this.scheduledStops.delete(stopFn);
        };
        this.scheduledStops.add(stopFn);
        src.onended = () => {
          panner.disconnect();
          this.scheduledStops.delete(stopFn);
        };
        return;
      }
    }

    const freq = midiToFreq(midi);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startAt);
    osc2.frequency.setValueAtTime(freq * 2, startAt);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(7200, freq * 6), startAt);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.18;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(gainLevel * 0.42, startAt + 0.008);
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, gainLevel * 0.2),
      Math.max(startAt + 0.05, endAt),
    );
    env.gain.exponentialRampToValueAtTime(0.0001, endAt + 0.14);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(panner);

    osc1.start(startAt);
    osc2.start(startAt);
    osc1.stop(endAt + 0.16);
    osc2.stop(endAt + 0.16);

    const stopFn = () => {
      try {
        osc1.stop();
        osc2.stop();
      } catch {
        // ignore
      }
      env.disconnect();
      panner.disconnect();
      this.scheduledStops.delete(stopFn);
    };
    this.scheduledStops.add(stopFn);
    osc1.onended = () => {
      panner.disconnect();
      this.scheduledStops.delete(stopFn);
    };
  }

  stopAllScheduled(): void {
    for (const stop of Array.from(this.scheduledStops)) {
      stop();
    }
    this.scheduledStops.clear();
  }

  /** Synthesize a clean built-in drum sound at `startAt` into `dest` */
  private playSynthDrum(
    kind: DefaultDrumPadSpec['synthKind'],
    startAt: number,
    gainLevel: number,
    dest: AudioNode,
    chokeGroup?: string | null,
    trackScheduled = false,
  ): void {
    const ctx = this.getContext();
    const outGain = ctx.createGain();
    outGain.gain.setValueAtTime(Math.max(0.0001, gainLevel), startAt);
    outGain.connect(dest);

    const stopHandles: Array<() => void> = [];
    const stopAll = () => {
      const t = ctx.currentTime;
      outGain.gain.cancelScheduledValues(t);
      outGain.gain.setValueAtTime(Math.max(0.0001, outGain.gain.value), t);
      outGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
      for (const fn of stopHandles) fn();
      if (trackScheduled) this.scheduledStops.delete(stopAll);
    };

    if (chokeGroup) {
      this.registerChokeStop(chokeGroup, stopAll);
    }
    if (trackScheduled) {
      this.scheduledStops.add(stopAll);
    }

    const addOsc = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      dur: number,
      amp: number,
      fDecay = dur * 0.45,
    ) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, startAt);
      if (fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, fEnd),
          startAt + fDecay,
        );
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0001, amp), startAt);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
      osc.connect(g);
      g.connect(outGain);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.02);
      stopHandles.push(() => {
        try {
          osc.stop(ctx.currentTime + 0.03);
        } catch {
          // ignore
        }
      });
    };

    const addNoise = (
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      dur: number,
      amp: number,
      delay = 0,
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer();
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(freq, startAt + delay);
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.0001, amp), startAt + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + delay + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(outGain);
      src.start(startAt + delay);
      src.stop(startAt + delay + dur + 0.02);
      stopHandles.push(() => {
        try {
          src.stop(ctx.currentTime + 0.03);
        } catch {
          // ignore
        }
      });
    };

    switch (kind) {
      case 'kick':
        addOsc('sine', 155, 42, 0.38, 1.0, 0.09);
        addOsc('triangle', 120, 48, 0.09, 0.45, 0.04);
        break;
      case 'rim':
        addOsc('triangle', 520, 380, 0.055, 0.75, 0.02);
        addNoise('bandpass', 2200, 3.0, 0.035, 0.45);
        break;
      case 'snare':
        addOsc('triangle', 210, 115, 0.14, 0.65, 0.06);
        addNoise('highpass', 1100, 0.8, 0.22, 0.75);
        break;
      case 'clap':
        addNoise('bandpass', 1500, 1.4, 0.045, 0.55, 0);
        addNoise('bandpass', 1650, 1.4, 0.045, 0.55, 0.014);
        addNoise('bandpass', 1550, 1.2, 0.18, 0.7, 0.028);
        break;
      case 'closedHat':
        addNoise('highpass', 7200, 0.9, 0.065, 0.55);
        break;
      case 'pedalHat':
        addNoise('highpass', 6200, 1.1, 0.11, 0.5);
        break;
      case 'openHat':
        addNoise('highpass', 6800, 0.7, 0.48, 0.6);
        break;
      case 'lowTom':
        addOsc('sine', 125, 68, 0.34, 0.9, 0.14);
        break;
      case 'midTom':
        addOsc('sine', 180, 102, 0.28, 0.85, 0.12);
        break;
      case 'highTom':
        addOsc('sine', 245, 145, 0.24, 0.85, 0.1);
        break;
      case 'shaker':
        addNoise('bandpass', 8400, 2.2, 0.09, 0.45);
        break;
      case 'cowbell':
        addOsc('square', 540, 540, 0.22, 0.32);
        addOsc('square', 800, 800, 0.22, 0.28);
        break;
      case 'crash':
        addNoise('highpass', 4200, 0.5, 1.15, 0.65);
        break;
      case 'ride':
        addNoise('bandpass', 6400, 2.4, 0.85, 0.5);
        addOsc('triangle', 920, 910, 0.35, 0.14);
        break;
      case 'perc1':
        addOsc('sine', 420, 190, 0.15, 0.75, 0.06);
        break;
      case 'perc2':
        addOsc('triangle', 680, 290, 0.12, 0.65, 0.05);
        break;
    }
  }

  /**
   * Play or schedule a drum pad hit:
   * 1. If the pad has its own assigned sample -> play it at native pitch (1.0x) as a one-shot.
   * 2. Else if a whole-kit SFZ is loaded -> play matching SFZ zone (or stay silent if unmapped!).
   * 3. Else -> play the built-in synthesized 16-piece drum kit sound.
   */
  triggerDrumPad(
    midi: number,
    pad: DawDrumPad | undefined,
    kitInstrument: DawSampleInstrument | null,
    velocity = 0.85,
    volume = 0.9,
    pan = 0,
    offsetSec = 0,
  ): void {
    const ctx = this.getContext();
    const outNode = this.getOutputNode();
    const startAt = ctx.currentTime + Math.max(0, offsetSec);
    const curvedVel = velocityToGain(velocity);
    const gainLevel = Math.max(
      0.0001,
      Math.min(1.25, curvedVel * volume * 0.9),
    );
    const chokeGroup = pad?.chokeGroup ?? DRUM_PAD_BY_MIDI[midi]?.chokeGroup;

    if (offsetSec === 0 && chokeGroup) {
      this.chokeGroupNow(chokeGroup);
    }

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startAt);
    panner.connect(outNode);

    // 1. Per-pad assigned one-shot sample
    if (pad?.sample) {
      const picked = this.pickZone(pad.sample, pad.sample.zones[0]?.rootNote ?? midi, velocity);
      if (picked) {
        this.playDrumBuffer(
          picked.buffer,
          picked.zone,
          startAt,
          gainLevel,
          panner,
          1.0, // native pitch one-shot
          chokeGroup,
          offsetSec > 0,
        );
        return;
      }
    }

    // 2. Whole-kit SFZ (if loaded, ONLY pads mapped in the kit sound; unmapped pads stay silent)
    if (kitInstrument && kitInstrument.format === 'sfz') {
      const vel127 = Math.max(0, Math.min(127, Math.round(velocity * 127)));
      const keyMatches = kitInstrument.zones.filter(
        (z) =>
          midi >= z.loNote &&
          midi <= z.hiNote &&
          this.bufferCache.has(z.url),
      );
      if (keyMatches.length === 0) return; // unmapped pad stays empty/silent
      const velMatches = keyMatches.filter(
        (z) => vel127 >= (z.loVel ?? 0) && vel127 <= (z.hiVel ?? 127),
      );
      const chosen = velMatches[0] ?? keyMatches[0];
      const buffer = this.bufferCache.get(chosen.url);
      if (buffer) {
        const rate = Math.pow(
          2,
          (midi - chosen.rootNote + (chosen.tune ?? 0) / 100) / 12,
        );
        this.playDrumBuffer(
          buffer,
          chosen,
          startAt,
          gainLevel,
          panner,
          rate,
          chokeGroup,
          offsetSec > 0,
        );
      }
      return;
    }

    // 3. Built-in synthesized drum kit default
    const spec = DRUM_PAD_BY_MIDI[midi];
    if (spec) {
      this.playSynthDrum(
        spec.synthKind,
        startAt,
        gainLevel,
        panner,
        chokeGroup,
        offsetSec > 0,
      );
    }
  }

  private playDrumBuffer(
    buffer: AudioBuffer,
    zone: DawSampleZone,
    startAt: number,
    gainLevel: number,
    panner: StereoPannerNode,
    playbackRate: number,
    chokeGroup?: string | null,
    trackScheduled = false,
  ): void {
    const ctx = this.getContext();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(gainLevel, startAt + 0.003);

    src.connect(gain);
    gain.connect(panner);

    const offsetS =
      zone.offset && zone.offset > 0
        ? Math.min(buffer.duration - 0.01, zone.offset / buffer.sampleRate)
        : 0;
    src.start(startAt, Math.max(0, offsetS));

    const stopFn = () => {
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      try {
        src.stop(t + 0.04);
      } catch {
        // ignore
      }
      if (trackScheduled) this.scheduledStops.delete(stopFn);
    };

    if (chokeGroup) {
      this.registerChokeStop(chokeGroup, stopFn);
    }
    if (trackScheduled) {
      this.scheduledStops.add(stopFn);
      src.onended = () => {
        panner.disconnect();
        this.scheduledStops.delete(stopFn);
      };
    }
  }
}

export const dawAudio = new DawAudioEngine();
