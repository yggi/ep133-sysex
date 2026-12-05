/**
 * @yggi/ep133-sysex — the Teenage Engineering EP-133 K.O. II SysEx protocol.
 *
 * Pure TypeScript. No DOM, no dependencies, no I/O of its own. Give it a
 * Transport (two methods: send bytes, receive bytes) and it speaks the
 * protocol; the transport can be Web MIDI, node-midi, a socket or a fake.
 *
 * Layered so you can take only what you need:
 *
 *   packing   7-bit codec
 *   frame     SysEx framing, the 12-bit request id, sysex reassembly
 *   ids       branded slot/node/pad ids and the node formulas
 *   commands  request builders, each tagged with a safety tier
 *   decode    response parsers
 *   session   request/response correlation over a Transport
 *   paging    directory enumeration across the 320-byte page cap
 *   metadata  paged JSON assembly, plus the OS 2.0.5 / 2.5.1 field baselines
 *   model     samples and pads as domain objects
 *   download  a slot's audio pulled page by page, resumable by offset
 *   state     storage and the active project, from two directory documents
 *   audition  PLAYBACK of a region on the device's own speaker
 *   wav       the device's PCM as a .wav, and its peaks
 *
 * Everything below `session` is byte-in, byte-out and needs no host at all.
 *
 * See docs/README.md for the reference index, and SAFETY.md before you
 * implement anything in the write or destructive tiers.
 */

export * from './packing.js';
export * from './frame.js';
export * from './ids.js';
export * from './commands.js';
export * from './decode.js';
export * from './session.js';
export * from './paging.js';
export * from './metadata.js';
export * from './model.js';
export * from './download.js';
export * from './state.js';
export * from './audition.js';
export * from './wav.js';
