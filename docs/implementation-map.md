---
title: Implementation map
summary: Which source file implements which part of the protocol, and which test asserts it.
tags: [meta, reference]
updated: 2026-08-31
---

# Implementation map

The library is layered so each documentation page has one obvious home in the
source. Everything below `session` is byte-in, byte-out and needs no host.

| Page | Module | Tests |
|---|---|---|
| [[framing]] | `src/frame.ts` | `src/__tests__/frame.test.ts` |
| [[payload-encoding]] — packed7 | `src/packing.ts` | `src/__tests__/packing.test.ts` |
| [[payload-encoding]] — paging | `src/frame.ts`, `src/paging.ts` | `src/__tests__/enumerate.test.ts` |
| [[commands]] — request builders | `src/commands.ts` | `src/__tests__/frame.test.ts` |
| [[commands]] — response parsers, status | `src/decode.ts` | `src/__tests__/decode.test.ts` |
| [[address-space]] — ids and formulas | `src/ids.ts` | `src/__tests__/sparse.test.ts` |
| [[address-space]] — node flags | `src/decode.ts` | `src/__tests__/decode.test.ts` |
| [[address-space]] — sparse enumeration | `src/paging.ts` | `src/__tests__/sparse.test.ts` |
| [[metadata-schemas]] | `src/metadata.ts` | `src/__tests__/metadata.test.ts` |
| [[metadata-schemas]] — domain objects | `src/model.ts` | `src/__tests__/library.test.ts` |
| [[audio-format]] | `src/paging.ts` | `src/__tests__/enumerate.test.ts` |
| [[transport]] | — | consumer's concern; the library takes a `Transport` |
| Request/response correlation | `src/session.ts` | `src/__tests__/frame.test.ts` |

Test doubles ship with the package under `@yggi/ep133-sysex/testing`:
`src/testing/fixtures.ts` and `src/testing/fake-device.ts`.

## Provenance chain

```
traces/*.trace.json          first-party hardware capture
  └─ scripts/trace-to-fixtures.mjs
       └─ src/testing/fixtures.ts     @source tag names the trace
            └─ src/__tests__/*.ts     asserts the meaning, not the bytes
```

Every **[verified]** protocol claim in these pages is asserted against a fixture
transcribed from a capture listed in the [trace
manifest](../traces/MANIFEST.md). Two fixtures are worth reading before adding
more: `GREET_RESPONSE`, whose length proves the packing stride, and
`LIST_PAGE_16_SPARSE`, a real final page proving slot ids are sparse.

## Portability gate

`npm run typecheck` compiles with `lib: ["ES2022"]` and `types: []` — no DOM, no
node. Every host global the library uses is declared in `src/host.d.ts`; there
are four. A stray `navigator` or `fetch` fails the build. CI runs it alongside
the tests on every push and pull request.
