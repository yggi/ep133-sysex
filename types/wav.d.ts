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
export declare const NATIVE_RATE = 46875;
/**
 * Wrap raw s16 PCM in a canonical 44-byte RIFF header.
 *
 * An odd trailing byte cannot be half a frame, so it is dropped rather than
 * written into a header that would then disagree with the data chunk.
 */
export declare function toWav(pcm: Uint8Array, sampleRate?: number, channels?: number): Uint8Array<ArrayBuffer>;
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
export declare function peaks(pcm: Uint8Array, columns: number): Peaks;
