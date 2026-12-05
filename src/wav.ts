// Lifted from yggi/KO-Multitool src/lib/audio/wav.ts @ 8b4b49e
/**
 * Turning device PCM into something the rest of the world can open, and into
 * something that can be drawn.
 *
 * Slot files are raw little-endian s16 mono at 46875 Hz — no container at all.
 * A 44-byte canonical RIFF header is the whole difference between that and a
 * `.wav`, and the sample data is copied through unchanged: the export is the
 * device's bytes with a hat on, not a re-encode.
 *
 * The rate is unusual and deliberate. 46875 is what the device reports as its
 * native rate, and writing 44100 instead would make every export play slightly
 * flat. Nothing here resamples.
 */

/** The device's native rate, from `/sounds` metadata and every slot document. */
export const NATIVE_RATE = 46875;

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/**
 * Wrap raw s16 PCM in a canonical 44-byte RIFF header.
 *
 * An odd trailing byte cannot be half a frame, so it is dropped rather than
 * written into a header that would then disagree with the data chunk.
 */
// The `<ArrayBuffer>` is not decoration: a plain Uint8Array may be backed by a
// SharedArrayBuffer, which is not a BlobPart, so an un-narrowed return type
// cannot be handed to `new Blob([...])`.
export function toWav(
  pcm: Uint8Array,
  sampleRate = NATIVE_RATE,
  channels = 1,
): Uint8Array<ArrayBuffer> {
  const bytesPerFrame = 2 * channels;
  const dataLength = Math.floor(pcm.length / bytesPerFrame) * bytesPerFrame;
  const out = new Uint8Array(44 + dataLength);
  const view = new DataView(out.buffer);

  out.set(ascii('RIFF'), 0);
  view.setUint32(4, 36 + dataLength, true); // everything after this field
  out.set(ascii('WAVEfmt '), 8);
  view.setUint32(16, 16, true); // fmt chunk size, PCM
  view.setUint16(20, 1, true); // format: uncompressed PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerFrame, true); // byte rate
  view.setUint16(32, bytesPerFrame, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  out.set(ascii('data'), 36);
  view.setUint32(40, dataLength, true);
  out.set(pcm.subarray(0, dataLength), 44);

  return out;
}

export interface Peaks {
  /** Lowest sample in each column, -1..1. */
  min: Float32Array;
  /** Highest sample in each column, -1..1. */
  max: Float32Array;
  /** Frames the peaks were computed from. */
  frames: number;
}

/**
 * Min/max envelope, one pair per pixel column.
 *
 * Computed once at download and kept with the sample: a few hundred bytes
 * instead of the megabytes it summarises, so a list can show sparklines without
 * holding the audio in memory. Peaks, not averages — an average envelope makes
 * a transient look like a swell.
 */
export function peaks(pcm: Uint8Array, columns: number): Peaks {
  const frames = Math.floor(pcm.length / 2);
  const width = Math.max(1, Math.floor(columns));
  const min = new Float32Array(width);
  const max = new Float32Array(width);
  if (!frames) return { min, max, frames: 0 };

  const view = new DataView(pcm.buffer, pcm.byteOffset, frames * 2);
  const perColumn = frames / width;

  for (let c = 0; c < width; c++) {
    const start = Math.floor(c * perColumn);
    // Every column covers at least one frame, even when there are fewer frames
    // than columns — otherwise a short sample draws as a gap.
    const end = Math.max(start + 1, Math.min(frames, Math.floor((c + 1) * perColumn)));
    let lo = 1;
    let hi = -1;
    for (let f = start; f < end; f++) {
      const v = view.getInt16(f * 2, true) / 32768;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[c] = lo;
    max[c] = hi;
  }

  return { min, max, frames };
}
