# @yggi/ep133-sysex

The Teenage Engineering **EP-133 K.O. II** SysEx protocol, as a library.

Pure TypeScript. No dependencies, no DOM, no I/O of its own. Give it a
transport — two methods — and it speaks the protocol.

```ts
import { Session, greet, parseDeviceInfo, enumerate, NODE } from '@yggi/ep133-sysex';

const session = new Session(myTransport);

const hello = await session.request(greet);
console.log(parseDeviceInfo(hello.parsed!.payload).osVersion);   // "2.5.1"

const sounds = await enumerate(session, NODE.SOUNDS);
console.log(sounds.entries.length);                              // 340
```

A transport is anything that can put bytes on the wire and hear them come back:

```ts
interface Transport {
  send(bytes: Uint8Array): void;
  onMessage(cb: (bytes: Uint8Array) => void): () => void;   // returns unsubscribe
}
```

Web MIDI, node-midi, a socket, a fake. The protocol does not care.

## Why this exists

Three community efforts have reverse-engineered parts of this protocol, all in
Python, and Teenage Engineering's own tool is desktop Chrome only. There was no
JavaScript implementation, so anything running on a phone had to start from
raw bytes.

It also corrects several things in the published record, each with the
arithmetic shown in the [protocol reference](docs/protocol/protocol-overview.md):

- **Byte 6 is a 12-bit request id, not an opcode.** Published tables list
  `0x61 = INIT`, `0x77 = INFO` and so on; those are request ids that recurred
  in one capture. Modelling it correctly turns blind 20–100 ms sleeps into real
  request/response correlation.
  → [Framing and request ids](docs/protocol/framing.md)
- **The 7-bit packing stride is 8, not 9.** A 162-byte GREET response cannot
  close at stride 9.
  → [Payload encoding](docs/protocol/payload-encoding.md)
- **Responses carry an unpacked status byte** that no published spec states.
- **Responses are paged**: a 2-byte page header plus at most 320 data bytes.
  Undocumented anywhere, and the reason a naive listing reports 21 of 340
  samples.
- **The LIST "constant zeros" are a page index.**
  → [Commands](docs/protocol/commands.md)
- **Slot ids are sparse and banked** — 340 samples spread over ids up to 724.
  → [Address space](docs/protocol/address-space.md)

## What's in the box

| Module | | Reference |
|---|---|---|
| `packing` | the 7-bit codec | [payload encoding](docs/protocol/payload-encoding.md) |
| `frame` | SysEx framing, request ids, reassembly | [framing](docs/protocol/framing.md) |
| `ids` | branded slot/node/pad ids, node formulas | [address space](docs/protocol/address-space.md) |
| `commands` | request builders, each tagged with a safety tier | [commands](docs/protocol/commands.md) |
| `decode` | response parsers | [commands](docs/protocol/commands.md) |
| `session` | request/response correlation over a `Transport` | [framing](docs/protocol/framing.md) |
| `paging` | directory enumeration across the page cap | [payload encoding](docs/protocol/payload-encoding.md) |
| `metadata` | paged JSON assembly, OS 2.0.5 and 2.5.1 field baselines | [metadata schemas](docs/protocol/metadata-schemas.md) |
| `model` | samples and pads as domain objects | [metadata schemas](docs/protocol/metadata-schemas.md) |
| `download` | `downloadSlot`: a slot's audio by `GET_INIT`/`GET_DATA`, resumable by offset, the page echo checked | [audio format](docs/protocol/audio-format.md) |
| `state` | `readDeviceState`: storage and the active project from the directory documents | [metadata schemas](docs/protocol/metadata-schemas.md) |
| `audition` | `audition`, `stopAudition`, `regionFor`: `PLAYBACK` of a region clamped inside the file | [read path audit](docs/firmware/read-path-audit.md) |
| `wav` | `toWav` (46,875 Hz mono s16 under a 44-byte header) and `peaks` | [audio format](docs/protocol/audio-format.md) |

Everything below `session` is byte-in, byte-out and needs no host at all.

`download`, `state`, `audition` and `wav` moved here from KO-Multitool (@ 8b4b49e), each file naming where from; it pins a tag and drops its copies.

## Documentation

Start at the [documentation map](docs/README.md). It indexes both bodies of
work and suggests reading paths.

**Protocol reference** — [overview and corrections](docs/protocol/protocol-overview.md)
· [transport](docs/protocol/transport.md)
· [framing](docs/protocol/framing.md)
· [payload encoding](docs/protocol/payload-encoding.md)
· [commands](docs/protocol/commands.md)
· [address space](docs/protocol/address-space.md)
· [metadata schemas](docs/protocol/metadata-schemas.md)
· [audio format](docs/protocol/audio-format.md)

