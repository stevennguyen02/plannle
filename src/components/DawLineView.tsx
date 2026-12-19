import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Play,
  Square,
  Circle,
  Upload,
  Piano,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Library,
  SlidersHorizontal,
  Grid2x2,
  Repeat,
  Plus,
} from 'lucide-react';
import type {
  DawDrumPad,
  DawKeyGuide,
  DawLine,
  DawMixSettings,
  DawNoteEvent,
  DawSampleInstrument,
  DawSegment,
} from '../../shared/types';
import {
  composeMix,
  dawAudio,
  getLayerMixInfo,
  getLineMixInfo,
  isBlackKey,
  isMixModified,
  midiToName,
  type LiveVoiceHandle,
} from '../utils/audioEngine';
import {
  DRUM_PAD_BY_MIDI,
  getResolvedDrumPads,
} from '../utils/drumPresets';
import { midiManager } from '../utils/midiManager';
import {
  DawContextMenu,
  DawMixPanel,
  type DawContextMenuItem,
} from './DawMixPanel';
import { DawDrumPads } from './DawDrumPads';

const ROOT_LABELS = [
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

const SCALE_DEFS: Array<{
  id: DawKeyGuide['scale'];
  label: string;
  intervals: number[];
}> = [
  { id: 'major', label: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', label: 'Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'dorian', label: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'mixolydian', label: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  {
    id: 'pentatonic_maj',
    label: 'Maj Pent',
    intervals: [0, 2, 4, 7, 9],
  },
  {
    id: 'pentatonic_min',
    label: 'Min Pent',
    intervals: [0, 3, 5, 7, 10],
  },
  {
    id: 'harmonic_min',
    label: 'Harm Min',
    intervals: [0, 2, 3, 5, 7, 8, 11],
  },
];

function isMidiInKey(midi: number, guide: DawKeyGuide | null | undefined): boolean {
  if (!guide) return false;
  const def = SCALE_DEFS.find((s) => s.id === guide.scale);
  if (!def) return false;
  const pc = ((midi % 12) - guide.root + 12) % 12;
  return def.intervals.includes(pc);
}

const SEGMENT_COLORS = [
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#fbbf24',
  '#f472b6',
  '#fb7185',
];

const PX_PER_SEC = 96;
const LANE_HEIGHT = 68;
const PIANO_VIEW_MIN_MIDI = 12; // C0
const PIANO_VIEW_MAX_MIDI = 108; // C8
const PIANO_ROW_H = 15;

// QWERTY piano mapping (deliberately leaves KeyS free for Start/Stop recording!)
const QWERTY_OFFSETS: Record<string, number> = {
  KeyZ: 0, // C
  KeyA: 1, // C#
  KeyX: 2, // D
  KeyD: 3, // D# (wait: S is reserved for Record!)
  KeyC: 4, // E
  KeyV: 5, // F
  KeyF: 6, // F#
  KeyB: 7, // G
  KeyG: 8, // G#
  KeyN: 9, // A
  KeyH: 10, // A#
  KeyM: 11, // B
  Comma: 12, // C+1
};

interface DawLineViewProps {
  trackName: string;
  line: DawLine;
  bpm: number;
  soundMix?: DawMixSettings;
  trackMix?: DawMixSettings;
  onUpdateLine: (updated: DawLine) => void;
  onBack: () => void;
}

export const DawLineView: React.FC<DawLineViewProps> = ({
  trackName,
  line,
  bpm,
  soundMix,
  trackMix,
  onUpdateLine,
  onBack,
}) => {
  const [pianoView, setPianoView] = useState(false);
  const [recState, setRecState] = useState<'idle' | 'armed' | 'recording'>(
    'idle',
  );
  const isRecording = recState === 'recording';
  const isArmed = recState === 'armed';
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [loopHint, setLoopHint] = useState<string | null>(null);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [selectedLane, setSelectedLane] = useState(0);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [recLiveNotes, setRecLiveNotes] = useState<DawNoteEvent[]>([]);
  const [activeKeys, setActiveKeys] = useState<Set<number>>(new Set());
  const [baseOctave, setBaseOctave] = useState(2); // C2..C6 (4 octaves)
  const [sampleLibrary, setSampleLibrary] = useState<DawSampleInstrument[]>([]);
  const [sampleMenuOpen, setSampleMenuOpen] = useState(false);
  const [uploadingSamples, setUploadingSamples] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const sampleMenuRef = useRef<HTMLDivElement | null>(null);

  // Mix panel & right-click context menu state (Line / Layer / Note / Pad levels)
  const [mixTarget, setMixTarget] = useState<
    | { kind: 'line' }
    | { kind: 'layer'; lane: number }
    | { kind: 'note'; segId: string; noteId: string }
    | { kind: 'pad'; midi: number }
    | null
  >(null);

  const isDrums = line.mode === 'drums';
  const drumPads = useMemo(
    () => getResolvedDrumPads(line.drumPads),
    [line.drumPads],
  );
  const drumPadsRef = useRef<DawDrumPad[]>(drumPads);
  drumPadsRef.current = drumPads;
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    items: DawContextMenuItem[];
  } | null>(null);

  // Segment drag state
  const [draggingSeg, setDraggingSeg] = useState<{
    id: string;
    startX: number;
    startY: number;
    origStartSec: number;
    origLane: number;
    curStartSec: number;
    curLane: number;
  } | null>(null);

  // Segment right-edge resize state (expand/shrink block duration)
  const [resizingSeg, setResizingSeg] = useState<{
    id: string;
    startX: number;
    origDurationSec: number;
    curDurationSec: number;
  } | null>(null);

  // Piano View note drag state
  const [draggingNote, setDraggingNote] = useState<{
    segId: string;
    noteId: string;
    startX: number;
    startY: number;
    origAbsStart: number;
    origMidi: number;
    curAbsStart: number;
    curMidi: number;
  } | null>(null);
  const lastAuditionMidiRef = useRef<number | null>(null);

  // Refs for low-latency recording & playback
  const lineRef = useRef(line);
  lineRef.current = line;
  const recStateRef = useRef<'idle' | 'armed' | 'recording'>(recState);
  recStateRef.current = recState;
  const recStartPerfRef = useRef<number>(0);
  const recNotesRef = useRef<DawNoteEvent[]>([]);
  const openRecNotesRef = useRef<
    Map<number, { id: string; startSec: number; velocity: number }>
  >(new Map());
  const liveVoicesRef = useRef<Map<number, LiveVoiceHandle>>(new Map());
  const mouseDownKeyRef = useRef<number | null>(null);
  const playRafRef = useRef<number>(0);
  const recRafRef = useRef<number>(0);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll Piano View vertically to center on recorded notes (or C4) when opened
  useEffect(() => {
    if (!pianoView) return;
    const container = timelineScrollRef.current;
    if (!container) return;

    let sumMidi = 0;
    let count = 0;
    for (const seg of lineRef.current.segments) {
      for (const n of seg.notes) {
        sumMidi += n.midi;
        count++;
      }
    }
    const targetMidi = count > 0 ? Math.round(sumMidi / count) : 60; // C4 default
    const rowIdx = PIANO_VIEW_MAX_MIDI - targetMidi;
    const targetY = Math.max(
      0,
      rowIdx * PIANO_ROW_H - container.clientHeight / 2 + PIANO_ROW_H / 2,
    );
    container.scrollTop = targetY;
  }, [pianoView]);

  // Preload line instruments, drum kit, per-pad samples, and all segment instruments
  useEffect(() => {
    void dawAudio.preloadInstrument(line.instrument);
    if (line.drumKit) void dawAudio.preloadInstrument(line.drumKit);
    if (line.drumPads) {
      for (const pad of line.drumPads) {
        if (pad.sample) void dawAudio.preloadInstrument(pad.sample);
      }
    }
    for (const seg of line.segments) {
      if (seg.instrument) void dawAudio.preloadInstrument(seg.instrument);
      if (seg.drumPads) {
        for (const pad of seg.drumPads) {
          if (pad.sample) void dawAudio.preloadInstrument(pad.sample);
        }
      }
    }
  }, [line.instrument, line.drumKit, line.drumPads, line.segments]);

  // Load persistent local Sample Library on mount
  useEffect(() => {
    let cancelled = false;
    window.plannle.listSampleLibrary().then((list) => {
      if (!cancelled) setSampleLibrary(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close sample list dropdown on outside click
  useEffect(() => {
    if (!sampleMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        sampleMenuRef.current &&
        !sampleMenuRef.current.contains(e.target as Node)
      ) {
        setSampleMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [sampleMenuOpen]);

  // Compute total duration of line across all segments
  const totalDurationSec = useMemo(() => {
    let maxEnd = 0;
    for (const seg of line.segments) {
      maxEnd = Math.max(maxEnd, seg.startSec + seg.durationSec);
    }
    return maxEnd;
  }, [line.segments]);

  const playheadSecRef = useRef(playheadSec);
  playheadSecRef.current = playheadSec;
  const selectedLaneRef = useRef(selectedLane);
  selectedLaneRef.current = selectedLane;
  const loopEnabledRef = useRef(loopEnabled);
  loopEnabledRef.current = loopEnabled;
  const selectedSegIdRef = useRef(selectedSegId);
  selectedSegIdRef.current = selectedSegId;
  const recOriginSecRef = useRef(0);
  const activeLoopSegRef = useRef<DawSegment | null>(null);
  const loopPassCountRef = useRef(0);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const transportClockRef = useRef<{
    looping: boolean;
    rangeStart: number;
    rangeEnd: number;
    passStartPerf: number;
    passInitialOffset: number;
  } | null>(null);

  /** Compute exact sub-millisecond playhead position from the shared Play/Record clock */
  const getLivePlayheadSec = useCallback((): number => {
    const clk = transportClockRef.current;
    if ((isPlayingRef.current || recStateRef.current === 'recording') && clk) {
      const elapsed =
        clk.passInitialOffset + (performance.now() - clk.passStartPerf) / 1000;
      const len = Math.max(0.1, clk.rangeEnd - clk.rangeStart);
      if (clk.looping) {
        return clk.rangeStart + (elapsed % len);
      }
      return clk.rangeStart + elapsed;
    }
    if (recStateRef.current === 'recording') {
      return (
        recOriginSecRef.current +
        Math.max(0, (performance.now() - recStartPerfRef.current) / 1000)
      );
    }
    return playheadSecRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    cancelAnimationFrame(playRafRef.current);
    dawAudio.stopAllScheduled();
    transportClockRef.current = null;
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  /** Schedule all existing segments overlapping `[fromSec, untilSec)` */
  const scheduleExistingRange = useCallback(
    (curr: DawLine, fromSec: number, untilSec?: number): number => {
      let maxEnd = 0;
      const defaultPads = getResolvedDrumPads(curr.drumPads);
      for (const seg of curr.segments) {
        maxEnd = Math.max(maxEnd, seg.startSec + seg.durationSec);
        const layerMix = curr.layerMix?.[String(seg.lane)];
        const segMode = seg.mode ?? curr.mode ?? 'piano';
        const segInstrument =
          seg.instrument !== undefined
            ? seg.instrument
            : segMode === 'drums'
              ? (curr.drumKit ?? null)
              : curr.instrument;
        const segPads = seg.drumPads
          ? getResolvedDrumPads(seg.drumPads)
          : defaultPads;
        const padByMidi = new Map(segPads.map((p) => [p.midi, p]));

        for (const note of seg.notes) {
          const absStart = seg.startSec + note.startSec;
          if (absStart + note.durationSec <= fromSec) continue;
          if (untilSec !== undefined && absStart >= untilSec) continue;
          const offset = Math.max(0, absStart - fromSec);
          const rawEnd = absStart + note.durationSec;
          const cappedEnd =
            untilSec !== undefined ? Math.min(rawEnd, untilSec) : rawEnd;
          const clippedDur = Math.max(
            0.05,
            cappedEnd - Math.max(absStart, fromSec),
          );

          if (segMode === 'drums') {
            if (absStart < fromSec - 0.01) continue;
            const pad = padByMidi.get(note.midi);
            const eff = composeMix(
              soundMix,
              trackMix,
              curr.mix,
              layerMix,
              pad?.mix,
              note.mix,
            );
            dawAudio.triggerDrumPad(
              note.midi,
              pad,
              segInstrument,
              note.velocity,
              eff.volume,
              eff.pan,
              offset,
            );
          } else {
            const eff = composeMix(
              soundMix,
              trackMix,
              curr.mix,
              layerMix,
              note.mix,
            );
            dawAudio.scheduleNote(
              note.midi,
              offset,
              clippedDur,
              segInstrument,
              note.velocity,
              eff.volume,
              eff.pan,
            );
          }
        }
      }
      return maxEnd;
    },
    [soundMix, trackMix],
  );

  const scheduleExistingFrom = useCallback(
    (curr: DawLine, fromSec: number): number =>
      scheduleExistingRange(curr, fromSec, undefined),
    [scheduleExistingRange],
  );

  /** Schedule notes recorded in earlier passes of the current loop recording */
  const scheduleLoopOverdubNotes = useCallback(
    (notes: DawNoteEvent[], curr: DawLine, targetLane: number) => {
      const activeMode = curr.mode ?? 'piano';
      const activeInst =
        activeMode === 'drums' ? (curr.drumKit ?? null) : curr.instrument;
      const pads = getResolvedDrumPads(curr.drumPads);
      const padByMidi = new Map(pads.map((p) => [p.midi, p]));
      const layerMix = curr.layerMix?.[String(targetLane)];

      for (const note of notes) {
        if (activeMode === 'drums') {
          const pad = padByMidi.get(note.midi);
          const eff = composeMix(
            soundMix,
            trackMix,
            curr.mix,
            layerMix,
            pad?.mix,
            note.mix,
          );
          dawAudio.triggerDrumPad(
            note.midi,
            pad,
            activeInst,
            note.velocity,
            eff.volume,
            eff.pan,
            note.startSec,
          );
        } else {
          const eff = composeMix(
            soundMix,
            trackMix,
            curr.mix,
            layerMix,
            note.mix,
          );
          dawAudio.scheduleNote(
            note.midi,
            note.startSec,
            note.durationSec,
            activeInst,
            note.velocity,
            eff.volume,
            eff.pan,
          );
        }
      }
    },
    [soundMix, trackMix],
  );

  const findLoopRecordTarget = useCallback((): DawSegment | null => {
    const curr = lineRef.current;
    if (selectedSegIdRef.current) {
      const sel = curr.segments.find((s) => s.id === selectedSegIdRef.current);
      if (sel) return sel;
    }
    // Fall back to an empty block on the focused layer, or any empty block
    const emptyOnLane = curr.segments.find(
      (s) => s.lane === selectedLaneRef.current && s.notes.length === 0,
    );
    if (emptyOnLane) return emptyOnLane;
    const anyEmpty = curr.segments.find((s) => s.notes.length === 0);
    return anyEmpty ?? null;
  }, []);

  const handlePlaceEmptyBlock = useCallback(
    (laneOverride?: number, startOverride?: number) => {
      const curr = lineRef.current;
      const lane = laneOverride ?? selectedLaneRef.current;
      const startSec = Number(
        Math.max(0, startOverride ?? playheadSecRef.current).toFixed(2),
      );
      const activeMode = curr.mode ?? 'piano';
      const emptySeg: DawSegment = {
        id: `seg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Region ${curr.segments.length + 1}`,
        startSec,
        durationSec: 4,
        lane,
        color: SEGMENT_COLORS[curr.segments.length % SEGMENT_COLORS.length],
        mode: activeMode,
        instrument:
          activeMode === 'drums' ? (curr.drumKit ?? null) : curr.instrument,
        ...(activeMode === 'drums'
          ? { drumPads: getResolvedDrumPads(curr.drumPads) }
          : {}),
        notes: [],
      };
      onUpdateLine({
        ...curr,
        segments: [...curr.segments, emptySeg],
      });
      setSelectedLane(lane);
      setSelectedSegId(emptySeg.id);
      setPlayheadSec(startSec);
      setLoopHint(null);
    },
    [onUpdateLine],
  );

  const startPlayback = useCallback(async () => {
    const curr = lineRef.current;
    if (curr.segments.length === 0) return;

    const toPreload: Array<DawSampleInstrument | null | undefined> = [
      curr.instrument,
      curr.drumKit,
      ...getResolvedDrumPads(curr.drumPads).map((p) => p.sample),
      ...curr.segments.flatMap((s) => [
        s.instrument,
        ...(s.drumPads ?? []).map((p) => p.sample),
      ]),
    ];
    await Promise.all(
      toPreload.map((inst) => dawAudio.preloadInstrument(inst ?? null)),
    );
    stopPlayback();

    const looping = loopEnabledRef.current;
    const selSeg = selectedSegIdRef.current
      ? curr.segments.find((s) => s.id === selectedSegIdRef.current)
      : null;

    if (looping) {
      const loopStart = selSeg ? selSeg.startSec : 0;
      const loopEnd = selSeg
        ? selSeg.startSec + selSeg.durationSec
        : totalDurationSec;
      const loopLen = loopEnd - loopStart;
      if (loopLen <= 0.1) return;

      let passStartPerf = performance.now();
      let initialOffset =
        playheadSecRef.current >= loopStart &&
        playheadSecRef.current < loopEnd - 0.05
          ? playheadSecRef.current - loopStart
          : 0;

      transportClockRef.current = {
        looping: true,
        rangeStart: loopStart,
        rangeEnd: loopEnd,
        passStartPerf,
        passInitialOffset: initialOffset,
      };
      scheduleExistingRange(curr, loopStart + initialOffset, loopEnd);
      isPlayingRef.current = true;
      setIsPlaying(true);
      setPlayheadSec(loopStart + initialOffset);

      const tick = () => {
        const elapsed =
          initialOffset + (performance.now() - passStartPerf) / 1000;
        if (elapsed >= loopLen) {
          // If punched-in recording during loop playback, finalize held notes at loop end & hear them on next pass
          if (recStateRef.current === 'recording') {
            for (const [midi, open] of openRecNotesRef.current.entries()) {
              recNotesRef.current.push({
                id: open.id,
                midi,
                startSec: Number(open.startSec.toFixed(3)),
                durationSec: Number(
                  Math.max(0.08, loopLen - open.startSec).toFixed(3),
                ),
                velocity: open.velocity,
              });
            }
            openRecNotesRef.current.clear();
            setRecLiveNotes([...recNotesRef.current]);
          }

          dawAudio.stopAllScheduled();
          initialOffset = 0;
          passStartPerf = performance.now();
          transportClockRef.current = {
            looping: true,
            rangeStart: loopStart,
            rangeEnd: loopEnd,
            passStartPerf,
            passInitialOffset: 0,
          };
          scheduleExistingRange(lineRef.current, loopStart, loopEnd);
          if (recStateRef.current === 'recording' && recNotesRef.current.length > 0) {
            const targetLane =
              activeLoopSegRef.current?.lane ?? selectedLaneRef.current;
            scheduleLoopOverdubNotes(
              recNotesRef.current,
              lineRef.current,
              targetLane,
            );
          }
          setPlayheadSec(loopStart);
        } else {
          setPlayheadSec(loopStart + elapsed);
          if (recStateRef.current === 'recording') {
            setRecElapsedSec(elapsed);
          }
        }
        playRafRef.current = requestAnimationFrame(tick);
      };
      playRafRef.current = requestAnimationFrame(tick);
      return;
    }

    const startFrom =
      playheadSecRef.current >= totalDurationSec - 0.05
        ? 0
        : Math.max(0, playheadSecRef.current);
    const maxEnd = scheduleExistingFrom(curr, startFrom);

    if (maxEnd <= startFrom + 0.05) return;
    const startPerf = performance.now();
    transportClockRef.current = {
      looping: false,
      rangeStart: startFrom,
      rangeEnd: maxEnd,
      passStartPerf: startPerf,
      passInitialOffset: 0,
    };
    isPlayingRef.current = true;
    setIsPlaying(true);
    setPlayheadSec(startFrom);

    const tick = () => {
      const elapsed = startFrom + (performance.now() - startPerf) / 1000;
      if (elapsed >= maxEnd + 0.15 && recStateRef.current !== 'recording') {
        stopPlayback();
        setPlayheadSec(0);
        return;
      }
      setPlayheadSec(elapsed);
      if (recStateRef.current === 'recording') {
        setRecElapsedSec(Math.max(0, elapsed - recOriginSecRef.current));
      }
      playRafRef.current = requestAnimationFrame(tick);
    };
    playRafRef.current = requestAnimationFrame(tick);
  }, [
    totalDurationSec,
    scheduleExistingFrom,
    scheduleExistingRange,
    scheduleLoopOverdubNotes,
    stopPlayback,
  ]);

  // Arm / Start / Stop Recording (`S` while playing punches in seamlessly on the shared playhead; while stopped, arms until first note)
  const armRecording = useCallback(() => {
    setLoopHint(null);

    if (loopEnabledRef.current) {
      const target = findLoopRecordTarget();
      if (!target) {
        setLoopHint('Place & size an empty block first for loop recording');
        return;
      }
      activeLoopSegRef.current = target;
      setSelectedSegId(target.id);
      setSelectedLane(target.lane);
      // Only move playhead into the region if it is currently outside the region bounds
      if (
        !isPlayingRef.current &&
        (playheadSecRef.current < target.startSec ||
          playheadSecRef.current >= target.startSec + target.durationSec - 0.05)
      ) {
        setPlayheadSec(target.startSec);
      }
    } else {
      activeLoopSegRef.current = null;
    }

    recNotesRef.current = [];
    openRecNotesRef.current.clear();
    setRecLiveNotes([]);
    loopPassCountRef.current = 0;

    // Seamless punch-in: if playback is already running, DO NOT stop or reset the playhead!
    if (isPlayingRef.current) {
      const loopSeg = loopEnabledRef.current ? activeLoopSegRef.current : null;
      const liveNow = getLivePlayheadSec();
      recOriginSecRef.current = loopSeg ? loopSeg.startSec : liveNow;
      recStartPerfRef.current = performance.now();
      setRecElapsedSec(Math.max(0, liveNow - recOriginSecRef.current));
      recStateRef.current = 'recording';
      setRecState('recording');
      return;
    }

    setRecElapsedSec(0);
    recStateRef.current = 'armed';
    setRecState('armed');
  }, [findLoopRecordTarget, getLivePlayheadSec]);

  const beginRecordingNow = useCallback(() => {
    const loopSeg = loopEnabledRef.current ? activeLoopSegRef.current : null;
    const curr = lineRef.current;

    if (loopSeg) {
      const loopStart = loopSeg.startSec;
      const loopEnd = loopSeg.startSec + loopSeg.durationSec;
      const loopLen = Math.max(0.25, loopSeg.durationSec);
      let initialOffset =
        playheadSecRef.current >= loopStart &&
        playheadSecRef.current < loopEnd - 0.05
          ? playheadSecRef.current - loopStart
          : 0;

      recOriginSecRef.current = loopStart;
      recStartPerfRef.current = performance.now();
      transportClockRef.current = {
        looping: true,
        rangeStart: loopStart,
        rangeEnd: loopEnd,
        passStartPerf: recStartPerfRef.current,
        passInitialOffset: initialOffset,
      };
      recStateRef.current = 'recording';
      setRecState('recording');
      setRecElapsedSec(initialOffset);
      setPlayheadSec(loopStart + initialOffset);

      dawAudio.stopAllScheduled();
      scheduleExistingRange(curr, loopStart + initialOffset, loopEnd);

      const tick = () => {
        const rel =
          initialOffset + (performance.now() - recStartPerfRef.current) / 1000;
        if (rel >= loopLen) {
          for (const [midi, open] of openRecNotesRef.current.entries()) {
            recNotesRef.current.push({
              id: open.id,
              midi,
              startSec: Number(open.startSec.toFixed(3)),
              durationSec: Number(
                Math.max(0.08, loopLen - open.startSec).toFixed(3),
              ),
              velocity: open.velocity,
            });
          }
          openRecNotesRef.current.clear();
          setRecLiveNotes([...recNotesRef.current]);
          loopPassCountRef.current += 1;
          initialOffset = 0;
          recStartPerfRef.current = performance.now();
          transportClockRef.current = {
            looping: true,
            rangeStart: loopStart,
            rangeEnd: loopEnd,
            passStartPerf: recStartPerfRef.current,
            passInitialOffset: 0,
          };

          dawAudio.stopAllScheduled();
          scheduleExistingRange(lineRef.current, loopStart, loopEnd);
          scheduleLoopOverdubNotes(
            recNotesRef.current,
            lineRef.current,
            loopSeg.lane,
          );
          setRecElapsedSec(0);
          setPlayheadSec(loopStart);
        } else {
          setRecElapsedSec(rel);
          setPlayheadSec(loopStart + rel);
        }
        recRafRef.current = requestAnimationFrame(tick);
      };
      recRafRef.current = requestAnimationFrame(tick);
      return;
    }

    const startAt = Math.max(0, playheadSecRef.current);
    recOriginSecRef.current = startAt;
    recStartPerfRef.current = performance.now();
    recStateRef.current = 'recording';
    setRecState('recording');
    setRecElapsedSec(0);

    // Play existing segments from `startAt` so the user can listen while playing/overdubbing!
    if (curr.segments.length > 0) {
      dawAudio.stopAllScheduled();
      scheduleExistingFrom(curr, startAt);
    }

    const tick = () => {
      const rel = (performance.now() - recStartPerfRef.current) / 1000;
      setRecElapsedSec(rel);
      setPlayheadSec(startAt + rel);
      recRafRef.current = requestAnimationFrame(tick);
    };
    recRafRef.current = requestAnimationFrame(tick);
  }, [scheduleExistingFrom, scheduleExistingRange, scheduleLoopOverdubNotes]);

  const stopRecording = useCallback(() => {
    cancelAnimationFrame(recRafRef.current);
    const wasPlaying = isPlayingRef.current;
    if (!wasPlaying) {
      dawAudio.stopAllScheduled();
      transportClockRef.current = null;
    }
    const loopSeg = activeLoopSegRef.current;
    activeLoopSegRef.current = null;

    if (recStateRef.current === 'armed') {
      recStateRef.current = 'idle';
      setRecState('idle');
      setRecElapsedSec(0);
      return;
    }

    const liveRel = Math.max(
      0.25,
      getLivePlayheadSec() - recOriginSecRef.current,
    );

    // Close any held notes cleanly
    const finishedNotes: DawNoteEvent[] = [...recNotesRef.current];
    for (const [midi, open] of openRecNotesRef.current.entries()) {
      const maxEnd = loopSeg ? loopSeg.durationSec : liveRel;
      finishedNotes.push({
        id: open.id,
        midi,
        startSec: Number(open.startSec.toFixed(3)),
        durationSec: Number(Math.max(0.08, maxEnd - open.startSec).toFixed(3)),
        velocity: open.velocity,
      });
    }
    openRecNotesRef.current.clear();
    recNotesRef.current = [];
    setRecLiveNotes([]);
    recStateRef.current = 'idle';
    setRecState('idle');
    setRecElapsedSec(0);

    if (finishedNotes.length === 0) return;

    finishedNotes.sort((a, b) => a.startSec - b.startSec);
    const curr = lineRef.current;
    const activeMode = curr.mode ?? 'piano';

    // Loop recording populates (or overdubs into) the defined region block!
    if (loopSeg) {
      const clippedNotes = finishedNotes.map((n) => ({
        ...n,
        startSec: Number(
          Math.max(0, Math.min(loopSeg.durationSec - 0.04, n.startSec)).toFixed(
            3,
          ),
        ),
        durationSec: Number(
          Math.min(
            n.durationSec,
            Math.max(0.06, loopSeg.durationSec - n.startSec),
          ).toFixed(3),
        ),
      }));

      onUpdateLine({
        ...curr,
        segments: curr.segments.map((s) =>
          s.id === loopSeg.id
            ? {
                ...s,
                mode: activeMode,
                instrument:
                  activeMode === 'drums'
                    ? (curr.drumKit ?? null)
                    : curr.instrument,
                ...(activeMode === 'drums'
                  ? { drumPads: getResolvedDrumPads(curr.drumPads) }
                  : {}),
                notes: [...s.notes, ...clippedNotes].sort(
                  (a, b) => a.startSec - b.startSec,
                ),
              }
            : s,
        ),
      });
      return;
    }

    const maxNoteEnd = finishedNotes.reduce(
      (acc, n) => Math.max(acc, n.startSec + n.durationSec),
      0.25,
    );
    const segDuration = Number(Math.max(liveRel, maxNoteEnd).toFixed(3));
    const startAt = recOriginSecRef.current;
    const targetLane = selectedLaneRef.current;

    const newSegment: DawSegment = {
      id: `seg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${activeMode === 'drums' ? 'Drums' : 'Take'} ${curr.segments.length + 1}`,
      startSec: Number(startAt.toFixed(3)),
      durationSec: segDuration,
      lane: targetLane,
      color: SEGMENT_COLORS[curr.segments.length % SEGMENT_COLORS.length],
      mode: activeMode,
      instrument:
        activeMode === 'drums' ? (curr.drumKit ?? null) : curr.instrument,
      ...(activeMode === 'drums'
        ? { drumPads: getResolvedDrumPads(curr.drumPads) }
        : {}),
      notes: finishedNotes,
    };

    if (!wasPlaying) {
      setPlayheadSec(Number((startAt + segDuration).toFixed(3)));
    }

    onUpdateLine({
      ...curr,
      segments: [...curr.segments, newSegment],
    });
  }, [getLivePlayheadSec, onUpdateLine]);

  const toggleRecording = useCallback(() => {
    if (recStateRef.current === 'idle') {
      armRecording();
    } else {
      stopRecording();
    }
  }, [armRecording, stopRecording]);

  // Trigger / Release a live piano note or drum pad hit
  const triggerNoteOn = useCallback(
    (midi: number, velocity = 0.85) => {
      const curr = lineRef.current;

      if (curr.mode === 'drums') {
        const pad = drumPadsRef.current.find((p) => p.midi === midi);
        const eff = composeMix(soundMix, trackMix, curr.mix, pad?.mix);
        dawAudio.triggerDrumPad(
          midi,
          pad,
          curr.drumKit ?? null,
          velocity,
          eff.volume,
          eff.pan,
        );
        setActiveKeys((prev) => {
          const next = new Set(prev);
          next.add(midi);
          return next;
        });
        window.setTimeout(() => {
          setActiveKeys((prev) => {
            if (!prev.has(midi)) return prev;
            const next = new Set(prev);
            next.delete(midi);
            return next;
          });
        }, 125);

        if (recStateRef.current === 'armed') {
          beginRecordingNow();
        }
        if (recStateRef.current === 'recording') {
          const relStart = Math.max(
            0,
            getLivePlayheadSec() - recOriginSecRef.current,
          );
          const ev: DawNoteEvent = {
            id: `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            midi,
            startSec: Number(relStart.toFixed(3)),
            durationSec: 0.18,
            velocity,
          };
          recNotesRef.current.push(ev);
          setRecLiveNotes([...recNotesRef.current]);
        }
        return;
      }

      if (liveVoicesRef.current.has(midi)) return;
      const eff = composeMix(soundMix, trackMix, curr.mix);
      const stopVoice = dawAudio.noteOn(
        midi,
        curr.instrument,
        velocity,
        eff.volume,
        eff.pan,
      );
      liveVoicesRef.current.set(midi, stopVoice);
      setActiveKeys((prev) => {
        const next = new Set(prev);
        next.add(midi);
        return next;
      });

      if (recStateRef.current === 'armed') {
        beginRecordingNow();
      }

      if (recStateRef.current === 'recording') {
        const relStart = Math.max(
          0,
          getLivePlayheadSec() - recOriginSecRef.current,
        );
        openRecNotesRef.current.set(midi, {
          id: `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          startSec: relStart,
          velocity,
        });
      }
    },
    [beginRecordingNow, getLivePlayheadSec, soundMix, trackMix],
  );

  const triggerNoteOff = useCallback(
    (midi: number) => {
      const voice = liveVoicesRef.current.get(midi);
      if (voice) {
        voice.stop();
        liveVoicesRef.current.delete(midi);
      }
      setActiveKeys((prev) => {
        if (!prev.has(midi)) return prev;
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });

      if (recStateRef.current === 'recording') {
        const open = openRecNotesRef.current.get(midi);
        if (open) {
          const nowRel = Math.max(
            open.startSec + 0.06,
            getLivePlayheadSec() - recOriginSecRef.current,
          );
          const ev: DawNoteEvent = {
            id: open.id,
            midi,
            startSec: Number(open.startSec.toFixed(3)),
            durationSec: Number((nowRel - open.startSec).toFixed(3)),
            velocity: open.velocity,
          };
          recNotesRef.current.push(ev);
          openRecNotesRef.current.delete(midi);
          setRecLiveNotes([...recNotesRef.current]);
        }
      }
    },
    [getLivePlayheadSec],
  );

  // Keyboard shortcuts (`S` = Start/Stop Recording, `Space` = Play/Stop, QWERTY notes)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'KeyS' && !e.repeat) {
        e.preventDefault();
        toggleRecording();
        return;
      }

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (isPlaying) {
          stopPlayback();
        } else {
          void startPlayback();
        }
        return;
      }

      const semi = QWERTY_OFFSETS[e.code];
      if (semi !== undefined && !e.repeat) {
        const midi = (baseOctave + 2) * 12 + semi; // middle octave of visible keyboard
        triggerNoteOn(midi, 0.85);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const semi = QWERTY_OFFSETS[e.code];
      if (semi !== undefined) {
        const midi = (baseOctave + 2) * 12 + semi;
        triggerNoteOff(midi);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    baseOctave,
    isPlaying,
    startPlayback,
    stopPlayback,
    toggleRecording,
    triggerNoteOn,
    triggerNoteOff,
  ]);

  // Subscribe to shared MIDI Keyboard manager (notes, key pressure, and octave shifts)
  useEffect(() => {
    const unsubNotes = midiManager.subscribeNotes((note, velocity, isNoteOn) => {
      if (isNoteOn) {
        // Auto-follow hardware MIDI keyboard octave shifts when played notes fall outside the visible 4-octave view
        setBaseOctave((currOct) => {
          const minVis = (currOct + 1) * 12;
          const maxVis = minVis + 48;
          if (note < minVis) {
            return Math.max(0, Math.floor(note / 12) - 1);
          }
          if (note > maxVis) {
            return Math.min(5, Math.floor(note / 12) - 4);
          }
          return currOct;
        });
        triggerNoteOn(note, velocity);
      } else {
        triggerNoteOff(note);
      }
    });
    const unsubOctave = midiManager.subscribeOctave((delta) => {
      setBaseOctave((curr) => Math.max(0, Math.min(5, curr + delta)));
    });
    const unsubPressure = midiManager.subscribePressure((note, pressure) => {
      if (note !== null) {
        liveVoicesRef.current.get(note)?.setPressure(pressure);
        const open = openRecNotesRef.current.get(note);
        if (open) {
          open.velocity = Math.max(open.velocity, pressure);
        }
      } else {
        // Channel pressure modulates all currently held voices
        for (const [heldMidi, voice] of liveVoicesRef.current.entries()) {
          voice.setPressure(pressure);
          const open = openRecNotesRef.current.get(heldMidi);
          if (open) {
            open.velocity = Math.max(open.velocity, pressure);
          }
        }
      }
    });
    return () => {
      unsubNotes();
      unsubOctave();
      unsubPressure();
    };
  }, [triggerNoteOn, triggerNoteOff]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(playRafRef.current);
      cancelAnimationFrame(recRafRef.current);
      dawAudio.stopAllScheduled();
      for (const voice of liveVoicesRef.current.values()) {
        voice.stop();
      }
      liveVoicesRef.current.clear();
    };
  }, []);

  // Segment drag handling (move horizontally before/after, vertically above/below to layer)
  useEffect(() => {
    if (!draggingSeg) return;

    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - draggingSeg.startX;
      const dy = e.clientY - draggingSeg.startY;
      const nextStart = Math.max(
        0,
        Number((draggingSeg.origStartSec + dx / PX_PER_SEC).toFixed(2)),
      );
      const laneDelta = Math.round(dy / LANE_HEIGHT);
      const nextLane = Math.max(0, draggingSeg.origLane + laneDelta);
      setDraggingSeg((prev) =>
        prev ? { ...prev, curStartSec: nextStart, curLane: nextLane } : null,
      );
    };

    const onUp = () => {
      setDraggingSeg((finalDrag) => {
        if (finalDrag) {
          const curr = lineRef.current;
          onUpdateLine({
            ...curr,
            segments: curr.segments.map((s) =>
              s.id === finalDrag.id
                ? {
                    ...s,
                    startSec: finalDrag.curStartSec,
                    lane: finalDrag.curLane,
                  }
                : s,
            ),
          });
        }
        return null;
      });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSeg !== null, onUpdateLine]);

  // Segment right-edge resize drag handling (expand/shrink block duration)
  useEffect(() => {
    if (!resizingSeg) return;

    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - resizingSeg.startX;
      const nextDur = Math.max(
        0.5,
        Number((resizingSeg.origDurationSec + dx / PX_PER_SEC).toFixed(2)),
      );
      setResizingSeg((prev) =>
        prev ? { ...prev, curDurationSec: nextDur } : null,
      );
    };

    const onUp = () => {
      setResizingSeg((finalResize) => {
        if (finalResize) {
          const curr = lineRef.current;
          onUpdateLine({
            ...curr,
            segments: curr.segments.map((s) =>
              s.id === finalResize.id
                ? { ...s, durationSec: finalResize.curDurationSec }
                : s,
            ),
          });
        }
        return null;
      });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingSeg !== null, onUpdateLine]);

  // Piano View note drag handling (move notes in time and pitch)
  useEffect(() => {
    if (!draggingNote) return;

    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - draggingNote.startX;
      const dy = e.clientY - draggingNote.startY;
      const nextAbsStart = Math.max(
        0,
        Number((draggingNote.origAbsStart + dx / PX_PER_SEC).toFixed(3)),
      );
      const drumMode = lineRef.current.mode === 'drums';
      const rowH = drumMode ? 26 : PIANO_ROW_H;
      const minMidi = drumMode ? 36 : PIANO_VIEW_MIN_MIDI;
      const maxMidi = drumMode ? 51 : PIANO_VIEW_MAX_MIDI;
      const nextMidi = Math.max(
        minMidi,
        Math.min(maxMidi, draggingNote.origMidi - Math.round(dy / rowH)),
      );
      if (lastAuditionMidiRef.current !== nextMidi) {
        lastAuditionMidiRef.current = nextMidi;
        if (drumMode) {
          const pad = drumPadsRef.current.find((p) => p.midi === nextMidi);
          dawAudio.triggerDrumPad(
            nextMidi,
            pad,
            lineRef.current.drumKit ?? null,
            0.75,
            0.8,
            0,
          );
        } else {
          dawAudio.scheduleNote(
            nextMidi,
            0,
            0.14,
            lineRef.current.instrument,
            0.7,
            0.75,
          );
        }
      }
      setDraggingNote((prev) =>
        prev
          ? { ...prev, curAbsStart: nextAbsStart, curMidi: nextMidi }
          : null,
      );
    };

    const onUp = () => {
      lastAuditionMidiRef.current = null;
      setDraggingNote((finalDrag) => {
        if (finalDrag) {
          const curr = lineRef.current;
          onUpdateLine({
            ...curr,
            segments: curr.segments.map((seg) => {
              if (seg.id !== finalDrag.segId) return seg;
              let nextSegStart = seg.startSec;
              let notes = seg.notes.map((n) =>
                n.id === finalDrag.noteId
                  ? {
                      ...n,
                      midi: finalDrag.curMidi,
                      startSec: Number(
                        (finalDrag.curAbsStart - seg.startSec).toFixed(3),
                      ),
                    }
                  : n,
              );

              // If the moved note went before seg.startSec, shift segment start left and offset notes
              const minNoteStart = notes.reduce(
                (acc, n) => Math.min(acc, n.startSec),
                0,
              );
              if (minNoteStart < 0) {
                nextSegStart = Math.max(
                  0,
                  Number((seg.startSec + minNoteStart).toFixed(3)),
                );
                const shift = seg.startSec - nextSegStart;
                notes = notes.map((n) => ({
                  ...n,
                  startSec: Math.max(0, Number((n.startSec + shift).toFixed(3))),
                }));
              }

              const maxNoteEnd = notes.reduce(
                (acc, n) => Math.max(acc, n.startSec + n.durationSec),
                seg.durationSec,
              );
              return {
                ...seg,
                startSec: nextSegStart,
                durationSec: Number(
                  Math.max(seg.durationSec, maxNoteEnd).toFixed(3),
                ),
                notes,
              };
            }),
          });
        }
        return null;
      });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingNote !== null, onUpdateLine]);

  // Release mouse piano note on global mouseup
  useEffect(() => {
    const onGlobalUp = () => {
      if (mouseDownKeyRef.current !== null) {
        triggerNoteOff(mouseDownKeyRef.current);
        mouseDownKeyRef.current = null;
      }
    };
    window.addEventListener('mouseup', onGlobalUp);
    return () => window.removeEventListener('mouseup', onGlobalUp);
  }, [triggerNoteOff]);

  const activeModeInstrument = isDrums ? (line.drumKit ?? null) : line.instrument;

  const formatIpcError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
  };

  const handleUploadSamples = async () => {
    setUploadingSamples(true);
    setUploadError(null);
    try {
      const added = await window.plannle.uploadSamplesToLibrary();
      if (added.length > 0) {
        const refreshed = await window.plannle.listSampleLibrary();
        setSampleLibrary(refreshed);
        const last = added[added.length - 1];
        await dawAudio.preloadInstrument(last);
        if (isDrums) {
          onUpdateLine({ ...line, drumKit: last });
        } else {
          onUpdateLine({ ...line, instrument: last });
        }
        setSampleMenuOpen(false);
      }
    } catch (err) {
      setUploadError(formatIpcError(err));
    } finally {
      setUploadingSamples(false);
    }
  };

  const handleSelectSample = async (inst: DawSampleInstrument | null) => {
    if (inst) {
      await dawAudio.preloadInstrument(inst);
    }
    if (isDrums) {
      onUpdateLine({ ...line, drumKit: inst });
    } else {
      onUpdateLine({ ...line, instrument: inst });
    }
    setSampleMenuOpen(false);
  };

  const handleDeleteSample = async (instId: string) => {
    await window.plannle.deleteSampleFromLibrary(instId);
    setSampleLibrary((prev) => prev.filter((i) => i.id !== instId));
    const updates: Partial<DawLine> = {};
    if (line.instrument?.id === instId) updates.instrument = null;
    if (line.drumKit?.id === instId) updates.drumKit = null;
    if (Object.keys(updates).length > 0) {
      onUpdateLine({ ...line, ...updates });
    }
  };

  const handleAssignPadSample = async (
    midi: number,
    sample: DawSampleInstrument | null,
  ) => {
    if (sample) {
      await dawAudio.preloadInstrument(sample);
    }
    const nextPads = drumPads.map((p) =>
      p.midi === midi ? { ...p, sample } : p,
    );
    onUpdateLine({ ...line, drumPads: nextPads });
  };

  const handleUploadAndAssignPad = async (midi: number) => {
    setUploadingSamples(true);
    setUploadError(null);
    try {
      const added = await window.plannle.uploadSamplesToLibrary();
      if (added.length > 0) {
        const refreshed = await window.plannle.listSampleLibrary();
        setSampleLibrary(refreshed);
        const last = added[added.length - 1];
        await dawAudio.preloadInstrument(last);
        const nextPads = drumPads.map((p) =>
          p.midi === midi ? { ...p, sample: last } : p,
        );
        onUpdateLine({ ...line, drumPads: nextPads });
      }
    } catch (err) {
      setUploadError(formatIpcError(err));
    } finally {
      setUploadingSamples(false);
    }
  };

  const handleDeleteSegment = (segId: string) => {
    onUpdateLine({
      ...line,
      segments: line.segments.filter((s) => s.id !== segId),
    });
  };

  // Compute lane count & timeline width
  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    stopPlayback();
    const rulerEl = e.currentTarget;
    const updateFromClientX = (clientX: number) => {
      const rect = rulerEl.getBoundingClientRect();
      const sec = Math.max(
        0,
        Number(((clientX - rect.left) / PX_PER_SEC).toFixed(2)),
      );
      setPlayheadSec(sec);
    };
    updateFromClientX(e.clientX);

    const onMove = (ev: MouseEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const maxLane = useMemo(() => {
    let m = 3;
    for (const s of line.segments) {
      m = Math.max(m, s.lane + 1);
    }
    m = Math.max(m, selectedLane + 1);
    if (draggingSeg) {
      m = Math.max(m, draggingSeg.curLane + 1);
    }
    return m;
  }, [line.segments, draggingSeg, selectedLane]);

  const timelineSeconds = Math.max(
    14,
    Math.ceil(Math.max(totalDurationSec, playheadSec) + 4),
  );
  const timelineWidthPx = timelineSeconds * PX_PER_SEC;

  // Build horizontal piano keys for bottom keyboard (4 octaves: baseOctave .. baseOctave + 4)
  const keyboardStartMidi = (baseOctave + 1) * 12; // e.g., baseOctave=2 -> 36 (C2)
  const keyboardEndMidi = keyboardStartMidi + 48; // inclusive C6 (49 keys)
  const whiteKeys: number[] = [];
  const blackKeys: Array<{ midi: number; leftWhiteIdx: number }> = [];
  for (let m = keyboardStartMidi; m <= keyboardEndMidi; m++) {
    if (!isBlackKey(m)) {
      whiteKeys.push(m);
    } else {
      blackKeys.push({ midi: m, leftWhiteIdx: whiteKeys.length - 1 });
    }
  }

  // All notes across all segments for Piano View underlay
  const pianoViewNotes = useMemo(() => {
    const out: Array<{
      id: string;
      segId: string | null;
      noteId: string;
      midi: number;
      absStart: number;
      duration: number;
      color: string;
      hasCustomMix: boolean;
    }> = [];
    for (const seg of line.segments) {
      const segMode = seg.mode ?? line.mode ?? 'piano';
      if ((isDrums && segMode !== 'drums') || (!isDrums && segMode === 'drums')) {
        continue;
      }
      for (const n of seg.notes) {
        out.push({
          id: `${seg.id}-${n.id}`,
          segId: seg.id,
          noteId: n.id,
          midi: n.midi,
          absStart: seg.startSec + n.startSec,
          duration: n.durationSec,
          color: seg.color,
          hasCustomMix: isMixModified(n.mix),
        });
      }
    }
    if (isRecording) {
      for (const n of recLiveNotes) {
        out.push({
          id: `live-${n.id}`,
          segId: null,
          noteId: n.id,
          midi: n.midi,
          absStart: recOriginSecRef.current + n.startSec,
          duration: n.durationSec,
          color: '#fb7185',
          hasCustomMix: false,
        });
      }
    }
    return out;
  }, [line.segments, isRecording, recLiveNotes, isDrums, line.mode]);

  const pianoViewRows = useMemo(() => {
    const rows: number[] = [];
    for (let m = PIANO_VIEW_MAX_MIDI; m >= PIANO_VIEW_MIN_MIDI; m--) {
      rows.push(m);
    }
    return rows;
  }, []);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-zinc-950 overflow-hidden">
      {/* Top Line Toolbar */}
      <div className="h-12 shrink-0 border-b border-zinc-800/80 bg-zinc-900/60 px-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              if (recState !== 'idle') stopRecording();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Tracks
          </button>

          <span className="text-xs text-zinc-500">{trackName}</span>
          <span className="text-zinc-700">/</span>
          <input
            type="text"
            value={line.name}
            onChange={(e) => onUpdateLine({ ...line, name: e.target.value })}
            className="bg-transparent text-sm font-semibold text-white focus:outline-none border-b border-transparent focus:border-sky-500 max-w-[180px]"
          />
        </div>

        {/* Center: Transport & Record [S] */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (isPlaying ? stopPlayback() : void startPlayback())}
            disabled={line.segments.length === 0 && !isPlaying}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              isPlaying
                ? 'bg-sky-500 text-zinc-950'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                Stop
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                Play
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setLoopEnabled((v) => !v);
              setLoopHint(null);
            }}
            title="Loop playback & loop recording"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
              loopEnabled
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Loop
          </button>

          {loopEnabled && (
            <button
              type="button"
              onClick={() => handlePlaceEmptyBlock()}
              title="Place an empty region block at the playhead on the focused layer"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-dashed border-sky-500/50 text-[11px] font-medium text-sky-300 cursor-pointer transition-colors"
            >
              <Plus className="w-3 h-3" />
              Region
            </button>
          )}

          <button
            type="button"
            onClick={toggleRecording}
            title="Queue / Stop Recording (S) — starts on first note played"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
              isRecording
                ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
                : isArmed
                  ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
            }`}
          >
            <Circle
              className={`w-2.5 h-2.5 ${
                isRecording
                  ? 'fill-rose-400 text-rose-400'
                  : isArmed
                    ? 'fill-amber-400 text-amber-400'
                    : 'fill-rose-500/80 text-rose-500/80'
              }`}
            />
            {isRecording
              ? `Rec ${recElapsedSec.toFixed(1)}s [S]`
              : isArmed
                ? 'Armed [S]'
                : 'Record [S]'}
          </button>

          <span className="text-[11px] font-mono text-zinc-500 ml-1">
            {bpm} BPM
          </span>
        </div>

        {/* Right: Mode Switch (Piano / Drums), Sample List, Key Guide, Mix & Grid View */}
        <div className="flex items-center gap-2">
          {/* Piano / Drums Mode Switch */}
          <div className="inline-flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
            <button
              type="button"
              onClick={() => onUpdateLine({ ...line, mode: 'piano' })}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                !isDrums
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Piano className="w-3 h-3" />
              Piano
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateLine({
                  ...line,
                  mode: 'drums',
                  drumPads: getResolvedDrumPads(line.drumPads),
                })
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                isDrums
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Grid2x2 className="w-3 h-3" />
              Drums
            </button>
          </div>

          <div ref={sampleMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setSampleMenuOpen((o) => !o)}
              title="Choose from your local Sample Library or upload new SFZ / audio samples"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-800 hover:border-zinc-700 bg-zinc-950 text-xs font-medium text-zinc-200 cursor-pointer transition-colors"
            >
              <Library className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="max-w-[140px] truncate">
                {activeModeInstrument
                  ? activeModeInstrument.name
                  : isDrums
                    ? 'Built-in Drum Kit'
                    : 'Built-in Piano'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            </button>

            {sampleMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-68 bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-xl shadow-2xl overflow-hidden z-40">
                <div className="max-h-64 overflow-y-auto py-1">
                  {/* Built-in Default */}
                  <button
                    type="button"
                    onClick={() => void handleSelectSample(null)}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs cursor-pointer ${
                      !activeModeInstrument
                        ? 'bg-sky-500/15 text-sky-200'
                        : 'text-zinc-300 hover:bg-zinc-800/80'
                    }`}
                  >
                    <span className="truncate">
                      {isDrums ? 'Built-in Drum Kit' : 'Built-in Piano'}
                    </span>
                    {!activeModeInstrument && (
                      <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    )}
                  </button>

                  {sampleLibrary.length > 0 && (
                    <div className="my-1 border-t border-zinc-800" />
                  )}

                  {sampleLibrary.map((inst) => {
                    const active = activeModeInstrument?.id === inst.id;
                    return (
                      <div
                        key={inst.id}
                        className={`group flex items-center justify-between gap-2 px-3 py-1.5 text-xs ${
                          active
                            ? 'bg-sky-500/15 text-sky-200'
                            : 'text-zinc-300 hover:bg-zinc-800/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectSample(inst)}
                          className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                        >
                          <span className="truncate">{inst.name}</span>
                          <span className="px-1 py-0.5 rounded bg-zinc-800 text-[9px] font-mono uppercase text-zinc-400 shrink-0">
                            {inst.format === 'sfz' ? 'SFZ' : 'WAV'}
                          </span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {active && (
                            <Check className="w-3.5 h-3.5 text-sky-400" />
                          )}
                          <button
                            type="button"
                            title="Delete from local library"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteSample(inst.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-500 hover:text-rose-400 cursor-pointer transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border-t border-zinc-800 p-2">
                  <button
                    type="button"
                    disabled={uploadingSamples}
                    onClick={() => void handleUploadSamples()}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-medium cursor-pointer transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-sky-400" />
                    {uploadingSamples ? 'Uploading...' : 'Upload Sample'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {!isDrums && (
            <div className="inline-flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-0.5 text-xs">
              <span className="text-[11px] text-zinc-500">Key</span>
              <select
                value={line.keyGuide ? String(line.keyGuide.root) : 'off'}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'off') {
                    onUpdateLine({ ...line, keyGuide: null });
                  } else {
                    onUpdateLine({
                      ...line,
                      keyGuide: {
                        root: Number(v),
                        scale: line.keyGuide?.scale ?? 'major',
                      },
                    });
                  }
                }}
                className="bg-transparent text-xs text-indigo-300 font-medium focus:outline-none cursor-pointer"
              >
                <option value="off" className="bg-zinc-900 text-zinc-300">
                  Off
                </option>
                {ROOT_LABELS.map((label, idx) => (
                  <option
                    key={label}
                    value={String(idx)}
                    className="bg-zinc-900 text-zinc-100"
                  >
                    {label}
                  </option>
                ))}
              </select>
              {line.keyGuide && (
                <select
                  value={line.keyGuide.scale}
                  onChange={(e) => {
                    if (!line.keyGuide) return;
                    onUpdateLine({
                      ...line,
                      keyGuide: {
                        ...line.keyGuide,
                        scale: e.target.value as DawKeyGuide['scale'],
                      },
                    });
                  }}
                  className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer border-l border-zinc-800 pl-1"
                >
                  {SCALE_DEFS.map((s) => (
                    <option
                      key={s.id}
                      value={s.id}
                      className="bg-zinc-900 text-zinc-100"
                    >
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {(() => {
            const lineInfo = getLineMixInfo(line, soundMix, trackMix);
            return (
              <button
                type="button"
                onClick={() =>
                  setMixTarget((curr) =>
                    curr?.kind === 'line' ? null : { kind: 'line' },
                  )
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                  mixTarget?.kind === 'line' || lineInfo.isMixed
                    ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Mix
              </button>
            );
          })()}

          <button
            type="button"
            onClick={() => setPianoView((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
              pianoView
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
            }`}
          >
            {isDrums ? (
              <Grid2x2 className="w-3.5 h-3.5" />
            ) : (
              <Piano className="w-3.5 h-3.5" />
            )}
            {isDrums ? 'Drum Grid' : 'Piano View'}
          </button>
        </div>
      </div>

      {/* Upload Error Notice */}
      {uploadError && (
        <div className="px-4 py-1.5 bg-rose-500/15 border-b border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-200 shrink-0">
          <span className="truncate">{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="text-rose-300 hover:text-white text-[11px] font-medium cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Loop Recording Region Notice */}
      {loopHint && (
        <div className="px-4 py-1.5 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between text-xs text-amber-200 shrink-0">
          <span>{loopHint}</span>
          <button
            type="button"
            onClick={() => handlePlaceEmptyBlock()}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-[11px] font-medium cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Place Empty Block
          </button>
        </div>
      )}

      {/* Main Middle Area: Segment Lanes (default) OR Piano View Underlay */}
      <div
        ref={timelineScrollRef}
        className="flex-1 min-h-0 overflow-auto relative bg-zinc-950"
      >
        {!pianoView ? (
          /* SEGMENT LAYERING VIEW */
          <div className="min-w-full" style={{ width: timelineWidthPx + 96 }}>
            {/* Time Ruler (click to pick record/play start) */}
            <div className="h-7 border-b border-zinc-800/80 bg-zinc-900/40 flex sticky top-0 z-10">
              <div className="w-24 shrink-0 border-r border-zinc-800/80 px-2.5 flex items-center text-[10px] font-mono text-zinc-500">
                Layers
              </div>
              <div
                onMouseDown={handleRulerMouseDown}
                title="Click or drag ruler to move playhead"
                className="relative flex-1 cursor-ew-resize hover:bg-zinc-800/30 transition-colors"
              >
                {Array.from({ length: timelineSeconds + 1 }).map((_, sec) => (
                  <div
                    key={sec}
                    style={{ left: sec * PX_PER_SEC }}
                    className="absolute top-0 bottom-0 border-l border-zinc-800/70 pl-1 flex items-center text-[10px] font-mono text-zinc-500 select-none pointer-events-none"
                  >
                    {sec}s
                  </div>
                ))}
                {/* Draggable Playhead Handle on Ruler */}
                <div
                  style={{ left: playheadSec * PX_PER_SEC }}
                  className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-none flex flex-col items-center"
                >
                  <div
                    className={`w-3 h-3 rounded-b-sm shadow-sm ${
                      isRecording
                        ? 'bg-rose-400'
                        : isArmed
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Horizontal Layer Lanes */}
            <div className="relative">
              {Array.from({ length: maxLane + 1 }).map((_, laneIdx) => {
                const layerInfo = getLayerMixInfo(
                  line,
                  laneIdx,
                  soundMix,
                  trackMix,
                );
                const layerActive =
                  (mixTarget?.kind === 'layer' && mixTarget.lane === laneIdx) ||
                  layerInfo.isMixed;
                const isFocusedLayer = selectedLane === laneIdx;
                return (
                <div
                  key={laneIdx}
                  style={{ height: LANE_HEIGHT }}
                  onMouseDown={() => setSelectedLane(laneIdx)}
                  className="flex border-b border-zinc-900"
                >
                  <div
                    onClick={() => setSelectedLane(laneIdx)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        items: [
                          {
                            label: `Mix Layer ${laneIdx + 1}`,
                            onClick: () =>
                              setMixTarget({ kind: 'layer', lane: laneIdx }),
                          },
                        ],
                      });
                    }}
                    className={`group w-24 shrink-0 border-r px-2.5 flex items-center justify-between text-[11px] font-mono select-none cursor-pointer transition-colors ${
                      isFocusedLayer
                        ? 'bg-sky-500/15 border-r-sky-400/70 text-sky-200 font-semibold'
                        : 'bg-zinc-900/25 border-r-zinc-800/80 text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <span>Layer {laneIdx + 1}</span>
                    <button
                      type="button"
                      title={`Mix Layer ${laneIdx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMixTarget((curr) =>
                          curr?.kind === 'layer' && curr.lane === laneIdx
                            ? null
                            : { kind: 'layer', lane: laneIdx },
                        );
                      }}
                      className={`p-1 rounded cursor-pointer transition-opacity ${
                        layerActive
                          ? 'opacity-100 text-sky-400'
                          : 'opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                    </button>
                  </div>
                  <div
                    onDoubleClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const sec = Math.max(
                        0,
                        Number(((e.clientX - rect.left) / PX_PER_SEC).toFixed(2)),
                      );
                      handlePlaceEmptyBlock(laneIdx, sec);
                    }}
                    className={`relative flex-1 transition-colors ${
                      isFocusedLayer ? 'bg-sky-500/[0.03]' : 'bg-zinc-950'
                    }`}
                  >
                    {/* Subtle vertical second grid */}
                    {Array.from({ length: timelineSeconds }).map((_, sec) => (
                      <div
                        key={sec}
                        style={{ left: sec * PX_PER_SEC }}
                        className="absolute top-0 bottom-0 border-l border-zinc-900/90 pointer-events-none"
                      />
                    ))}
                  </div>
                </div>
                );
              })}

              {/* Draggable Segment Blocks */}
              <div className="absolute top-0 bottom-0 left-24 right-0 pointer-events-none">
                {line.segments.map((seg) => {
                  const isDragged = draggingSeg?.id === seg.id;
                  const isResized = resizingSeg?.id === seg.id;
                  const isSelectedSeg = selectedSegId === seg.id;
                  const isEmptyBlock = seg.notes.length === 0;
                  const startSec = isDragged
                    ? draggingSeg.curStartSec
                    : seg.startSec;
                  const lane = isDragged ? draggingSeg.curLane : seg.lane;
                  const segDur = isResized
                    ? resizingSeg.curDurationSec
                    : seg.durationSec;
                  const widthPx = Math.max(44, segDur * PX_PER_SEC);

                  // Mini pitch range for visual note preview inside block
                  let minM = 127;
                  let maxM = 0;
                  for (const n of seg.notes) {
                    minM = Math.min(minM, n.midi);
                    maxM = Math.max(maxM, n.midi);
                  }
                  const spanM = Math.max(12, maxM - minM);

                  return (
                    <div
                      key={seg.id}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedSegId(seg.id);
                        setSelectedLane(seg.lane);
                        setLoopHint(null);
                        setDraggingSeg({
                          id: seg.id,
                          startX: e.clientX,
                          startY: e.clientY,
                          origStartSec: seg.startSec,
                          origLane: seg.lane,
                          curStartSec: seg.startSec,
                          curLane: seg.lane,
                        });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          items: [
                            {
                              label: `Mix Layer ${seg.lane + 1}`,
                              onClick: () =>
                                setMixTarget({ kind: 'layer', lane: seg.lane }),
                            },
                            {
                              label: `Mix ${line.name}`,
                              onClick: () => setMixTarget({ kind: 'line' }),
                            },
                          ],
                        });
                      }}
                      style={{
                        left: startSec * PX_PER_SEC,
                        top: lane * LANE_HEIGHT + 6,
                        width: widthPx,
                        height: LANE_HEIGHT - 12,
                        borderColor: isSelectedSeg
                          ? '#38bdf8'
                          : `${seg.color}88`,
                        backgroundColor: isEmptyBlock
                          ? 'rgba(56, 189, 248, 0.08)'
                          : `${seg.color}1e`,
                      }}
                      className={`group absolute rounded-xl border pointer-events-auto select-none overflow-hidden transition-shadow ${
                        isEmptyBlock ? 'border-dashed' : ''
                      } ${
                        isDragged
                          ? 'cursor-grabbing shadow-2xl ring-1 ring-sky-400 z-20'
                          : isSelectedSeg
                            ? 'cursor-grab ring-1 ring-sky-400/80 z-15'
                            : 'cursor-grab hover:brightness-110 z-10'
                      }`}
                    >
                      <div className="px-2 py-1 flex items-center justify-between gap-1 bg-zinc-950/45 border-b border-white/5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[11px] font-medium text-zinc-100 truncate">
                            {seg.name}
                          </span>
                          <span className="px-1 py-0.5 rounded bg-zinc-900/90 text-[8px] font-mono uppercase text-zinc-400 shrink-0">
                            {isEmptyBlock
                              ? 'Empty'
                              : (seg.mode ?? line.mode ?? 'piano') === 'drums'
                                ? 'Drums'
                                : 'Piano'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 pr-1.5">
                          <span className="text-[9px] font-mono text-zinc-400">
                            {segDur.toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={() => handleDeleteSegment(seg.id)}
                            title="Delete segment"
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-rose-400 cursor-pointer transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Mini note bars */}
                      <div className="relative h-[calc(100%-24px)] w-full">
                        {seg.notes.map((n) => {
                          const leftPct =
                            (n.startSec / Math.max(0.1, segDur)) * 100;
                          const widthPct = Math.max(
                            2,
                            (n.durationSec / Math.max(0.1, segDur)) * 100,
                          );
                          const topPct =
                            (1 - (n.midi - minM) / spanM) * 76 + 10;
                          return (
                            <div
                              key={n.id}
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                top: `${topPct}%`,
                                backgroundColor: seg.color,
                              }}
                              className="absolute h-1 rounded-full opacity-90"
                            />
                          );
                        })}
                      </div>

                      {/* Right-Edge Resize Handle (expand/shrink block duration) */}
                      <div
                        title="Drag edge to expand or shrink block"
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedSegId(seg.id);
                          setSelectedLane(seg.lane);
                          setResizingSeg({
                            id: seg.id,
                            startX: e.clientX,
                            origDurationSec: seg.durationSec,
                            curDurationSec: seg.durationSec,
                          });
                        }}
                        className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize hover:bg-sky-400/50 transition-colors"
                      />
                    </div>
                  );
                })}

                {/* Live Recording Block (at playhead origin on focused layer) */}
                {isRecording && (
                  <div
                    style={{
                      left: recOriginSecRef.current * PX_PER_SEC,
                      top: selectedLane * LANE_HEIGHT + 6,
                      width: Math.max(28, recElapsedSec * PX_PER_SEC),
                      height: LANE_HEIGHT - 12,
                    }}
                    className="absolute rounded-xl border border-rose-500 bg-rose-500/20 pointer-events-none z-20 px-2 py-1"
                  >
                    <span className="text-[10px] font-mono font-semibold text-rose-200">
                      REC {recElapsedSec.toFixed(1)}s
                    </span>
                  </div>
                )}

                {/* Always-Visible Unified Playhead Line */}
                <div
                  style={{ left: playheadSec * PX_PER_SEC }}
                  className={`absolute top-0 bottom-0 w-0.5 pointer-events-none z-30 ${
                    isRecording
                      ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                      : isArmed
                        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                        : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                  }`}
                />
              </div>
            </div>
          </div>
        ) : isDrums ? (
          /* DRUM GRID VIEW (16 Named Drum Rows) */
          <div className="min-w-full" style={{ width: timelineWidthPx + 112 }}>
            <div className="h-7 border-b border-zinc-800/80 bg-zinc-900/60 flex sticky top-0 z-20">
              <div className="w-28 shrink-0 border-r border-zinc-800 px-2.5 flex items-center text-[10px] font-mono text-zinc-500">
                Drum Pad
              </div>
              <div
                onMouseDown={handleRulerMouseDown}
                title="Click or drag ruler to move playhead"
                className="relative flex-1 cursor-ew-resize hover:bg-zinc-800/30 transition-colors"
              >
                {Array.from({ length: timelineSeconds + 1 }).map((_, sec) => (
                  <div
                    key={sec}
                    style={{ left: sec * PX_PER_SEC }}
                    className="absolute top-0 bottom-0 border-l border-zinc-800/70 pl-1 flex items-center text-[10px] font-mono text-zinc-500 select-none pointer-events-none"
                  >
                    {sec}s
                  </div>
                ))}
                <div
                  style={{ left: playheadSec * PX_PER_SEC }}
                  className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-none flex flex-col items-center"
                >
                  <div
                    className={`w-3 h-3 rounded-b-sm shadow-sm ${
                      isRecording
                        ? 'bg-rose-400'
                        : isArmed
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="relative flex">
              {/* Left 16 Named Drum Rows (MIDI 51 down to 36) */}
              <div className="w-28 shrink-0 sticky left-0 z-10 border-r border-zinc-800 bg-zinc-900">
                {[...drumPads].reverse().map((pad) => {
                  const spec = DRUM_PAD_BY_MIDI[pad.midi];
                  const pressed = activeKeys.has(pad.midi);
                  return (
                    <div
                      key={pad.midi}
                      style={{ height: 26 }}
                      onMouseDown={() => triggerNoteOn(pad.midi, 0.85)}
                      className={`px-2 flex items-center gap-2 border-b border-zinc-800/70 text-[11px] cursor-pointer select-none ${
                        pressed
                          ? 'bg-sky-500/25 text-white font-semibold'
                          : 'bg-zinc-900/90 hover:bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      <span
                        style={{ backgroundColor: spec?.accent ?? '#38bdf8' }}
                        className="w-1.5 h-3 rounded-full shrink-0"
                      />
                      <span className="truncate">{pad.name}</span>
                    </div>
                  );
                })}
              </div>

              {/* Drum Hit Grid */}
              <div
                className="relative flex-1"
                style={{ height: drumPads.length * 26 }}
              >
                {[...drumPads].reverse().map((pad, rowIdx) => (
                  <div
                    key={pad.midi}
                    style={{ top: rowIdx * 26, height: 26 }}
                    className={`absolute left-0 right-0 border-b border-zinc-800/70 ${
                      rowIdx % 2 === 0 ? 'bg-zinc-900/40' : 'bg-zinc-950'
                    }`}
                  />
                ))}

                {Array.from({ length: timelineSeconds }).map((_, sec) => (
                  <div
                    key={sec}
                    style={{ left: sec * PX_PER_SEC }}
                    className="absolute top-0 bottom-0 border-l border-zinc-700/45 pointer-events-none"
                  />
                ))}

                {pianoViewNotes.map((n) => {
                  const isDragged =
                    draggingNote !== null &&
                    draggingNote.segId === n.segId &&
                    draggingNote.noteId === n.noteId;
                  const midi = isDragged ? draggingNote.curMidi : n.midi;
                  const absStart = isDragged
                    ? draggingNote.curAbsStart
                    : n.absStart;
                  if (midi < 36 || midi > 51) return null;
                  const rowIdx = 51 - midi;
                  const spec = DRUM_PAD_BY_MIDI[midi];
                  return (
                    <div
                      key={n.id}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || !n.segId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        lastAuditionMidiRef.current = n.midi;
                        setDraggingNote({
                          segId: n.segId,
                          noteId: n.noteId,
                          startX: e.clientX,
                          startY: e.clientY,
                          origAbsStart: n.absStart,
                          origMidi: n.midi,
                          curAbsStart: n.absStart,
                          curMidi: n.midi,
                        });
                      }}
                      onContextMenu={(e) => {
                        if (!n.segId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const targetSegId = n.segId;
                        setCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          items: [
                            {
                              label: `Mix Hit (${spec?.name ?? midiToName(midi)})`,
                              onClick: () =>
                                setMixTarget({
                                  kind: 'note',
                                  segId: targetSegId,
                                  noteId: n.noteId,
                                }),
                            },
                          ],
                        });
                      }}
                      title={`${spec?.name ?? midiToName(midi)} @ ${absStart.toFixed(2)}s`}
                      style={{
                        left: absStart * PX_PER_SEC,
                        top: rowIdx * 26 + 5,
                        width: 16,
                        height: 16,
                        backgroundColor: spec?.accent ?? n.color,
                      }}
                      className={`absolute rounded-[4px] rotate-45 shadow-sm select-none ${
                        n.segId
                          ? isDragged
                            ? 'cursor-grabbing ring-2 ring-white z-20'
                            : n.hasCustomMix
                              ? 'cursor-grab ring-1 ring-white z-10'
                              : 'cursor-grab hover:brightness-115 z-10'
                          : 'pointer-events-none opacity-90'
                      }`}
                    />
                  );
                })}

                <div
                  style={{ left: playheadSec * PX_PER_SEC }}
                  className={`absolute top-0 bottom-0 w-0.5 pointer-events-none z-20 ${
                    isRecording
                      ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                      : isArmed
                        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                        : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                  }`}
                />
              </div>
            </div>
          </div>
        ) : (
          /* PIANO VIEW UNDERLAY (Octave & Note Editor) */
          <div className="min-w-full" style={{ width: timelineWidthPx + 80 }}>
            <div className="h-7 border-b border-zinc-800/80 bg-zinc-900/60 flex sticky top-0 z-20">
              <div className="w-20 shrink-0 border-r border-zinc-800 px-2 flex items-center text-[10px] font-mono text-zinc-500">
                Octave
              </div>
              <div
                onMouseDown={handleRulerMouseDown}
                title="Click or drag ruler to move playhead"
                className="relative flex-1 cursor-ew-resize hover:bg-zinc-800/30 transition-colors"
              >
                {Array.from({ length: timelineSeconds + 1 }).map((_, sec) => (
                  <div
                    key={sec}
                    style={{ left: sec * PX_PER_SEC }}
                    className="absolute top-0 bottom-0 border-l border-zinc-800/70 pl-1 flex items-center text-[10px] font-mono text-zinc-500 select-none pointer-events-none"
                  >
                    {sec}s
                  </div>
                ))}
                <div
                  style={{ left: playheadSec * PX_PER_SEC }}
                  className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-none flex flex-col items-center"
                >
                  <div
                    className={`w-3 h-3 rounded-b-sm shadow-sm ${
                      isRecording
                        ? 'bg-rose-400'
                        : isArmed
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="relative flex">
              {/* Left Vertical Piano Underlay (Realistic Piano Key Geometry) */}
              <div className="w-20 shrink-0 sticky left-0 z-10 border-r border-zinc-700 bg-zinc-100">
                {pianoViewRows.map((midi) => {
                  const black = isBlackKey(midi);
                  const pc = midi % 12;
                  const isC = pc === 0;
                  const isF = pc === 5;
                  const pressed = activeKeys.has(midi);
                  const inKey = isMidiInKey(midi, line.keyGuide);

                  if (black) {
                    return (
                      <div
                        key={midi}
                        style={{ height: PIANO_ROW_H }}
                        className="relative bg-zinc-100 select-none"
                      >
                        {/* White-key divider seam behind the right edge of the black key */}
                        <div className="absolute left-[60%] right-0 top-1/2 border-t border-zinc-300/90" />
                        {/* Short recessed black key (~62% width from left) */}
                        <div
                          className={`absolute left-0 top-[1px] bottom-[1px] w-[62%] rounded-r-[3px] border-y border-r shadow-sm flex items-center justify-end pr-1 ${
                            pressed
                              ? 'bg-sky-500 border-sky-400'
                              : inKey
                                ? 'bg-indigo-950 border-indigo-700'
                                : 'bg-zinc-900 border-zinc-950'
                          }`}
                        >
                          {inKey && !pressed && (
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={midi}
                      style={{ height: PIANO_ROW_H }}
                      className={`relative px-1.5 flex items-center justify-end gap-1 text-[9px] font-mono select-none ${
                        isC || isF ? 'border-b border-zinc-300' : ''
                      } ${
                        pressed
                          ? 'bg-sky-400 text-zinc-950 font-bold'
                          : inKey
                            ? 'bg-indigo-100 text-indigo-900 font-semibold'
                            : 'bg-zinc-100 text-zinc-600 font-semibold'
                      }`}
                    >
                      {inKey && !pressed && (
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500/80" />
                      )}
                      {isC ? midiToName(midi) : ''}
                    </div>
                  );
                })}
              </div>

              {/* Read-Only Pitch Grid + Mapped Notes */}
              <div
                className="relative flex-1"
                style={{ height: pianoViewRows.length * PIANO_ROW_H }}
              >
                {pianoViewRows.map((midi, rowIdx) => {
                  const black = isBlackKey(midi);
                  const isC = midi % 12 === 0;
                  const inKey = isMidiInKey(midi, line.keyGuide);
                  const isRoot =
                    line.keyGuide != null && midi % 12 === line.keyGuide.root;

                  // Key guide uses indigo: lighter indigo for white keys in key, darker indigo for black keys in key
                  const rowBg = inKey
                    ? black
                      ? 'bg-indigo-900/55'
                      : 'bg-indigo-500/26'
                    : black
                      ? 'bg-zinc-950'
                      : 'bg-zinc-800/45';

                  return (
                    <div
                      key={midi}
                      style={{
                        top: rowIdx * PIANO_ROW_H,
                        height: PIANO_ROW_H,
                      }}
                      className={`absolute left-0 right-0 border-b ${
                        isRoot
                          ? 'border-indigo-400/50'
                          : isC
                            ? 'border-zinc-600/80'
                            : 'border-zinc-800/60'
                      } ${rowBg}`}
                    />
                  );
                })}

                {Array.from({ length: timelineSeconds }).map((_, sec) => (
                  <div
                    key={sec}
                    style={{ left: sec * PX_PER_SEC }}
                    className="absolute top-0 bottom-0 border-l border-zinc-700/45 pointer-events-none"
                  />
                ))}

                {/* Mapped & Draggable Notes */}
                {pianoViewNotes.map((n) => {
                  const isDragged =
                    draggingNote !== null &&
                    draggingNote.segId === n.segId &&
                    draggingNote.noteId === n.noteId;
                  const midi = isDragged ? draggingNote.curMidi : n.midi;
                  const absStart = isDragged
                    ? draggingNote.curAbsStart
                    : n.absStart;

                  if (
                    midi < PIANO_VIEW_MIN_MIDI ||
                    midi > PIANO_VIEW_MAX_MIDI
                  ) {
                    return null;
                  }
                  const rowIdx = PIANO_VIEW_MAX_MIDI - midi;
                  return (
                    <div
                      key={n.id}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || !n.segId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        lastAuditionMidiRef.current = n.midi;
                        setDraggingNote({
                          segId: n.segId,
                          noteId: n.noteId,
                          startX: e.clientX,
                          startY: e.clientY,
                          origAbsStart: n.absStart,
                          origMidi: n.midi,
                          curAbsStart: n.absStart,
                          curMidi: n.midi,
                        });
                      }}
                      onContextMenu={(e) => {
                        if (!n.segId) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const targetSegId = n.segId;
                        setCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          items: [
                            {
                              label: `Mix Note (${midiToName(midi)})`,
                              onClick: () =>
                                setMixTarget({
                                  kind: 'note',
                                  segId: targetSegId,
                                  noteId: n.noteId,
                                }),
                            },
                          ],
                        });
                      }}
                      title={`${midiToName(midi)} (${n.duration.toFixed(2)}s)`}
                      style={{
                        left: absStart * PX_PER_SEC,
                        top: rowIdx * PIANO_ROW_H + 1,
                        width: Math.max(8, n.duration * PX_PER_SEC),
                        height: PIANO_ROW_H - 2,
                        backgroundColor: n.color,
                      }}
                      className={`absolute rounded-sm shadow-sm select-none ${
                        n.segId
                          ? isDragged
                            ? 'cursor-grabbing ring-1 ring-white z-20 opacity-100'
                            : mixTarget?.kind === 'note' &&
                                mixTarget.segId === n.segId &&
                                mixTarget.noteId === n.noteId
                              ? 'cursor-grab ring-2 ring-white z-20 opacity-100'
                              : n.hasCustomMix
                                ? 'cursor-grab ring-1 ring-white/80 hover:brightness-115 opacity-95 z-10'
                                : 'cursor-grab hover:brightness-115 opacity-95 z-10'
                          : 'pointer-events-none opacity-90'
                      }`}
                    />
                  );
                })}

                <div
                  style={{ left: playheadSec * PX_PER_SEC }}
                  className={`absolute top-0 bottom-0 w-0.5 pointer-events-none z-20 ${
                    isRecording
                      ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                      : isArmed
                        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                        : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                  }`}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Instrument: 4x4 Drum Machine Pads OR Horizontal Piano Keyboard */}
      {isDrums ? (
        <DawDrumPads
          pads={drumPads}
          kitInstrument={line.drumKit ?? null}
          sampleLibrary={sampleLibrary}
          activeKeys={activeKeys}
          isRecording={isRecording}
          onTriggerPad={(midi) => triggerNoteOn(midi, 0.88)}
          onAssignPadSample={(midi, sample) =>
            void handleAssignPadSample(midi, sample)
          }
          onUploadAndAssignPad={handleUploadAndAssignPad}
          onOpenPadMix={(midi) => setMixTarget({ kind: 'pad', midi })}
        />
      ) : (
      <div className="h-44 shrink-0 border-t border-zinc-800 bg-zinc-900/90 flex select-none">
        {/* Left Octave Shift Strip */}
        <div className="w-12 shrink-0 border-r border-zinc-800 flex flex-col items-center justify-center gap-2 bg-zinc-950/80">
          <button
            type="button"
            onClick={() => setBaseOctave((o) => Math.max(0, o - 1))}
            title="Octave Down"
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] font-mono text-zinc-400">
            C{baseOctave}–C{baseOctave + 4}
          </span>
          <button
            type="button"
            onClick={() => setBaseOctave((o) => Math.min(5, o + 1))}
            title="Octave Up"
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Horizontal White & Black Keys */}
        <div className="relative flex-1 flex h-full overflow-hidden">
          {whiteKeys.map((midi) => {
            const pressed = activeKeys.has(midi);
            const isC = midi % 12 === 0;
            const inKey = isMidiInKey(midi, line.keyGuide);
            const isRoot =
              line.keyGuide != null && midi % 12 === line.keyGuide.root;
            return (
              <div
                key={midi}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  mouseDownKeyRef.current = midi;
                  triggerNoteOn(midi, 0.85);
                }}
                onMouseEnter={(e) => {
                  if (e.buttons === 1 && mouseDownKeyRef.current !== midi) {
                    if (mouseDownKeyRef.current !== null) {
                      triggerNoteOff(mouseDownKeyRef.current);
                    }
                    mouseDownKeyRef.current = midi;
                    triggerNoteOn(midi, 0.85);
                  }
                }}
                className={`relative flex-1 h-full border-r border-zinc-400/70 flex flex-col items-center justify-end gap-1 pb-2 transition-colors cursor-pointer ${
                  pressed
                    ? isRecording
                      ? 'bg-rose-400'
                      : 'bg-sky-400'
                    : inKey
                      ? 'bg-indigo-200/85 hover:bg-indigo-100'
                      : 'bg-zinc-100 hover:bg-white'
                }`}
              >
                {inKey && !pressed && (
                  <span
                    className={`rounded-full ${
                      isRoot
                        ? 'w-2 h-2 bg-indigo-600'
                        : 'w-1.5 h-1.5 bg-indigo-500/70'
                    }`}
                  />
                )}
                {isC && (
                  <span
                    className={`text-[10px] font-mono font-semibold ${
                      pressed
                        ? 'text-zinc-950'
                        : inKey
                          ? 'text-indigo-900'
                          : 'text-zinc-500'
                    }`}
                  >
                    {midiToName(midi)}
                  </span>
                )}
              </div>
            );
          })}

          {/* Black Keys Overlay */}
          {blackKeys.map(({ midi, leftWhiteIdx }) => {
            const pressed = activeKeys.has(midi);
            const inKey = isMidiInKey(midi, line.keyGuide);
            const isRoot =
              line.keyGuide != null && midi % 12 === line.keyGuide.root;
            const whitePct = 100 / whiteKeys.length;
            const leftPct = (leftWhiteIdx + 1) * whitePct - whitePct * 0.34;
            const widthPct = whitePct * 0.68;
            return (
              <div
                key={midi}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  e.preventDefault();
                  mouseDownKeyRef.current = midi;
                  triggerNoteOn(midi, 0.85);
                }}
                onMouseEnter={(e) => {
                  if (e.buttons === 1 && mouseDownKeyRef.current !== midi) {
                    if (mouseDownKeyRef.current !== null) {
                      triggerNoteOff(mouseDownKeyRef.current);
                    }
                    mouseDownKeyRef.current = midi;
                    triggerNoteOn(midi, 0.85);
                  }
                }}
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                }}
                className={`absolute top-0 h-[62%] rounded-b-md border shadow-lg z-10 cursor-pointer transition-colors flex items-end justify-center pb-2 ${
                  pressed
                    ? isRecording
                      ? 'bg-rose-500 border-rose-400'
                      : 'bg-sky-500 border-sky-400'
                    : inKey
                      ? 'bg-indigo-950 hover:bg-indigo-900 border-indigo-600/80'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-950'
                }`}
              >
                {inKey && !pressed && (
                  <span
                    className={`rounded-full ${
                      isRoot
                        ? 'w-2 h-2 bg-indigo-300'
                        : 'w-1.5 h-1.5 bg-indigo-400/80'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      )}
      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <DawContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxMenu.items}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {/* Mix Panel (Line / Layer / Note level) */}
      {mixTarget &&
        (() => {
          if (mixTarget.kind === 'line') {
            return (
              <DawMixPanel
                level="Line"
                label={line.name}
                mix={line.mix}
                onChange={(mix) => onUpdateLine({ ...line, mix })}
                onClose={() => setMixTarget(null)}
              />
            );
          }
          if (mixTarget.kind === 'layer') {
            const laneKey = String(mixTarget.lane);
            return (
              <DawMixPanel
                level="Layer"
                label={`Layer ${mixTarget.lane + 1}`}
                mix={line.layerMix?.[laneKey]}
                onChange={(mix) =>
                  onUpdateLine({
                    ...line,
                    layerMix: { ...(line.layerMix ?? {}), [laneKey]: mix },
                  })
                }
                onClose={() => setMixTarget(null)}
              />
            );
          }
          if (mixTarget.kind === 'pad') {
            const pad = drumPads.find((p) => p.midi === mixTarget.midi);
            if (!pad) return null;
            return (
              <DawMixPanel
                level="Layer"
                label={`Pad · ${pad.name}`}
                mix={pad.mix}
                onChange={(mix) =>
                  onUpdateLine({
                    ...line,
                    drumPads: drumPads.map((p) =>
                      p.midi === pad.midi ? { ...p, mix } : p,
                    ),
                  })
                }
                onClose={() => setMixTarget(null)}
              />
            );
          }
          const seg = line.segments.find((s) => s.id === mixTarget.segId);
          const note = seg?.notes.find((n) => n.id === mixTarget.noteId);
          if (!seg || !note) return null;
          return (
            <DawMixPanel
              level="Note"
              label={midiToName(note.midi)}
              mix={note.mix}
              onChange={(mix) =>
                onUpdateLine({
                  ...line,
                  segments: line.segments.map((s) =>
                    s.id === seg.id
                      ? {
                          ...s,
                          notes: s.notes.map((n) =>
                            n.id === note.id ? { ...n, mix } : n,
                          ),
                        }
                      : s,
                  ),
                })
              }
              onClose={() => setMixTarget(null)}
            />
          );
        })()}
    </div>
  );
};
