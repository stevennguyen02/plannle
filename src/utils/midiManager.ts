export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: string;
}

export interface MidiStateSnapshot {
  supported: boolean;
  connected: boolean;
  error: string | null;
  devices: MidiDeviceInfo[];
  selectedInputId: string; // 'all' or specific MIDIInput.id
  lastNote: { midi: number; velocity: number; at: number } | null;
  lastPressure: { midi: number | null; value: number; at: number } | null;
}

type NoteListener = (midi: number, velocity: number, isNoteOn: boolean) => void;
/** Polyphonic key pressure passes specific midi note; channel pressure passes midi = null */
type PressureListener = (midi: number | null, pressure: number) => void;
/** Fired when a MIDI controller sends an octave/coarse-tuning shift (delta in octaves) */
type OctaveListener = (deltaOctaves: number) => void;
type StateListener = (state: MidiStateSnapshot) => void;

class MidiManager {
  private access: MIDIAccess | null = null;
  private noteListeners = new Set<NoteListener>();
  private pressureListeners = new Set<PressureListener>();
  private octaveListeners = new Set<OctaveListener>();
  private stateListeners = new Set<StateListener>();
  private selectedInputId = 'all';
  private error: string | null = null;
  private lastNote: { midi: number; velocity: number; at: number } | null = null;
  private lastPressure: {
    midi: number | null;
    value: number;
    at: number;
  } | null = null;
  private rpnMsb = 127;
  private rpnLsb = 127;
  private lastCoarseOctave = 0;

  getSnapshot(): MidiStateSnapshot {
    const supported =
      typeof navigator !== 'undefined' &&
      typeof navigator.requestMIDIAccess === 'function';
    const devices: MidiDeviceInfo[] = [];
    if (this.access) {
      this.access.inputs.forEach((input) => {
        devices.push({
          id: input.id,
          name: input.name || 'MIDI Keyboard',
          manufacturer: input.manufacturer || '',
          state: input.state,
        });
      });
    }
    return {
      supported,
      connected: this.access !== null,
      error: this.error,
      devices,
      selectedInputId: this.selectedInputId,
      lastNote: this.lastNote,
      lastPressure: this.lastPressure,
    };
  }

  private emitState() {
    const snap = this.getSnapshot();
    this.stateListeners.forEach((fn) => fn(snap));
  }

  private bindInputs() {
    if (!this.access) return;
    this.access.inputs.forEach((input) => {
      const shouldListen =
        this.selectedInputId === 'all' || this.selectedInputId === input.id;
      input.onmidimessage = shouldListen
        ? (ev: MIDIMessageEvent) => {
            if (!ev.data || ev.data.length < 2) return;
            const status = ev.data[0];
            const data1 = ev.data[1];
            const data2 = ev.data.length > 2 ? ev.data[2] : 0;
            const cmd = status & 0xf0;
            if (cmd === 0x90 && data2 > 0) {
              const normVel = data2 / 127;
              this.lastNote = { midi: data1, velocity: data2, at: Date.now() };
              this.emitState();
              this.noteListeners.forEach((fn) => fn(data1, normVel, true));
            } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
              this.noteListeners.forEach((fn) => fn(data1, 0, false));
            } else if (cmd === 0xa0) {
              // Polyphonic Key Pressure (per-key aftertouch)
              const normPressure = data2 / 127;
              this.lastPressure = {
                midi: data1,
                value: data2,
                at: Date.now(),
              };
              this.emitState();
              this.pressureListeners.forEach((fn) => fn(data1, normPressure));
            } else if (cmd === 0xd0) {
              // Channel Pressure (mono aftertouch)
              const normPressure = data1 / 127;
              this.lastPressure = {
                midi: null,
                value: data1,
                at: Date.now(),
              };
              this.emitState();
              this.pressureListeners.forEach((fn) => fn(null, normPressure));
            } else if (cmd === 0xb0) {
              // Control Change: track MIDI RPN Coarse Tuning (0x00 / 0x02) for octave shifts
              if (data1 === 101) {
                this.rpnMsb = data2;
              } else if (data1 === 100) {
                this.rpnLsb = data2;
              } else if (
                data1 === 6 &&
                this.rpnMsb === 0 &&
                this.rpnLsb === 2
              ) {
                const semitoneShift = data2 - 64;
                const nextOctave = Math.trunc(semitoneShift / 12);
                const delta = nextOctave - this.lastCoarseOctave;
                if (delta !== 0) {
                  this.lastCoarseOctave = nextOctave;
                  this.octaveListeners.forEach((fn) => fn(delta));
                }
              } else if (data1 === 96 && this.rpnMsb === 0 && this.rpnLsb === 2) {
                // RPN Data Increment
                this.octaveListeners.forEach((fn) => fn(1));
              } else if (data1 === 97 && this.rpnMsb === 0 && this.rpnLsb === 2) {
                // RPN Data Decrement
                this.octaveListeners.forEach((fn) => fn(-1));
              }
            }
          }
        : null;
    });
  }

  async connect(): Promise<MidiStateSnapshot> {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.requestMIDIAccess !== 'function'
    ) {
      this.error = 'Web MIDI is not supported in this environment.';
      this.emitState();
      return this.getSnapshot();
    }

    try {
      this.error = null;
      if (!this.access) {
        this.access = await navigator.requestMIDIAccess({ sysex: false });
        this.access.onstatechange = () => {
          this.bindInputs();
          this.emitState();
        };
      }
      this.bindInputs();
      this.emitState();
    } catch (err) {
      this.error =
        err instanceof Error ? err.message : 'Failed to access MIDI devices.';
      this.emitState();
    }
    return this.getSnapshot();
  }

  setSelectedInputId(id: string) {
    this.selectedInputId = id;
    this.bindInputs();
    this.emitState();
  }

  subscribeState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  subscribeNotes(listener: NoteListener): () => void {
    this.noteListeners.add(listener);
    if (!this.access) {
      void this.connect();
    }
    return () => {
      this.noteListeners.delete(listener);
    };
  }

  subscribePressure(listener: PressureListener): () => void {
    this.pressureListeners.add(listener);
    if (!this.access) {
      void this.connect();
    }
    return () => {
      this.pressureListeners.delete(listener);
    };
  }

  subscribeOctave(listener: OctaveListener): () => void {
    this.octaveListeners.add(listener);
    if (!this.access) {
      void this.connect();
    }
    return () => {
      this.octaveListeners.delete(listener);
    };
  }
}

export const midiManager = new MidiManager();
