---
title: Commands
summary: The complete command surface — top-level commands, FILE sub-operations, wire formats and status codes.
tags: [protocol, wire-format]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Commands

Byte 8 of the frame selects a top-level command. For `FILE`, the first raw
payload byte selects a sub-operation, and some sub-operations take a further
sub-op byte.

Tiers are defined in the [safety policy](../../SAFETY.md). Only safe-tier commands exist in this
library's code.

## Top-level commands

Byte 8 of the frame. **[verified]**

| Value | Name | Tier | Status |
|---|---|---|---|
| `0x01` | `GREET` | safe | implemented |
| `0x02` | `ECHO` | — | **[unknown]** — named in TE's JS constants, never called by any observed tooling |
| `0x03` | `DFU` | forbidden | `DFU_ENTER`, `DFU_ENTER_MIDI`, `DFU_EXIT`. Sends the device to the bootloader; firmware then arrives over MIDI SysEx, not USB mass storage. **Deliberately unexplored** — [why DFU is closed](../firmware/cryptography.md#why-dfu-is-closed) |
| `0x05` | `FILE` | mixed | everything below |
| `0x7F` | `PRODUCT_SPECIFIC` | — | **[unknown]** — constant defined in TE's tooling, zero observed implementation |

## FILE sub-operations

`cmd = 0x05`. The first raw payload byte selects the sub-operation.
**[verified]**

| Op | Name | Sub-ops | Tier | Status |
|---|---|---|---|---|
| `0x01` | `INIT` | — | safe | implemented |
| `0x02` | `PUT` | 0=INIT, 1=DATA | write | out of scope |
| `0x03` | `GET` | 0=INIT, 1=DATA | safe | implemented |
| `0x04` | `LIST` | — | safe | implemented |
| `0x05` | `PLAYBACK` | 1=START, 2=STOP | safe | implemented |
| `0x06` | `DELETE` | — | destructive | out of scope |
| `0x07` | `METADATA` | 1=SET, 2=GET, 4=SET_PAGED | safe (GET) / write (SET) | GET implemented |
| `0x0B` | `STAT` | — | safe | implemented |
| `0x0C` | `MOVED` | — | — | unsolicited event, device → host only |

## GREET

`cmd = 0x01` **[verified]**

No payload. The response carries the device info string as bare ASCII.

```
TX  F0 00 20 76 33 40 60 01 01 F7
RX  F0 00 20 76 33 40 20 01 01 00 00 70 72 6F 64 75 63 74 00 3A 45 50 …  F7
```

which decodes to `key:value` pairs separated by `;`:

```
product:EP-133;mode:normal;base_sku:TE032AS001;sku:TE032AS001;
os_version:2.5.1;sw_version:2.5.1;bl_version:1000.0.10;serial:XXXXXXXX
```

The "null every 8th character" that puzzled early reverse engineering is the
packed7 flag byte — always zero here, because ASCII is 7-bit ([packed7](payload-encoding.md#packed7)).

**Version difference [verified]:**

```
1.1.2  product;mode;sku;os_version;sw_version;bl_version;serial
2.5.1  product;mode;base_sku;sku;os_version;sw_version;bl_version;serial
```

`base_sku` is new. On the reference unit both SKU fields read `TE032AS001`, so
what distinguishes them is not visible from one device.

The serial number is personally identifying — redact it before sharing captures.

## FILE_INIT

`01 <flags> <maxResponseLen u32 BE>` **[verified]**

Sent once at session start.

```
TX  F0 00 20 76 33 40 60 02 05 00 01 01 00 40 00 00 F7
RX  F0 00 20 76 33 40 20 02 05 00 00 0C 00 00 02 00 F7
```

Raw request payload `01 01 00 40 00 00`; raw response `0C 00 00 02 00`.

**The flags byte is not a mode selector [disputed].** One published spec reads
it as read/write flags (0 = read, 1 = write). On both OS 2.0.5 and OS 2.5.1,
`flags=0x00` and `flags=0x01` return byte-identical responses. Either it is
ignored, or it selects something not yet identified.

The `0x00400000` word is presumably a maximum response length, and has no
observable effect: the device caps responses at 322 raw bytes regardless
([paging](payload-encoding.md#paging)).

The response payload `0C 00 00 02 00` is **[unknown]** and identical across both
firmware versions. `0x0200` = 512 is suggestive — it matches the session chunk
size — but not any observed response limit.

## LIST

`04 <page u16 BE> <node u16 BE>` **[verified]**

Response: a 2-byte page header, then repeating entries:

```
[node u16 BE][flags u8][size u32 BE][name … NUL]
```

```
TX  F0 00 20 76 33 40 60 04 05 10 04 00 00 03 68 F7        LIST(1000) page 0
RX  … raw: 00 00 | 00 01 1D 00 00 AF 18 "001.pcm\0" | 00 02 1D 00 00 A9 06 "002.pcm\0" | …
                  └ node 1, file, 44824 bytes
```

Flags are decoded in [node flags](address-space.md#node-flags).

**The two bytes before the node are a page index**, not the constant zeros the
published record describes, and not an entry offset.

**The pagination trap.** Walking by *entry count* rather than page number jumps
from page 0 straight to page 21, receives an empty response, and looks exactly
like a directory holding 21 samples. On a device holding 340, it reports 21 and
the arithmetic looks plausible. Twenty-one entries per page holds only for
7-character names; the count varies with name length, so **the only reliable
stop condition is an empty page** ([paging](payload-encoding.md#paging)).

## STAT

`0B <node u16 BE>` **[verified]**

Response: `[node u16][parent u16][flags u8][size u32 BE][name … NUL]`

```
TX  F0 00 20 76 33 40 60 07 05 04 0B 0B 38 F7
RX  … raw: 0B B8 07 D0 0E 00 00 00 00 "01\0"
           node 3000, parent 2000, dir, size 0, name "01"
```

Root directories report `parent 0`; the root itself is self-referential
([the node map](address-space.md#the-node-map)).

`STAT` is safe for any node id. It is the enumeration primitive and the only
operation this project points at an address it does not already understand.

## GET

`03 <sub-op> …` **[verified]** — two sub-operations, and the sample download
path.

Two sub-operations. This is the sample download path.

```
GET_INIT  →   [03, 00, node u16 BE, offset u32 BE]
GET_INIT  ←   [node u16 BE, flags u8, remaining u32 BE, name … NUL]

GET_DATA  →   [03, 01, page u16 BE]
GET_DATA  ←   [page u16 BE, data …]            empty data = EOF
```

The loop is: open with `GET_INIT` at an offset, read the returned byte count,
then pull pages with `GET_DATA` until the data section comes back empty.

**The size field is the remaining bytes, not the total.** The device returns
`max(0, totalSize − offset)`. Tooling that always opens at `offset=0` never
notices, because there remaining equals total — but a client that subtracts
`offset` from the returned value double-counts and computes `totalSize − 2 ×
offset`. Use the returned count directly.

**A page carries 324 bytes** — measured on hardware, not assumed. A 3,988-byte
slot moved in 13 pages and 60 ms: **64.9 kB/s**, inside the 40-80 kB/s the
round-trip timing predicted. At that rate a 40 MB library is **10.5 minutes**,
which is what decides whether a client shows a progress bar or runs a background
job.

Note that a naive client measuring the page size by averaging bytes over pages
gets it wrong: the last page of any transfer is short, so the mean understates
the page size — 286 against a true 324 on a seven-page file. Take the largest
page seen.

**Two things a correct loop must refuse.** A short read is not a finished file
— report what arrived and why it stopped, rather than returning a truncated
buffer that looks whole. And the page echo has to be checked against the page
requested: a device answering page 7 to a request for page 6 means the stream
is desynced, and concatenating onward produces a plausible file made of the
wrong bytes.

Because the offset is bounds-checked and honest, **an interrupted transfer is
resumable**: reopen at the byte count already collected. **[verified]** — a
transfer reopened at the halfway point returned bytes identical to the tail of
the straight-through read, checked on hardware rather than assumed, which is the
property resumable backup rests on.

`src/download.ts` implements the loop; `src/__tests__/download.test.ts` asserts a
byte-exact round trip and each way it can end early.

Bounds behaviour, including which offsets are rejected and which node types
`GET` accepts, is in the [read path audit](../firmware/read-path-audit.md).

An extended `GET_INIT` form exists — eight zero bytes and then trailing
`extraArgs` — and is [inert on both firmware versions](../firmware/read-path-audit.md#extraargs-is-inert).

## PLAYBACK

`05 <action> <node u16 BE> <offset u32 BE> <length u32 BE>` **[verified]**

`action` is 1 for START, 2 for STOP. Audition plays through the device's own
speaker; nothing is returned over SysEx.

**PLAYBACK does not bounds-check the offset.** This is a genuine divergence from
the `GET` path — see [the read path audit](../firmware/read-path-audit.md#playback-does-not-bounds-check-its-offset).

## METADATA GET

`07 02 <node u16 BE> <page u16 BE>` **[verified]**

**The page word is required.** Without it the device replies *status OK* with
the two bytes `33 40` and no JSON:

```
TX  F0 00 20 76 33 40 60 0D 05 00 07 02 00 01 F7      no page word
RX  F0 00 20 76 33 40 20 0D 05 00 00 33 40 F7         status 0, useless
```

A client that trusts the status byte concludes the node has no metadata. With
the page word:

```
TX  F0 00 20 76 33 40 60 1B 05 00 07 02 00 01 00 00 F7    slot 1, page 0
RX  … 00 00 {"channels":1,"samplerate":46875, … "envelope.release":2
TX  F0 00 20 76 33 40 60 1C 05 00 07 02 00 01 00 01 F7    slot 1, page 1
RX  … 00 01 55,"sample.start":0,"sample.end":22412}\0
```

Note the split: page 0 ends `"envelope.release":2` and page 1 begins `55,` — the
value 255 is torn across pages. **Paging is by byte, not by field.** An
assembler that concatenates before parsing is mandatory; anything that parses
per page fails on most documents.

The final page ends with a NUL after the closing brace. Schemas are in
[Metadata schemas](metadata-schemas.md).

## METADATA SET

`07 01 <node u16 BE> <json ascii> 00` **[borrowed]**

From a captured write:

```
raw: 07 01 14 5B {"sym":2} 00
             └ node 5211
```

Write tier — not implemented here. Semantics in [write semantics](metadata-schemas.md#write-semantics).

## Status codes

| Value | Meaning |
|---|---|
| `0x00` | OK |
| `0x01` | error, ASCII reason follows in the payload |
| `0x02` | command not found **[borrowed]** |
| `0x03` | bad request **[borrowed]** |
| `0x10`–`0x3F` | command-specific errors — 48 values, firmware-defined strings **[verified]** |
| `0x40`–`0x7F` | command-specific successes **[verified]** |

Error strings observed or recovered from the firmware: `invalid id`, `invalid
area`, `invalid offset`, `unknown command`, `not initialized`, `failed to
delete`, `sample load failed`, `offset not supported for raw`.

**Status OK does not mean the response is useful.** The unpaged `METADATA GET`
above returns status 0 and two junk bytes. Validate the shape of what came back,
not just the status byte.

Implementation: `src/commands.ts` for builders, `src/decode.ts` for parsers.
