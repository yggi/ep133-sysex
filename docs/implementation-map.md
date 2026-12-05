---
title: Implementation map
summary: Which source file implements which part of the protocol, and which test asserts it.
tags: [meta, reference]
updated: 2026-12-05
---

# Implementation map

The library is layered so each documentation page has one obvious home in the
source. Everything below `session` is byte-in, byte-out and needs no host.

| Page | Module | Tests |
|---|---|---|
| [Framing and request ids](protocol/framing.md) | `src/frame.ts` | `src/__tests__/frame.test.ts` |
| [Payload encoding](protocol/payload-encoding.md) — packed7 | `src/packing.ts` | `src/__tests__/packing.test.ts` |
| [Payload encoding](protocol/payload-encoding.md) — paging | `src/frame.ts`, `src/paging.ts` | `src/__tests__/enumerate.test.ts` |
| [Commands](protocol/commands.md) — request builders | `src/commands.ts` | `src/__tests__/frame.test.ts` |
| [Commands](protocol/commands.md) — response parsers, status | `src/decode.ts` | `src/__tests__/decode.test.ts` |
| [Address space](protocol/address-space.md) — ids and formulas | `src/ids.ts` | `src/__tests__/sparse.test.ts` |
| [Address space](protocol/address-space.md) — node flags | `src/decode.ts` | `src/__tests__/decode.test.ts` |
| [Address space](protocol/address-space.md) — sparse enumeration | `src/paging.ts` | `src/__tests__/sparse.test.ts` |
| [Metadata schemas](protocol/metadata-schemas.md) | `src/metadata.ts` | `src/__tests__/metadata.test.ts` |
| [Metadata schemas](protocol/metadata-schemas.md) — domain objects | `src/model.ts` | `src/__tests__/library.test.ts` |
| [Audio format](protocol/audio-format.md) | `src/paging.ts` | `src/__tests__/enumerate.test.ts` |
| [Audio format](protocol/audio-format.md) — download | `src/download.ts` | `src/__tests__/download.test.ts`, `src/__tests__/device.test.ts` |
| [Audio format](protocol/audio-format.md) — WAV and peaks | `src/wav.ts` | `src/__tests__/wav.test.ts`, `src/__tests__/device.test.ts` |
| [Metadata schemas](protocol/metadata-schemas.md) — device state | `src/state.ts` | `src/__tests__/state.test.ts`, `src/__tests__/device.test.ts` |
| [Read path audit](firmware/read-path-audit.md) — audition | `src/audition.ts` | `src/__tests__/audition.test.ts`, `src/__tests__/device.test.ts` |
| [Transport and host layer](protocol/transport.md) | — | consumer's concern; the library takes a `Transport` |
| Request/response correlation | `src/session.ts` | `src/__tests__/frame.test.ts` |

Test doubles ship with the package under `@yggi/ep133-sysex/testing`:
`src/testing/fixtures.ts`, `src/testing/fake-device.ts` and `src/testing/pcm-device.ts`.

## Provenance chain

```
traces/*.trace.json          first-party hardware capture
  └─ scripts/trace-to-fixtures.mjs
       └─ src/testing/fixtures.ts     @source tag names the trace
            └─ src/__tests__/*.ts     asserts the meaning, not the bytes
```

Every **[verified]** protocol claim in these pages is asserted against a fixture
transcribed from a capture listed in the [trace manifest](../traces/MANIFEST.md). Two fixtures are worth
reading before adding more: `GREET_RESPONSE`, whose length proves the packing
stride, and `LIST_PAGE_16_SPARSE`, a real final page proving slot ids are
sparse.

## Portability gate

`npm run typecheck` compiles with `lib: ["ES2022"]` and `types: []` — no DOM, no
node. Every host global the library uses is declared in `src/host.d.ts`; there
are four. A stray `navigator` or `fetch` fails the build. CI runs it alongside
the tests on every push and pull request.
