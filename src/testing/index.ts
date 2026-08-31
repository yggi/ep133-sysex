/**
 * Test doubles, shipped with the library on purpose.
 *
 * Anything built on this protocol needs to be testable without a sampler on
 * the desk. FakeDevice replays real captured responses and models the two
 * behaviours that break naive clients — page indexing and the 320-byte page
 * cap — so consumers can exercise their own code against them. PcmDevice
 * serves a whole file over GET, with the fault modes a transfer has to survive:
 * an early EOF, a page-echo desync, a silent page, and a resume that returns
 * the wrong bytes.
 */

export * from './fixtures.js';
export * from './fake-device.js';
export * from './pcm-device.js';
