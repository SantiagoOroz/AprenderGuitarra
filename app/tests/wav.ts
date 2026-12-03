import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface WavData {
  sampleRate: number;
  /** First channel, normalised to [-1, 1). */
  samples: Float32Array;
}

/** Reads a 16-bit PCM WAV file (any channel count; returns channel 0). */
export function readWav16(path: string): WavData {
  return parseWav16(readFileSync(path));
}

/** Path of a file in tests/fixtures, relative to this test folder. */
export function fixturePath(name: string): string {
  return fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
}

export function parseWav16(buf: Buffer): WavData {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('No es un archivo WAV RIFF');
  }
  let fmt: { channels: number; sampleRate: number; bits: number; format: number } | null = null;
  let dataOff = -1;
  let dataLen = 0;
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      dataOff = body;
      dataLen = Math.min(size, buf.length - body);
      break;
    }
    off = body + size + (size & 1);
  }
  if (!fmt || dataOff < 0) throw new Error('WAV sin cabeceras fmt/data');
  if (fmt.bits !== 16 || (fmt.format !== 1 && fmt.format !== 0xfffe)) {
    throw new Error(`Solo se admite PCM de 16 bits (bits=${fmt.bits}, format=${fmt.format})`);
  }
  const frameBytes = 2 * fmt.channels;
  const n = Math.floor(dataLen / frameBytes);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = buf.readInt16LE(dataOff + i * frameBytes) / 32768;
  return { sampleRate: fmt.sampleRate, samples };
}
