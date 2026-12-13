import React, { useEffect, useRef } from 'react';
import {
  SlidersHorizontal,
  X,
  RotateCcw,
  GitBranch,
  VolumeX,
} from 'lucide-react';
import type {
  DawMixSettings,
  SoundArtifact,
} from '../../shared/types';
import {
  DEFAULT_MIX,
  composeMix,
  formatMixValues,
  isMixModified,
  midiToName,
  normalizeMix,
} from '../utils/audioEngine';
import { ScrubNumberInput } from './ScrubNumberInput';

export type DawMixLevel = 'Sound' | 'Track' | 'Line' | 'Layer' | 'Note';

interface DawMixPanelProps {
  level: DawMixLevel;
  label: string;
  mix?: DawMixSettings | null;
  onChange: (next: DawMixSettings) => void;
  onClose: () => void;
}

function formatPanBadge(pan: number): string {
  const pct = Math.round(pan * 100);
  if (Math.abs(pct) <= 1) return 'C';
  return pct < 0 ? `${Math.abs(pct)}L` : `${pct}R`;
}

export const DawMixPanel: React.FC<DawMixPanelProps> = ({
  level,
  label,
  mix,
  onChange,
  onClose,
}) => {
  const current = normalizeMix(mix);
  const volPct = Math.round(current.volume * 100);
  const panPct = Math.round(current.pan * 100);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const setVolumePct = (pct: number) => {
    const clamped = Math.max(0, Math.min(150, pct));
    onChange({ ...current, volume: Number((clamped / 100).toFixed(3)) });
  };

  const setPanPct = (pct: number) => {
    const clamped = Math.max(-100, Math.min(100, pct));
    onChange({ ...current, pan: Number((clamped / 100).toFixed(3)) });
  };

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed top-16 right-4 w-80 z-50 bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-semibold text-sky-300 shrink-0">
            {level}
          </span>
          <span className="text-xs font-semibold text-zinc-100 truncate">
            {label}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_MIX })}
            title="Reset Mix"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Controls: Volume Balancing & Panning */}
      <div className="p-4 space-y-5">
        {/* Volume */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">Volume</span>
            <ScrubNumberInput
              value={volPct}
              unit="%"
              min={0}
              max={150}
              step={1}
              decimals={0}
              className="w-22 py-0.5 px-2"
              onChange={(v) => {
                if (v !== null) setVolumePct(v);
              }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={150}
            step={1}
            value={volPct}
            onChange={(e) => setVolumePct(Number(e.target.value))}
            className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-400"
          />
          <div className="flex justify-between text-[10px] font-mono text-zinc-500">
            <span>0%</span>
            <button
              type="button"
              onClick={() => setVolumePct(100)}
              className="hover:text-zinc-200 cursor-pointer"
            >
              100%
            </button>
            <span>150%</span>
          </div>
        </div>

        {/* Panning */}
        <div className="space-y-2 pt-3 border-t border-zinc-800/80">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-zinc-300">Pan</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono text-sky-300">
                {formatPanBadge(current.pan)}
              </span>
            </div>
            <ScrubNumberInput
              value={panPct}
              unit=""
              min={-100}
              max={100}
              step={2}
              decimals={0}
              className="w-22 py-0.5 px-2"
              onChange={(v) => {
                if (v !== null) setPanPct(v);
              }}
            />
          </div>

          <div className="relative flex items-center">
            <div className="absolute left-1/2 -translate-x-1/2 w-px h-3 bg-zinc-600 pointer-events-none" />
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={panPct}
              onChange={(e) => setPanPct(Number(e.target.value))}
              className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-400 relative z-10"
            />
          </div>

          <div className="flex justify-between text-[10px] font-mono text-zinc-500">
            <button
              type="button"
              onClick={() => setPanPct(-100)}
              className="hover:text-zinc-200 cursor-pointer"
            >
              L
            </button>
            <button
              type="button"
              onClick={() => setPanPct(0)}
              className="hover:text-zinc-200 cursor-pointer"
            >
              Center
            </button>
            <button
              type="button"
              onClick={() => setPanPct(100)}
              className="hover:text-zinc-200 cursor-pointer"
            >
              R
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};

export interface DawContextMenuItem {
  label: string;
  onClick: () => void;
}

interface DawContextMenuProps {
  x: number;
  y: number;
  items: DawContextMenuItem[];
  onClose: () => void;
}

export const DawContextMenu: React.FC<DawContextMenuProps> = ({
  x,
  y,
  items,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const clampedX = Math.min(x, window.innerWidth - 180);
  const clampedY = Math.min(y, window.innerHeight - 100);

  return (
    <div
      ref={menuRef}
      style={{ left: clampedX, top: clampedY }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 min-w-[148px] py-1 rounded-xl bg-zinc-900/95 backdrop-blur-md border border-zinc-700/80 shadow-2xl"
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          onClick={() => {
            item.onClick();
            onClose();
          }}
          className="w-full px-3 py-1.5 text-left text-xs text-zinc-100 hover:bg-sky-500/20 hover:text-sky-200 flex items-center gap-2 cursor-pointer transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
          {item.label}
        </button>
      ))}
    </div>
  );
};