**Firmware and hardware** — [overview](docs/firmware/firmware-overview.md)
· [hardware](docs/firmware/hardware.md)
· [the `.tfw` container](docs/firmware/tfw-container.md)
· [signing and encryption](docs/firmware/cryptography.md)
· [the unencrypted section](docs/firmware/unencrypted-section.md)
· [read path audit](docs/firmware/read-path-audit.md)
· [threat model](docs/firmware/threat-model.md)
· [failure modes and guardrails](docs/firmware/bricking-and-guardrails.md)
· [version matrix](docs/firmware/version-matrix.md)

**Project** — [safety policy](SAFETY.md)
· [implementation map](docs/implementation-map.md)
· [open questions](docs/open-questions.md)
· [conventions](docs/conventions.md)
· [handover](HANDOVER.md)
· [trace archive](traces/README.md)
· [acknowledgments](ACKNOWLEDGMENTS.md)

Every claim carries a confidence marker — captured on hardware, borrowed from
published work, inferred, disputed, or unknown. The
[conventions](docs/conventions.md) page defines them and the trace-to-test
provenance chain behind them.

## Testing without hardware

The package ships its test doubles:

```ts
import { FakeDevice, GREET_RESPONSE } from '@yggi/ep133-sysex/testing';

const session = new Session(new FakeDevice());
```

`FakeDevice` replays real captured responses and models the two behaviours that
break naive clients — page indexing and the 320-byte cap. `FakeDevice({
ignoreOffset: true })` models the pessimistic device where paging does nothing,
so you can check your code degrades honestly. `PcmDevice` holds one audio file
and serves it page by page, with faults to inject (an early EOF, a desynced
page echo, a silent page, a refused open), for testing a download.

The fixtures are transcribed from [captures of real hardware](traces/), and
every [verified] claim in the documentation is asserted against them.

## Safety

Only the **safe tier** is implemented: `GREET`, `FILE_INIT`, `LIST`, `STAT`,
`METADATA GET`, and the read-only `GET` and `PLAYBACK` builders, with
`downloadSlot`, `readDeviceState` and `audition` built on them. `audition` makes
the device play through its own speaker; `PLAYBACK` writes nothing but does not
bounds-check its offset, so every region goes through `regionFor`. `downloadSlot`
opens a file: `STAT` the node first (rule 2). Write,
destructive and forbidden tiers are absent by choice — absence is a stronger
guarantee than a disabled flag. Read [SAFETY.md](SAFETY.md) before adding any of
them, and [failure modes and
guardrails](docs/firmware/bricking-and-guardrails.md) before designing one.

`DFU` is documented and deliberately unimplemented. The downside is a brick and
the upside is nothing — [why, in
detail](docs/firmware/cryptography.md#why-dfu-is-closed).

## Scripts

```
npm test         102 tests, no hardware needed
npm run build    tsc -> dist, with .d.ts (KO-Multitool's CI builds it)
npm run types    tsc -> types/, the declarations a consumer typechecks against
npm run typecheck
npm run verify   tests, typecheck, build, and types/ fresh; run it before every push
```

A consumer depends on a tag, `github:yggi/ep133-sysex#vX.Y.Z`, as yggi/webmidi's do: its bundler compiles `src/`, and its typecheck reads `types/`, so its own stricter settings never reach this code.

`npm run typecheck` compiles with `lib: ["ES2022"]` and `types: []` — no DOM,
no node. Every host global the library uses is declared in `src/host.d.ts`;
there are four. If a `navigator` or a `fetch` creeps in, the build fails.

## Firmware

Developed against **OS 2.5.1**. All prior published work stops at 2.0.5; every
known difference between the two is in the [version
matrix](docs/firmware/version-matrix.md). No protocol-layer change is needed to
support either.

## License

MIT. See [ACKNOWLEDGMENTS.md](ACKNOWLEDGMENTS.md) — this stands on other
people's captures.

## Legal & trademarks

This is an independent, unofficial interoperability project. It is **not
affiliated with, endorsed by, sponsored by, or connected to Teenage Engineering**.

"Teenage Engineering", "EP-133", and "K.O. II" are trademarks of Teenage
Engineering AB, used here only nominatively — to identify the hardware this
library interoperates with. No endorsement is implied.

The protocol description is the result of independent analysis: observing the
device's own behaviour on the wire and studying the interoperability
requirements of talking to it. It contains no Teenage Engineering source code
or firmware. It ships no firmware image and circumvents no technical protection
measure — the device's signing and encryption are documented as intact and are
not defeated. Provided "as is", without warranty; see the MIT license. Talking
to hardware carries risk — read [SAFETY.md](SAFETY.md) first.
