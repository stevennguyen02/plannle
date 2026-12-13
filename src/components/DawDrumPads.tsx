import React, { useEffect, useRef, useState } from 'react';
import { Library, Upload, X, SlidersHorizontal, Check } from 'lucide-react';
import type {
  DawDrumPad,
  DawSampleInstrument,
} from '../../shared/types';
import {
  DRUM_PAD_BY_MIDI,
  findSfzZoneForDrumMidi,
} from '../utils/drumPresets';
import { isMixModified, midiToName } from '../utils/audioEngine';

interface DawDrumPadsProps {
  pads: DawDrumPad[];
  kitInstrument: DawSampleInstrument | null;
  sampleLibrary: DawSampleInstrument[];
  activeKeys: Set<number>;
  isRecording: boolean;
  onTriggerPad: (midi: number) => void;
  onAssignPadSample: (midi: number, sample: DawSampleInstrument | null) => void;
  onUploadAndAssignPad: (midi: number) => Promise<void>;
  onOpenPadMix: (midi: number) => void;
}

export const DawDrumPads: React.FC<DawDrumPadsProps> = ({
  pads,
  kitInstrument,
  sampleLibrary,
  activeKeys,
  isRecording,
  onTriggerPad,
  onAssignPadSample,
  onUploadAndAssignPad,
  onOpenPadMix,
}) => {
  const [assigningMidi, setAssigningMidi] = useState<number | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (assigningMidi === null) return;
    const onDown = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setAssigningMidi(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAssigningMidi(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [assigningMidi]);

  // Classic MPC 4x4 visual order: Row 4 (12..15) at top -> Row 1 (0..3) at bottom
  const orderedPads: DawDrumPad[] = [
    ...pads.slice(12, 16),
    ...pads.slice(8, 12),
    ...pads.slice(4, 8),
    ...pads.slice(0, 4),
  ];

  const isSfzKitLoaded = Boolean(kitInstrument && kitInstrument.format === 'sfz');
  const assigningPad =
    assigningMidi !== null
      ? pads.find((p) => p.midi === assigningMidi) ?? null
      : null;

  return (
    <div className="h-72 shrink-0 border-t border-zinc-800 bg-zinc-900/90 px-4 py-3 flex items-center justify-center relative select-none">
      <div className="w-full max-w-2xl h-full grid grid-cols-4 grid-rows-4 gap-2">
        {orderedPads.map((pad) => {
          const spec = DRUM_PAD_BY_MIDI[pad.midi];
          const sfzSampleName = findSfzZoneForDrumMidi(kitInstrument, pad.midi);
          const hasCustomSample = Boolean(pad.sample);
          const isEmpty = !hasCustomSample && isSfzKitLoaded && !sfzSampleName;
          const pressed = activeKeys.has(pad.midi);
          const mixed = isMixModified(pad.mix);
          const subLabel = hasCustomSample
            ? pad.sample!.name
            : isSfzKitLoaded
              ? sfzSampleName ?? 'Empty'
              : 'Synth';

          return (
            <div
              key={pad.midi}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                onTriggerPad(pad.midi);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setAssigningMidi(pad.midi);
              }}
              style={{
                borderColor: pressed
                  ? isRecording
                    ? '#fb7185'
                    : '#38bdf8'
                  : undefined,
              }}
              className={`group relative rounded-xl border px-2.5 py-1.5 flex flex-col justify-between cursor-pointer transition-all ${
                pressed
                  ? isRecording
                    ? 'bg-rose-500/30 scale-[0.98] shadow-[0_0_18px_rgba(251,113,133,0.35)]'
                    : 'bg-sky-500/25 scale-[0.98] shadow-[0_0_18px_rgba(56,189,248,0.3)]'
                  : isEmpty
                    ? 'bg-zinc-950/40 border-dashed border-zinc-800/80 opacity-50 hover:opacity-80'
                    : 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-600 hover:bg-zinc-900'
              }`}
            >
              {/* Top accent bar */}
              {!isEmpty && (
                <div
                  style={{ backgroundColor: spec?.accent ?? '#38bdf8' }}
                  className="absolute top-0 left-2.5 right-2.5 h-[2px] rounded-full opacity-75"
                />
              )}

              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-zinc-100 truncate">
                  {pad.name}
                </span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title="Mix Pad"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenPadMix(pad.midi);
                    }}
                    className={`p-0.5 rounded cursor-pointer transition-opacity ${
                      mixed
                        ? 'opacity-100 text-sky-400'
                        : 'opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Assign Sample to Pad"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAssigningMidi(pad.midi);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-500 hover:text-sky-300 cursor-pointer transition-opacity"
                  >
                    <Library className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1 text-[9px] font-mono">
                <span
                  className={`truncate ${
                    hasCustomSample
                      ? 'text-sky-300'
                      : isEmpty
                        ? 'text-zinc-600'
                        : sfzSampleName
                          ? 'text-emerald-300'
                          : 'text-zinc-500'
                  }`}
                >
                  {subLabel}
                </span>
                <span className="text-zinc-600 shrink-0">
                  {midiToName(pad.midi)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Per-Pad Sample Assignment Popover */}
      {assigningPad && (
        <div
          ref={popoverRef}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute bottom-4 right-4 w-72 z-40 rounded-2xl bg-zinc-900/95 backdrop-blur-md border border-zinc-700/80 shadow-2xl overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <Library className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="text-xs font-semibold text-zinc-100 truncate">
                Pad · {assigningPad.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAssigningMidi(null)}
              className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto py-1">
            <button
              type="button"
              onClick={() => {
                onAssignPadSample(assigningPad.midi, null);
                setAssigningMidi(null);
              }}
              className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between cursor-pointer ${
                !assigningPad.sample
                  ? 'bg-sky-500/15 text-sky-200'
                  : 'text-zinc-300 hover:bg-zinc-800/80'
              }`}
            >
              <span>
                {isSfzKitLoaded ? 'Use Kit / Empty' : 'Built-in Drum Synth'}
              </span>
              {!assigningPad.sample && (
                <Check className="w-3.5 h-3.5 text-sky-400" />
              )}
            </button>

            {sampleLibrary.length > 0 && (
              <div className="my-1 border-t border-zinc-800" />
            )}

            {sampleLibrary.map((inst) => {
              const active = assigningPad.sample?.id === inst.id;
              return (
                <button
                  key={inst.id}
                  type="button"
                  onClick={() => {
                    onAssignPadSample(assigningPad.midi, inst);
                    setAssigningMidi(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 text-sky-200'
                      : 'text-zinc-300 hover:bg-zinc-800/80'
                  }`}
                >
                  <span className="truncate">{inst.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1 py-0.5 rounded bg-zinc-800 text-[9px] font-mono uppercase text-zinc-400">
                      {inst.format === 'sfz' ? 'SFZ' : 'WAV'}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-sky-400" />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="p-2 border-t border-zinc-800 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const targetMidi = assigningPad.midi;
                setAssigningMidi(null);
                void onUploadAndAssignPad(targetMidi);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              Upload One-Shot
            </button>
            <button
              type="button"
              onClick={() => {
                const targetMidi = assigningPad.midi;
                setAssigningMidi(null);
                onOpenPadMix(targetMidi);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium cursor-pointer"
            >
              Mix
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
