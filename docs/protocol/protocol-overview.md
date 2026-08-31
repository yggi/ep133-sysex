---
title: Protocol overview
summary: What the EP-133 SysEx protocol is, where this description comes from, and the five corrections it makes to the published record.
tags: [protocol]
firmware: ["2.5.1"]
updated: 2026-08-31
---

# Protocol overview

The EP-133 K.O. II speaks a MIDI System Exclusive protocol over its USB-C port.
It is a request/response protocol with correlated ids, a 7-bit payload codec, a
paged response model, and a filesystem address space covering samples, projects
and pads.

This is the reference the library implements. Everything here is what
`@yggi/ep133-sysex` assumes; when the device disagrees, this is what needs
revising.

## Capture provenance

| | |
|---|---|
| Device | EP-133 K.O. II, `sku:TE032AS001` |
| Firmware | OS 2.5.1, bootloader 1000.0.10 |
| Host | Pixel, Android, Chrome 151 |
| Transport | USB-C, Web MIDI with SysEx permission |
| Contents | 340 samples (40.12 MB), 9 projects |
| Date | 2026-08-30 |

Published community reverse engineering stops at **OS 2.0.5**. Where 2.5.1
differs, the pages say so; [[version-matrix]] collects every known difference in one
table.

Confidence markers and the trace-to-test provenance chain are described in
[[conventions]].

## Corrections to the published record

Five things in the published description of this protocol are wrong or missing.
Each is load-bearing — a client that believes the published version is slow,
silently incomplete, or both.

| Published | Actually | Consequence |
|---|---|---|
| Byte 6 is an opcode (`0x61` = INIT, `0x77` = INFO, …) | Bytes 6–7 are a **12-bit request id** | Real request/response correlation replaces blind 20–100 ms sleeps — see [[framing]] |
| The 7-bit packing stride is 9 | The stride is **8** | A 162-byte GREET response cannot close at stride 9 — see [[payload-encoding]] |
| — | Responses carry an **unpacked status byte** | Decoding without it yields convincing garbage — see [[payload-encoding]] |
| — | Responses are **paged**: 2-byte header, at most 320 data bytes | A naive listing reports 21 of 340 samples — see [[payload-encoding]] |
| The LIST "constant zeros" are constant | They are a **page index** | Same failure, same cause — see [[commands]] |
| — | Slot ids are **sparse and banked** | 340 samples spread over ids up to 724 — see [[address-space]] |

The arithmetic behind each is on the page it links to.

## Layer map

| Layer | Page | Depends on a host? |
|---|---|---|
| Web MIDI, origins, latency | [[transport]] | Yes |
| SysEx frame, request ids | [[framing]] | No |
| 7-bit codec, status byte, paging | [[payload-encoding]] | No |
| Commands and status codes | [[commands]] | No |
| Slots, nodes, pads | [[address-space]] | No |
| Metadata schemas | [[metadata-schemas]] | No |
| Sample format | [[audio-format]] | No |

Everything below the transport layer is byte-in, byte-out. The library reflects
that split: only `session` and above touch a `Transport`.

## Scope

Only the **safe tier** is implemented — `GREET`, `FILE_INIT`, `LIST`, `STAT`,
`METADATA GET`, plus the read-only `GET` and `PLAYBACK` probes. Write,
destructive and forbidden tiers are documented where they are known and absent
from the code by choice. See the [safety policy](../../SAFETY.md) and
[[bricking-and-guardrails]].

Unresolved items are collected in [[open-questions]]. Where this document disagrees
with earlier published work it says so and shows its working; corrections are
welcome in both directions. Prior work is credited in
[Acknowledgments](../../ACKNOWLEDGMENTS.md).