export type MixTreeNodeTarget =
  | { kind: 'sound' }
  | { kind: 'track'; trackId: string }
  | { kind: 'line'; trackId: string; lineId: string }
  | { kind: 'layer'; trackId: string; lineId: string; lane: number }
  | {
      kind: 'note';
      trackId: string;
      lineId: string;
      segId: string;
      noteId: string;
    };

interface DawMixTreePanelProps {
  artifact: SoundArtifact;
  onSelectTarget: (target: MixTreeNodeTarget) => void;
  onClose: () => void;
}

function formatEffectiveMix(mix: DawMixSettings): string {
  const volPct = Math.round(mix.volume * 100);
  const panPct = Math.round(mix.pan * 100);
  const panStr =
    Math.abs(panPct) <= 1
      ? 'C'
      : panPct < 0
        ? `${Math.abs(panPct)}L`
        : `${panPct}R`;
  return `${volPct}% · ${panStr}`;
}

export const DawMixTreePanel: React.FC<DawMixTreePanelProps> = ({
  artifact,
  onSelectTarget,
  onClose,
}) => {
  const soundEff = composeMix(artifact.mix);
  const soundMod = isMixModified(artifact.mix);

  // Count total active overrides across the entire tree for the End Result header
  let overrideCount = soundMod ? 1 : 0;
  for (const t of artifact.tracks) {
    if (isMixModified(t.mix)) overrideCount++;
    for (const l of t.lines) {
      if (isMixModified(l.mix)) overrideCount++;
      if (l.layerMix) {
        for (const lm of Object.values(l.layerMix)) {
          if (isMixModified(lm)) overrideCount++;
        }
      }
      for (const s of l.segments) {
        for (const n of s.notes) {
          if (isMixModified(n.mix)) overrideCount++;
        }
      }
    }
  }

  return (
    <aside
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed top-12 right-0 bottom-0 w-96 z-40 bg-zinc-900/95 backdrop-blur-md border-l border-zinc-800 flex flex-col shadow-2xl"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold text-zinc-100">Mix Tree</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Mix Tree"
          className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* End Result Summary at the Top of the Tree */}
      <div className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-950/70 shrink-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
          End Result · Master Output
        </div>
        <button
          type="button"
          onClick={() => onSelectTarget({ kind: 'sound' })}
          className="w-full rounded-xl bg-zinc-900 hover:bg-zinc-800/90 border border-sky-500/35 px-3 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {artifact.name}
            </div>
            <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
              {artifact.tracks.filter((t) => !t.muted).length}/
              {artifact.tracks.length} tracks active ·{' '}
              {overrideCount === 0
                ? 'Not mixed'
                : `${overrideCount} mix ${overrideCount === 1 ? 'override' : 'overrides'}`}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-[11px] font-mono font-semibold text-sky-300">
              {formatEffectiveMix(soundEff)}
            </div>
          </div>
        </button>
      </div>

      {/* Hierarchical Mix Tree */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 text-xs">
        {artifact.tracks.map((track) => {
          const trackEff = composeMix(artifact.mix, track.mix);
          const trackMod = isMixModified(track.mix);

          return (
            <div
              key={track.id}
              className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 overflow-hidden"
            >
              {/* Track Node */}
              <button
                type="button"
                onClick={() =>
                  onSelectTarget({ kind: 'track', trackId: track.id })
                }
                className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-zinc-800/60 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[9px] font-mono uppercase text-zinc-400 shrink-0">
                    Track
                  </span>
                  <span
                    className={`font-semibold truncate ${
                      track.muted ? 'text-zinc-500 line-through' : 'text-zinc-100'
                    }`}
                  >
                    {track.name}
                  </span>
                  {track.muted && (
                    <VolumeX className="w-3 h-3 text-rose-400 shrink-0" />
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                  {trackMod ? (
                    <span className="text-sky-300">
                      {formatMixValues(track.mix)}
                    </span>
                  ) : (
                    <span className="text-zinc-600">Default</span>
                  )}
                  <span className="text-zinc-500">→</span>
                  <span className="text-zinc-300">
                    {formatEffectiveMix(trackEff)}
                  </span>
                </div>
              </button>

              {/* Nested Lines */}
              {track.lines.length > 0 && (
                <div className="border-t border-zinc-800/60 pl-4 pr-2 py-1.5 space-y-1.5">
                  {track.lines.map((line) => {
                    const lineEff = composeMix(
                      artifact.mix,
                      track.mix,
                      line.mix,
                    );
                    const lineMod = isMixModified(line.mix);

                    // Collect lanes present in segments or layerMix
                    const laneSet = new Set<number>();
                    for (const s of line.segments) laneSet.add(s.lane);
                    if (line.layerMix) {
                      for (const k of Object.keys(line.layerMix)) {
                        const n = Number(k);
                        if (Number.isFinite(n)) laneSet.add(n);
                      }
                    }
                    const lanes = Array.from(laneSet).sort((a, b) => a - b);

                    return (
                      <div
                        key={line.id}
                        className="border-l border-zinc-800 pl-2.5 space-y-1"
                      >
                        {/* Line Node */}
                        <button
                          type="button"
                          onClick={() =>
                            onSelectTarget({
                              kind: 'line',
                              trackId: track.id,
                              lineId: line.id,
                            })
                          }
                          className="w-full px-2 py-1 rounded-lg hover:bg-zinc-800/60 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="px-1 py-0.5 rounded bg-zinc-800/80 text-[9px] font-mono uppercase text-zinc-400 shrink-0">
                              Line
                            </span>
                            <span className="text-zinc-200 font-medium truncate">
                              {line.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                            {lineMod ? (
                              <span className="text-sky-300">
                                {formatMixValues(line.mix)}
                              </span>
                            ) : (
                              <span className="text-zinc-600">Default</span>
                            )}
                            <span className="text-zinc-500">→</span>
                            <span className="text-zinc-300">
                              {formatEffectiveMix(lineEff)}
                            </span>
                          </div>
                        </button>

                        {/* Nested Layers & Mixed Notes */}
                        {lanes.map((lane) => {
                          const layerMix = line.layerMix?.[String(lane)];
                          const layerMod = isMixModified(layerMix);
                          const layerEff = composeMix(
                            artifact.mix,
                            track.mix,
                            line.mix,
                            layerMix,
                          );

                          const mixedNotes: Array<{
                            segId: string;
                            noteId: string;
                            midi: number;
                            mix: DawMixSettings;
                          }> = [];
                          for (const seg of line.segments) {
                            if (seg.lane !== lane) continue;
                            for (const n of seg.notes) {
                              if (isMixModified(n.mix) && n.mix) {
                                mixedNotes.push({
                                  segId: seg.id,
                                  noteId: n.id,
                                  midi: n.midi,
                                  mix: n.mix,
                                });
                              }
                            }
                          }

                          return (
                            <div
                              key={lane}
                              className="ml-2.5 border-l border-zinc-800/80 pl-2 space-y-0.5"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTarget({
                                    kind: 'layer',
                                    trackId: track.id,
                                    lineId: line.id,
                                    lane,
                                  })
                                }
                                className="w-full px-2 py-1 rounded-md hover:bg-zinc-800/60 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                              >
                                <span className="text-[11px] font-mono text-zinc-400">
                                  Layer {lane + 1}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                                  {layerMod ? (
                                    <span className="text-sky-300">
                                      {formatMixValues(layerMix)}
                                    </span>
                                  ) : (
                                    <span className="text-zinc-600">
                                      Default
                                    </span>
                                  )}
                                  <span className="text-zinc-500">→</span>
                                  <span className="text-zinc-300">
                                    {formatEffectiveMix(layerEff)}
                                  </span>
                                </div>
                              </button>

                              {mixedNotes.map((mn) => {
                                const noteEff = composeMix(
                                  artifact.mix,
                                  track.mix,
                                  line.mix,
                                  layerMix,
                                  mn.mix,
                                );
                                return (
                                  <button
                                    key={`${mn.segId}-${mn.noteId}`}
                                    type="button"
                                    onClick={() =>
                                      onSelectTarget({
                                        kind: 'note',
                                        trackId: track.id,
                                        lineId: line.id,
                                        segId: mn.segId,
                                        noteId: mn.noteId,
                                      })
                                    }
                                    className="w-full ml-2.5 px-2 py-0.5 rounded hover:bg-zinc-800/60 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                                  >
                                    <span className="text-[10px] font-mono text-indigo-300">
                                      Note {midiToName(mn.midi)}
                                    </span>
                                    <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                                      <span className="text-sky-300">
                                        {formatMixValues(mn.mix)}
                                      </span>
                                      <span className="text-zinc-500">→</span>
                                      <span className="text-zinc-300">
                                        {formatEffectiveMix(noteEff)}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
