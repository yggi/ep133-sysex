/**
 * The complete set of host globals this library uses.
 *
 * The library compiles with `lib: ["ES2022"]` and `types: []` — no DOM, no
 * node types — so that a stray `navigator` or `fetch` is a compile error
 * rather than a portability surprise. These two declarations are the entire
 * host surface: a timer and a monotonic clock, both present in browsers,
 * Node, Deno and Bun.
 *
 * If this file grows, something has leaked in that does not belong.
 */

declare function setTimeout(handler: () => void, timeout?: number): number;
declare function clearTimeout(id: number): void;
declare const performance: { now(): number };

/** Used only by the test doubles under src/testing. */
declare function queueMicrotask(callback: () => void): void;
