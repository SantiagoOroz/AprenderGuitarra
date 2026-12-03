// Typings for the signalsmith-stretch package (JS/WASM, ships without .d.ts).
// Derived from node_modules/signalsmith-stretch/README.md and SignalsmithStretch.mjs.

declare module 'signalsmith-stretch' {
  /** Options for a scheduled change. Times are seconds; `output` is AudioContext time. */
  export interface StretchScheduleOptions {
    /** AudioContext time (s) at which the change applies. Defaults to "now". */
    output?: number;
    /** Processing on/off. Omit to keep the previous state. */
    active?: boolean;
    /**
     * Position in the input buffer (s). If omitted, the node continues from its previous
     * segment (position is preserved when only rate/semitones/active change).
     */
    input?: number;
    rate?: number;
    semitones?: number;
    tonalityHz?: number;
    formantSemitones?: number;
    formantCompensation?: boolean;
    formantBaseHz?: number;
    /** Loop section in input seconds. Disabled when loopStart === loopEnd (e.g. both 0). */
    loopStart?: number;
    loopEnd?: number;
  }

  export interface StretchNode extends AudioWorkletNode {
    /** Current position in the input buffer (s); updated via setUpdateInterval messages. */
    inputTime: number;
    schedule(options: StretchScheduleOptions): Promise<void>;
    start(when?: number, offset?: number, duration?: number, rate?: number, semitones?: number): Promise<void>;
    stop(when?: number): Promise<void>;
    /** Appends channel buffers (one Float32Array per channel). Resolves to the new end time (s). */
    addBuffers(buffers: Float32Array[]): Promise<number>;
    /** Drops all buffers, or only those before `toSeconds`. */
    dropBuffers(toSeconds?: number): Promise<{ start: number; end: number }>;
    latency(): Promise<number>;
    configure(options: {
      blockMs?: number | null;
      intervalMs?: number;
      splitComputation?: boolean;
      preset?: string;
    }): Promise<void>;
    /** Calls `callback` with inputTime about every `seconds`. */
    setUpdateInterval(seconds: number, callback?: (inputTime: number) => void): Promise<void>;
  }

  /** Creates a Stretch node on the given context. Resolves once the WASM worklet is ready. */
  export default function SignalsmithStretch(
    context: BaseAudioContext,
    channelOptions?: { numberOfInputs?: number; numberOfOutputs?: number; outputChannelCount?: number[] },
  ): Promise<StretchNode>;
}
