// AudioWorklet processor: copies mono input (channel 0) into 1024-sample chunks and posts
// them with the AudioContext time of the first sample. Runs on the audio rendering thread.
// Must stay self-contained (no imports) so it can be loaded as a standalone module.

export const WORKLET_CHUNK_SIZE = 1024;

class CaptureProcessor extends AudioWorkletProcessor {
  private readonly buffer = new Float32Array(WORKLET_CHUNK_SIZE);
  private filled = 0;
  private chunkStart = 0;

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      if (this.filled === 0) this.chunkStart = currentTime + i / sampleRate;
      this.buffer[this.filled++] = input[i];
      if (this.filled === WORKLET_CHUNK_SIZE) {
        const samples = this.buffer.slice();
        this.port.postMessage({ samples, time: this.chunkStart }, [samples.buffer]);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture-processor', CaptureProcessor);
