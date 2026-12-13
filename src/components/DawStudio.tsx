import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Music,
  Plus,
  ChevronDown,
  Trash2,
  Play,
  Square,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  GitBranch,
} from 'lucide-react';
import type {
  DawLine,
  DawMixSettings,
  DawTrack,
  SoundArtifact,
} from '../../shared/types';
import {
  composeMix,
  dawAudio,
  getLineMixInfo,
  getSoundMixInfo,
  getTrackMixInfo,
  isMixModified,
  midiToName,
} from '../utils/audioEngine';
import { getResolvedDrumPads } from '../utils/drumPresets';
import { ScrubNumberInput } from './ScrubNumberInput';
import { DawLineView } from './DawLineView';
import {
  DawContextMenu,
  DawMixPanel,
  DawMixTreePanel,
  type DawContextMenuItem,
  type MixTreeNodeTarget,
} from './DawMixPanel';

function getLineDuration(line: DawLine): number {
  let maxEnd = 0;
  for (const seg of line.segments) {
    maxEnd = Math.max(maxEnd, seg.startSec + seg.durationSec);
  }
  return maxEnd;
}

export const DawStudio: React.FC = () => {
  const [artifacts, setArtifacts] = useState<SoundArtifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<SoundArtifact | null>(
    null,
  );
  const [artifactMenuOpen, setArtifactMenuOpen] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newArtifactName, setNewArtifactName] = useState('');

  // Currently opened Line View (null = Tracks arrangement view)
  const [openLineTarget, setOpenLineTarget] = useState<{
    trackId: string;
    lineId: string;
  } | null>(null);

  // Full arrangement playback
  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const playRafRef = useRef<number>(0);

  // Mix panel, Mix Tree & right-click context menu state
  const [mixTarget, setMixTarget] = useState<MixTreeNodeTarget | null>(null);
  const [mixTreeOpen, setMixTreeOpen] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    items: DawContextMenuItem[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await window.plannle.listSoundArtifacts();
      if (cancelled) return;
      if (list.length === 0) {
        const starter = await window.plannle.createSoundArtifact('Sound 1');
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

  const persistArtifact = useCallback(async (next: SoundArtifact) => {
    setActiveArtifact(next);
    setArtifacts((prev) => prev.map((a) => (a.id === next.id ? next : a)));
    const saved = await window.plannle.saveSoundArtifact(next);
    setActiveArtifact((curr) => (curr && curr.id === saved.id ? saved : curr));
    setArtifacts((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
  }, []);

  const stopArrangement = useCallback(() => {
    cancelAnimationFrame(playRafRef.current);
    dawAudio.stopAllScheduled();
    setIsPlayingAll(false);
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(playRafRef.current);
      dawAudio.stopAllScheduled();
    };
  }, []);

  const playArrangement = useCallback(async () => {
    if (!activeArtifact) return;
    stopArrangement();

    const instrumentsToLoad = activeArtifact.tracks.flatMap((t) =>
      t.muted
        ? []
        : t.lines.flatMap((l) => [
            l.instrument,
            l.drumKit ?? null,
            ...(l.drumPads ?? []).map((p) => p.sample),
            ...l.segments.flatMap((s) => [
              s.instrument ?? null,
              ...(s.drumPads ?? []).map((p) => p.sample),
            ]),
          ]),
    );
    await Promise.all(
      instrumentsToLoad.map((inst) => dawAudio.preloadInstrument(inst)),
    );

    let maxEnd = 0;
    for (const track of activeArtifact.tracks) {
      if (track.muted) continue;
      const trackMix: DawMixSettings = track.mix ?? {
        volume: track.volume ?? 1,
        pan: 0,
      };
      let cursorSec = 0;
      for (const line of track.lines) {
        const lineDur = getLineDuration(line);
        const defaultPads = getResolvedDrumPads(line.drumPads);
        for (const seg of line.segments) {
          const layerMix = line.layerMix?.[String(seg.lane)];
          const segMode = seg.mode ?? line.mode ?? 'piano';
          const segInstrument =
            seg.instrument !== undefined
              ? seg.instrument
              : segMode === 'drums'
                ? (line.drumKit ?? null)
                : line.instrument;
          const segPads = seg.drumPads
            ? getResolvedDrumPads(seg.drumPads)
            : defaultPads;
          const padByMidi = new Map(segPads.map((p) => [p.midi, p]));

          for (const note of seg.notes) {
            const absStart = cursorSec + seg.startSec + note.startSec;
            if (segMode === 'drums') {
              const pad = padByMidi.get(note.midi);
              const eff = composeMix(
                activeArtifact.mix,
                trackMix,
                line.mix,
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
                absStart,
              );
            } else {
              const eff = composeMix(
                activeArtifact.mix,
                trackMix,
                line.mix,
                layerMix,
                note.mix,
              );
              dawAudio.scheduleNote(
                note.midi,
                absStart,
                note.durationSec,
                segInstrument,
                note.velocity,
                eff.volume,
                eff.pan,
              );
            }
            maxEnd = Math.max(maxEnd, absStart + note.durationSec);
          }
        }
        cursorSec += lineDur;
      }
    }

    if (maxEnd <= 0.05) return;
    setIsPlayingAll(true);
    const startPerf = performance.now();
    const tick = () => {
      const elapsed = (performance.now() - startPerf) / 1000;
      if (elapsed >= maxEnd + 0.2) {
        stopArrangement();
        return;
      }
      playRafRef.current = requestAnimationFrame(tick);
    };
    playRafRef.current = requestAnimationFrame(tick);
  }, [activeArtifact, stopArrangement]);

  const handleCreateArtifact = async (e?: React.FormEvent) => {
    e?.preventDefault();
    stopArrangement();
    const name = newArtifactName.trim() || `Sound ${artifacts.length + 1}`;
    const created = await window.plannle.createSoundArtifact(name);
    setArtifacts((prev) => [...prev, created]);
    setActiveArtifact(created);
    setOpenLineTarget(null);
    setNewArtifactName('');
    setCreatingNew(false);
    setArtifactMenuOpen(false);
  };

  const handleDeleteArtifact = async (id: string) => {
    stopArrangement();
    await window.plannle.deleteSoundArtifact(id);
    const remaining = artifacts.filter((a) => a.id !== id);
    if (remaining.length === 0) {
      const fresh = await window.plannle.createSoundArtifact('Sound 1');
      setArtifacts([fresh]);
      setActiveArtifact(fresh);
    } else {
      setArtifacts(remaining);
      if (activeArtifact?.id === id) {
        setActiveArtifact(remaining[0]);
      }
    }
    setOpenLineTarget(null);
  };

  const handleAddTrack = () => {
    if (!activeArtifact) return;
    const newTrack: DawTrack = {
      id: `track-${Date.now().toString(36)}`,
      name: `Track ${activeArtifact.tracks.length + 1}`,
      muted: false,
      volume: 1,
      lines: [],
    };
    void persistArtifact({
      ...activeArtifact,
      tracks: [...activeArtifact.tracks, newTrack],
    });
  };

  const handleUpdateTrack = (trackId: string, partial: Partial<DawTrack>) => {
    if (!activeArtifact) return;
    void persistArtifact({
      ...activeArtifact,
      tracks: activeArtifact.tracks.map((t) =>
        t.id === trackId ? { ...t, ...partial } : t,
      ),
    });
  };

  const handleDeleteTrack = (trackId: string) => {
    if (!activeArtifact || activeArtifact.tracks.length <= 1) return;
    void persistArtifact({
      ...activeArtifact,
      tracks: activeArtifact.tracks.filter((t) => t.id !== trackId),
    });
  };

  const handleAddLine = async (trackId: string) => {
    if (!activeArtifact) return;
    stopArrangement();
    const track = activeArtifact.tracks.find((t) => t.id === trackId);
    if (!track) return;

    const newLine: DawLine = {
      id: `line-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: `Line ${track.lines.length + 1}`,
      startSec: 0,
      instrument: null,
      segments: [],
    };

    const next: SoundArtifact = {
      ...activeArtifact,
      tracks: activeArtifact.tracks.map((t) =>
        t.id === trackId ? { ...t, lines: [...t.lines, newLine] } : t,
      ),
    };
    await persistArtifact(next);
    setOpenLineTarget({ trackId, lineId: newLine.id });
  };

  const handleDeleteLine = (trackId: string, lineId: string) => {
    if (!activeArtifact) return;
    void persistArtifact({
      ...activeArtifact,
      tracks: activeArtifact.tracks.map((t) =>
        t.id === trackId
          ? { ...t, lines: t.lines.filter((l) => l.id !== lineId) }
          : t,
      ),
    });
  };

  const handleUpdateOpenLine = (updatedLine: DawLine) => {
    if (!activeArtifact || !openLineTarget) return;
    void persistArtifact({
      ...activeArtifact,
      tracks: activeArtifact.tracks.map((t) =>
        t.id === openLineTarget.trackId
          ? {
              ...t,
              lines: t.lines.map((l) =>
                l.id === updatedLine.id ? updatedLine : l,
              ),
            }
          : t,
      ),
    });
  };

  // If a Line is open, render the Line View directly
  if (openLineTarget && activeArtifact) {
    const track = activeArtifact.tracks.find(
      (t) => t.id === openLineTarget.trackId,
    );
    const line = track?.lines.find((l) => l.id === openLineTarget.lineId);
    if (track && line) {
      const trackMix: DawMixSettings | undefined = track.mix;
      return (
        <DawLineView
          trackName={track.name}
          line={line}
          bpm={activeArtifact.bpm}
          soundMix={activeArtifact.mix}
          trackMix={trackMix}
          onUpdateLine={handleUpdateOpenLine}
          onBack={() => setOpenLineTarget(null)}
        />
      );
    }
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-zinc-950 overflow-hidden">
      {/* Top DAW Bar */}
      <div className="h-12 shrink-0 border-b border-zinc-800/80 bg-zinc-900/60 px-3 flex items-center justify-between gap-3">
        {/* Left: Sound Artifact Switcher + New */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <button
              type="button"
              onClick={() => setArtifactMenuOpen((o) => !o)}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtxMenu({
                  x: e.clientX,
                  y: e.clientY,
                  items: [
                    {
                      label: 'Mix Sound',
                      onClick: () => setMixTarget({ kind: 'sound' }),
                    },
                  ],
                });
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer transition-colors"
            >
              <Music className="w-3.5 h-3.5 text-sky-400" />
              <span className="max-w-[180px] truncate">
                {activeArtifact?.name ?? 'DAW'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
            </button>

            {artifactMenuOpen && (
              <div className="absolute left-0 mt-1.5 w-64 bg-zinc-900/95 backdrop-blur-md border border-zinc-800 rounded-xl shadow-2xl overflow-hidden z-30">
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
                            stopArrangement();
                            setActiveArtifact(art);
                            setOpenLineTarget(null);
                            setArtifactMenuOpen(false);
                          }}
                          className="flex-1 text-left truncate cursor-pointer"
                        >
                          {art.name}
                        </button>
                        <button
                          type="button"
                          title="Delete sound artifact"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteArtifact(art.id);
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
                    <form
                      onSubmit={handleCreateArtifact}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={newArtifactName}
                        onChange={(e) => setNewArtifactName(e.target.value)}
                        placeholder="Sound artifact name"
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
                      New Sound Artifact
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setArtifactMenuOpen(true);
              setCreatingNew(true);
            }}
            title="New Sound Artifact"
            className="p-1.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-sky-300 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Play All, Mix Sound & BPM */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              isPlayingAll ? stopArrangement() : void playArrangement()
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              isPlayingAll
                ? 'bg-sky-500 text-zinc-950'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
            }`}
          >
            {isPlayingAll ? (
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

          {activeArtifact && (() => {
            const soundInfo = getSoundMixInfo(activeArtifact);
            return (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMixTreeOpen(false);
                    setMixTarget((curr) =>
                      curr?.kind === 'sound' ? null : { kind: 'sound' },
                    );
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    mixTarget?.kind === 'sound' ||
                    isMixModified(activeArtifact.mix)
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Mix
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMixTarget(null);
                    setMixTreeOpen((o) => !o);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                    mixTreeOpen || soundInfo.isMixed
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Mix Tree
                </button>
              </>
            );
          })()}

          {activeArtifact && (
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <span>BPM</span>
              <ScrubNumberInput
                value={activeArtifact.bpm}
                unit=""
                min={40}
                max={240}
                step={1}
                decimals={0}
                className="w-16"
                onChange={(val) => {
                  if (val === null) return;
                  setActiveArtifact((prev) =>
                    prev ? { ...prev, bpm: val } : prev,
                  );
                }}
                onCommit={(val) => {
                  if (val === null || !activeArtifact) return;
                  void persistArtifact({ ...activeArtifact, bpm: val });
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Simple Tracks + Lines Workspace */}
      <div className="flex-1 overflow-auto p-5">
        <div className="space-y-2.5">
          {activeArtifact?.tracks.map((track) => {
            const trackMixObj: DawMixSettings | undefined = track.mix;
            const trackInfo = getTrackMixInfo(track, activeArtifact.mix);
            return (
            <div
              key={track.id}
              className="flex items-stretch gap-3 min-h-[76px]"
            >
              {/* Left Track Block */}
              <div
                onContextMenu={(e) => {
                  e.preventDefault();
                  setCtxMenu({
                    x: e.clientX,
                    y: e.clientY,
                    items: [
                      {
                        label: `Mix ${track.name}`,
                        onClick: () =>
                          setMixTarget({ kind: 'track', trackId: track.id }),
                      },
                    ],
                  });
                }}
                className={`w-52 shrink-0 rounded-xl bg-zinc-900 border px-3 py-2.5 flex flex-col justify-between transition-colors ${
                  mixTarget?.kind === 'track' && mixTarget.trackId === track.id
                    ? 'border-sky-400/70'
                    : trackInfo.isMixed
                      ? 'border-sky-500/35'
                      : 'border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={track.name}
                    onChange={(e) =>
                      handleUpdateTrack(track.id, { name: e.target.value })
                    }
                    className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-zinc-100 focus:outline-none border-b border-transparent focus:border-sky-500"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setMixTarget((curr) =>
                          curr?.kind === 'track' && curr.trackId === track.id
                            ? null
                            : { kind: 'track', trackId: track.id },
                        )
                      }
                      title="Mix Track"
                      className={`p-1 rounded-md cursor-pointer transition-colors ${
                        (mixTarget?.kind === 'track' &&
                          mixTarget.trackId === track.id) ||
                        trackInfo.isMixed
                          ? 'text-sky-300 bg-sky-500/15'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateTrack(track.id, { muted: !track.muted })
                      }
                      title={track.muted ? 'Unmute' : 'Mute'}
                      className={`p-1 rounded-md cursor-pointer transition-colors ${
                        track.muted
                          ? 'text-rose-400 bg-rose-500/10'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
                      }`}
                    >
                      {track.muted ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {activeArtifact.tracks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTrack(track.id)}
                        title="Delete track"
                        className="p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-[10px] font-mono text-zinc-500">
                  {track.lines.length}{' '}
                  {track.lines.length === 1 ? 'line' : 'lines'}
                </div>
              </div>

              {/* Right: Lines Row + Add Line (+) Button */}
              <div className="flex-1 flex items-center gap-2.5 overflow-x-auto pb-1">
                {track.lines.map((line) => {
                  const dur = getLineDuration(line);
                  const noteCount = line.segments.reduce(
                    (acc, s) => acc + s.notes.length,
                    0,
                  );
                  const lineInfo = getLineMixInfo(
                    line,
                    activeArtifact.mix,
                    trackMixObj,
                  );
                  return (
                    <div
                      key={line.id}
                      onClick={() => {
                        stopArrangement();
                        setOpenLineTarget({
                          trackId: track.id,
                          lineId: line.id,
                        });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          items: [
                            {
                              label: `Mix ${line.name}`,
                              onClick: () =>
                                setMixTarget({
                                  kind: 'line',
                                  trackId: track.id,
                                  lineId: line.id,
                                }),
                            },
                          ],
                        });
                      }}
                      className={`group relative min-w-[168px] max-w-[240px] h-[76px] rounded-xl bg-zinc-900/80 hover:bg-zinc-900 border px-3 py-2 flex flex-col justify-between cursor-pointer transition-colors shrink-0 ${
                        mixTarget?.kind === 'line' &&
                        mixTarget.lineId === line.id
                          ? 'border-sky-400'
                          : lineInfo.isMixed
                            ? 'border-sky-500/40 hover:border-sky-400/70'
                            : 'border-zinc-800 hover:border-sky-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-100 truncate">
                          {line.name}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteLine(track.id, line.id);
                          }}
                          title="Delete line"
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-500 hover:text-rose-400 cursor-pointer transition-opacity"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400">
                        <span className="truncate text-sky-400/90">
                          {line.instrument
                            ? line.instrument.name
                            : line.mode === 'drums'
                              ? 'Drums'
                              : 'Piano'}
                        </span>
                        <span className="shrink-0 text-zinc-500">
                          {dur > 0 ? `${dur.toFixed(1)}s` : `${noteCount}n`}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {/* + Button to the right of tracks to add a Line */}
                <button
                  type="button"
                  onClick={() => void handleAddLine(track.id)}
                  title="Add Line"
                  className="h-[76px] w-14 shrink-0 rounded-xl border border-dashed border-zinc-800 hover:border-sky-500/60 bg-zinc-900/30 hover:bg-sky-500/10 text-zinc-500 hover:text-sky-300 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
            );
          })}

          {/* + Button below tracks to add another Track */}
          <button
            type="button"
            onClick={handleAddTrack}
            title="Add Track"
            className="w-52 h-11 rounded-xl border border-dashed border-zinc-800 hover:border-sky-500/60 bg-zinc-900/30 hover:bg-sky-500/10 text-zinc-400 hover:text-sky-300 inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Track
          </button>
        </div>
      </div>

      {/* Right-Click Context Menu */}
      {ctxMenu && (
        <DawContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxMenu.items}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {/* Mix Tree Panel */}
      {mixTreeOpen && activeArtifact && (
        <DawMixTreePanel
          artifact={activeArtifact}
          onSelectTarget={(target) => setMixTarget(target)}
          onClose={() => setMixTreeOpen(false)}
        />
      )}

      {/* Mix Panel (Sound / Track / Line / Layer / Note level) */}
      {mixTarget &&
        activeArtifact &&
        (() => {
          if (mixTarget.kind === 'sound') {
            return (
              <DawMixPanel
                level="Sound"
                label={activeArtifact.name}
                mix={activeArtifact.mix}
                onChange={(mix) =>
                  void persistArtifact({ ...activeArtifact, mix })
                }
                onClose={() => setMixTarget(null)}
              />
            );
          }
          if (mixTarget.kind === 'track') {
            const track = activeArtifact.tracks.find(
              (t) => t.id === mixTarget.trackId,
            );
            if (!track) return null;
            return (
              <DawMixPanel
                level="Track"
                label={track.name}
                mix={track.mix}
                onChange={(mix) =>
                  handleUpdateTrack(track.id, { mix, volume: mix.volume })
                }
                onClose={() => setMixTarget(null)}
              />
            );
          }
          const track = activeArtifact.tracks.find(
            (t) => t.id === mixTarget.trackId,
          );
          const line = track?.lines.find((l) => l.id === mixTarget.lineId);
          if (!track || !line) return null;
          if (mixTarget.kind === 'line') {
            return (
              <DawMixPanel
                level="Line"
                label={line.name}
                mix={line.mix}
                onChange={(mix) => {
                  void persistArtifact({
                    ...activeArtifact,
                    tracks: activeArtifact.tracks.map((t) =>
                      t.id === track.id
                        ? {
                            ...t,
                            lines: t.lines.map((l) =>
                              l.id === line.id ? { ...l, mix } : l,
                            ),
                          }
                        : t,
                    ),
                  });
                }}
                onClose={() => setMixTarget(null)}
              />
            );
          }
          if (mixTarget.kind === 'layer') {
            const laneKey = String(mixTarget.lane);
            return (
              <DawMixPanel
                level="Layer"
                label={`${line.name} · Layer ${mixTarget.lane + 1}`}
                mix={line.layerMix?.[laneKey]}
                onChange={(mix) => {
                  void persistArtifact({
                    ...activeArtifact,
                    tracks: activeArtifact.tracks.map((t) =>
                      t.id === track.id
                        ? {
                            ...t,
                            lines: t.lines.map((l) =>
                              l.id === line.id
                                ? {
                                    ...l,
                                    layerMix: {
                                      ...(l.layerMix ?? {}),
                                      [laneKey]: mix,
                                    },
                                  }
                                : l,
                            ),
                          }
                        : t,
                    ),
                  });
                }}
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
              label={`${line.name} · ${midiToName(note.midi)}`}
              mix={note.mix}
              onChange={(mix) => {
                void persistArtifact({
                  ...activeArtifact,
                  tracks: activeArtifact.tracks.map((t) =>
                    t.id === track.id
                      ? {
                          ...t,
                          lines: t.lines.map((l) =>
                            l.id === line.id
                              ? {
                                  ...l,
                                  segments: l.segments.map((s) =>
                                    s.id === seg.id
                                      ? {
                                          ...s,
                                          notes: s.notes.map((n) =>
                                            n.id === note.id
                                              ? { ...n, mix }
                                              : n,
                                          ),
                                        }
                                      : s,
                                  ),
                                }
                              : l,
                          ),
                        }
                      : t,
                  ),
                });
              }}
              onClose={() => setMixTarget(null)}
            />
          );
        })()}
    </div>
  );
};
