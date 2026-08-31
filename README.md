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
arithmetic shown in [docs/PROTOCOL.md](docs/PROTOCOL.md):

- **Byte 6 is a 12-bit request id, not an opcode.** Published tables list
  `0x61 = INIT`, `0x77 = INFO` and so on; those are request ids that recurred
  in one capture. Modelling it correctly turns blind 20–100 ms sleeps into real
  request/response correlation.
- **The 7-bit packing stride is 8, not 9.** A 139-byte GREET response cannot
  close at stride 9.
- **Responses carry an unpacked status byte** that no published spec states.
- **Responses are paged**: a 2-byte page header plus at most 320 data bytes.
  Undocumented anywhere, and the reason a naive listing reports 21 of 340
  samples.
- **The LIST "constant zeros" are a page index.**
- **Slot ids are sparse and banked** — 340 samples spread over ids up to 724.

## What's in the box

| Module | |
|---|---|
| `packing` | the 7-bit codec |
| `frame` | SysEx framing, request ids, reassembly |
| `ids` | branded slot/node/pad ids, node formulas |
| `commands` | request builders, each tagged with a safety tier |
| `decode` | response parsers |
| `session` | request/response correlation over a `Transport` |
| `paging` | directory enumeration across the page cap |
| `metadata` | paged JSON assembly, OS 2.0.5 and 2.5.1 field baselines |
| `model` | samples and pads as domain objects |

Everything below `session` is byte-in, byte-out and needs no host at all.

## Testing without hardware

The package ships its test doubles:

```ts
import { FakeDevice, GREET_RESPONSE } from '@yggi/ep133-sysex/testing';

const session = new Session(new FakeDevice());
```

`FakeDevice` replays real captured responses and models the two behaviours that
break naive clients — page indexing and the 320-byte cap. `FakeDevice({
ignoreOffset: true })` models the pessimistic device where paging does nothing,
so you can check your code degrades honestly.

The fixtures are transcribed from captures of real hardware, and every
[verified] claim in the protocol document is asserted against them.

## Safety

Only the **safe tier** is implemented: `GREET`, `FILE_INIT`, `LIST`, `STAT`,
`METADATA GET`. Write, destructive and forbidden tiers are absent by choice —
absence is a stronger guarantee than a disabled flag. Read
[SAFETY.md](SAFETY.md) before adding any of them.

`DFU` is documented and deliberately unimplemented. The downside is a brick and
the upside is nothing.

## Scripts

```
npm test         55 tests, no hardware needed
npm run build    tsc -> dist, with .d.ts
npm run typecheck
```

`npm run typecheck` compiles with `lib: ["ES2022"]` and `types: []` — no DOM,
no node. Every host global the library uses is declared in `src/host.d.ts`;
there are four. If a `navigator` or a `fetch` creeps in, the build fails.

## Firmware

Developed against **OS 2.5.1**. All prior published work stops at 2.0.5; where
2.5.1 differs, the protocol document says so.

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
