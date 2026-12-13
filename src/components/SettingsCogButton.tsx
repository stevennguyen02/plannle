import React, { useEffect, useRef, useState } from 'react';
import { Settings, RefreshCw, Piano, Check, X } from 'lucide-react';
import { midiManager, type MidiStateSnapshot } from '../utils/midiManager';
import { midiToName } from '../utils/audioEngine';

export const SettingsCogButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [midiState, setMidiState] = useState<MidiStateSnapshot>(() =>
    midiManager.getSnapshot(),
  );
  const [connecting, setConnecting] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return midiManager.subscribeState(setMidiState);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!midiState.connected) {
      void handleConnect();
    }
    const onDown = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await midiManager.connect();
    } finally {
      setConnecting(false);
    }
  };

  const hasDevice = midiState.devices.length > 0;

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Settings · MIDI Keyboard"
        className={`relative p-1.5 rounded-lg border cursor-pointer transition-colors ${
          open
            ? 'bg-zinc-800 border-zinc-700 text-white'
            : 'bg-zinc-950/90 border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-700'
        }`}
      >
        <Settings className="w-3.5 h-3.5" />
        {hasDevice && (
          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-zinc-900" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 z-50 rounded-2xl bg-zinc-900/95 backdrop-blur-md border border-zinc-800 shadow-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Piano className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-xs font-semibold text-zinc-100">
                MIDI Keyboard
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={connecting}
                title="Scan for MIDI devices"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${connecting ? 'animate-spin' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {/* Connection Status */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Status</span>
              {midiState.error ? (
                <span className="text-rose-400 font-medium">Unavailable</span>
              ) : hasDevice ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {midiState.devices.length}{' '}
                  {midiState.devices.length === 1 ? 'device' : 'devices'}
                </span>
              ) : (
                <span className="text-zinc-500">No keyboard detected</span>
              )}
            </div>

            {midiState.error && (
              <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
                {midiState.error}
              </div>
            )}

            {/* Device Picker */}
            <div className="space-y-1.5">
              <div className="text-[11px] text-zinc-400">Input Device</div>
              {hasDevice ? (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => midiManager.setSelectedInputId('all')}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer transition-colors ${
                      midiState.selectedInputId === 'all'
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <span>All MIDI Keyboards</span>
                    {midiState.selectedInputId === 'all' && (
                      <Check className="w-3.5 h-3.5 text-sky-400" />
                    )}
                  </button>

                  {midiState.devices.map((dev) => {
                    const active = midiState.selectedInputId === dev.id;
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        onClick={() => midiManager.setSelectedInputId(dev.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer transition-colors ${
                          active
                            ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div className="min-w-0 text-left">
                          <div className="truncate font-medium">{dev.name}</div>
                          {dev.manufacturer && (
                            <div className="text-[10px] text-zinc-500 truncate">
                              {dev.manufacturer}
                            </div>
                          )}
                        </div>
                        {active && (
                          <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnect()}
                  className="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 cursor-pointer transition-colors"
                >
                  {connecting ? 'Scanning...' : 'Connect MIDI Keyboard'}
                </button>
              )}
            </div>

            {/* Live MIDI Note & Pressure Activity Monitor */}
            {hasDevice && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Last Note</span>
                  <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-[11px] text-sky-300">
                    {midiState.lastNote
                      ? `${midiToName(midiState.lastNote.midi)} · vel ${midiState.lastNote.velocity}`
                      : '—'}
                  </span>
                </div>
                {midiState.lastPressure && (
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400">Key Pressure</span>
                    <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 font-mono text-[11px] text-indigo-300">
                      {midiState.lastPressure.midi !== null
                        ? `${midiToName(midiState.lastPressure.midi)} · `
                        : ''}
                      {Math.round((midiState.lastPressure.value / 127) * 100)}%
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
