---
title: Address space
summary: Slots, filesystem nodes, node flags and pad numbering — two namespaces that look identical and are the same address space.
tags: [protocol, addressing]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Address space

Everything on the device is addressed by a 16-bit node id. Sample slots and
filesystem nodes are the **same** address space — `STAT(n)` for *n* in 1–999
returns the same node the `/sounds` listing does, with no translation layer.
`slotId(1)` and `nodeId(1)` name one node.

The library keeps them as distinct branded types anyway, because the *meanings*
differ and a slot id arriving where a project node is expected is a bug worth
catching at compile time.

## The node map

**[verified]** The whole reachable u16 space, characterised on OS 2.0.5 and
unchanged on 2.5.1:

```
0              root ""             DIR, self-referential parent
1 – 724        audio files         sparse across 8 banks
725 – 999      empty
1000           /sounds             DIR, parent 0
1001 – 1999    empty
2000           /projects           DIR, parent 0
2001 – 2999    empty
3000 – 11512   project / pad tree  9 projects × 4 groups × 12 pads
11513 – 65535  empty
```

Every id in an "empty" range returns `invalid id`. No hidden nodes exist in the
gaps, and no node of an unknown type appears anywhere in the space — see
[the scan behind this](../firmware/read-path-audit.md#the-node-space-holds-no-hidden-nodes).

**Node 0 is the filesystem root.** An unnamed, self-referential directory
(`parent=0`), the ancestor of `/sounds` and `/projects`, exposed by no
documented API:

```
STAT(0): OK  node=0  parent=0  type=DIR  flags=0x0e  size=0  name=""
```

## Slots

**[verified]** Sample slots are addressed by their numeric id directly — `07 02
00 01` is slot 1 — and named `NNN.pcm` in the `/sounds` listing, where `NNN`
matches the node id.

**Slot ids are sparse and banked.** A full enumeration returns 340 samples
spread across ids up to 724:

```
001-050, 100-147, 200-253, 300-359, 400-460, 500-560, 700, 720-724
```

384 ids inside that span do not exist. The hundreds digit reflects the device's
own sound-group organisation, and the banks are not full.

Three consequences for any client:

- "does slot *n* exist" is an enumeration question, never arithmetic;
- "next free slot" must find a gap — 51, here — not append past the maximum;
- a listing of 340 samples whose last id is 724 is normal, not corruption.

The sparseness has a physical explanation: `/sounds` is a filesystem on the
external SPI-NOR part, not on the MCU's internal flash. See [storage](../firmware/hardware.md#storage).

## Project tree

**[verified]**

```
2000   /projects    dir, parent 0

3000   project 01   dir, parent 2000        project N = 3000 + (N-1) * 1000
4000   project 02                           …
11000  project 09

3100   groups       dir, parent 3000        groups dir = project + 100

3200   group A      dir, parent 3100        group    = project + 200 + index*100
3300   group B
3400   group C
3500   group D

3201   pad "01"     file, parent 3200       pad      = group + padNum
…
3212   pad "12"
```

Verified end to end: `LIST(2000)` returns nine projects at 3000…11000;
`LIST(3000)` returns exactly one child, `3100 "groups"`; `LIST(3100)` returns
`3200 "A"`, `3300 "B"`, `3400 "C"`, `3500 "D"`; `LIST(3200)` returns twelve
entries `3201 "01"` … `3212 "12"`.

Full formula:

```
padNode(project, group, pad) = 3200 + (project-1)*1000 + groupIndex*100 + pad
```

**A pad is a zero-length file whose entire content is its metadata document.**
Project directories, group directories and pads all report size 0.

## Pad numbering

**[verified]** Node addressing uses the **top-down, left-right** number, which
is not the number printed on the device:

| PadNum | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Printed on device | 7 | 8 | 9 | 4 | 5 | 6 | 1 | 2 | 3 | . | 0 | ENTER |

Two independent captures settle this:

- a `METADATA SET` on project 3, group A, described as "pad 2", targets node
  `0x145B` = 5211 = `3200 + 2000 + 0 + 11`, and 11 is "0" in the table above;
- an audition on project 3, group A, pad "." targets `0x145A` = 5210, and 10 is
  "." in the same table.

The listing confirms it: pad node 3201 is named `"01"`.

**[disputed]** Community sources contradict each other about which convention
the project TAR's `pads/x/pNN` filenames use — one says bottom-left, another
top-down. The ambiguity is in *those filenames*, not in the protocol. The
library keeps `PadNum` and `TarPos` as separate branded types until the TAR side
is checked directly.

## Node flags

**[verified]** One byte in every `LIST`, `STAT` and `GET_INIT` response encodes
a type nibble and capability bits:

```
bit 0-1  file type:  1=FILE  2=DIR  (0 and 3 unknown)
bit 2    CAPABILITY_READ      (0x04)
bit 3    CAPABILITY_WRITE     (0x08)
bit 4    CAPABILITY_DELETE    (0x10)
bit 5    CAPABILITY_MOVE      (0x20)
bit 6    CAPABILITY_PLAYBACK  (0x40)
```

Observed values:

| Node | Flags | Decodes to |
|---|---|---|
| Audio file, e.g. node 1 `001.pcm` | `0x1D` | FILE + READ + WRITE + DELETE |
| Directory — `/sounds`, `/projects`, node 0 | `0x0E` | DIR + READ + WRITE |

**`CAPABILITY_READ` on a directory does not mean GET-readable.** `GET_INIT`
against nodes 0, 1000 and 2000 is rejected with `invalid id`; on directories the
bit means something else, most plausibly "files can be created here". See
[the read path audit](../firmware/read-path-audit.md#get-rejects-directory-nodes).

Type values **0** and **3** have no known name. The firmware error string
`offset not supported for raw` implies such nodes exist, but none appears
anywhere in the reachable address space on either firmware version.

Implementation: `src/ids.ts` for the branded types and node formulas,
`src/decode.ts` for `parseNodeFlags`. Sparseness handling is in `src/paging.ts`
and asserted in `src/__tests__/sparse.test.ts`.
