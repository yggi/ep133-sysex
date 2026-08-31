---
title: Version matrix — 2.0.5 vs 2.5.1
summary: Every known difference between OS 2.0.5 and OS 2.5.1, at the protocol layer, in the metadata schemas and inside the firmware file.
tags: [firmware, protocol, reference]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Version matrix — 2.0.5 vs 2.5.1

Published community reverse engineering stops at OS 2.0.5. This is the complete
set of differences found between it and OS 2.5.1, across the wire protocol, the
metadata schemas and the update file.

Bootloader is 1000.0.10 on both.

## Protocol layer

**[verified]** No differences.

Verified on the same unit before and after an official upgrade.

| Property | 2.0.5 | 2.5.1 |
|---|---|---|
| `FILE_INIT` response | `0C 00 00 02 00` | identical |
| Session chunk size | 512 B | identical |
| Filesystem structure | node 0 → {1000, 2000} | identical |
| Node gaps 1001–1999, 2001–2999 | empty | identical |
| Node gaps 11513–65535 | empty | identical |
| `GET` offset check | `offset > fileSize` → error | identical |
| `GET` on directories | rejected, `invalid id` | identical |
| `PLAYBACK` offset check | **none** | **none** |
| `GET_INIT` `extraArgs` | inert | identical |
| Page cap | 2-byte header + 320 data bytes | identical |
| Pad metadata fields | 12 | identical |

**A client needs no protocol-layer changes for 2.5.1.** Findings behind this
table are in the [read path audit](read-path-audit.md).

## Metadata schemas

**[verified]** One difference.

| Property | 2.0.5 | 2.5.1 |
|---|---|---|
| Slot metadata fields | 17 | **19** |
| `sample.start` at slot level | **absent** | **0** |
| `sample.end` at slot level | **absent** | **22412** (slot 1) |
| Metadata page 2 size | 4 B | **40 B** |
| `sample.start` / `sample.end` at pad level | present | present |

In 2.0.5 the trim points live on pads only. In 2.5.1 the slot record also
carries them, as the full extent of the loaded PCM, while the pad values remain
the active playback sub-range. Detail and the frames-not-bytes proof are in
[the schema page](../protocol/metadata-schemas.md#slot-level-trim-points-are-new-in-25).

`SLOT_FIELDS_2_0_5`, `SLOT_FIELDS_ADDED_2_5` and `novelFields()` in
`src/metadata.ts` encode this split, so a device on either version parses
without a branch.

## GREET info string

**[verified]**

| Version | Fields |
|---|---|
| 1.1.2 | `product;mode;sku;os_version;sw_version;bl_version;serial` |
| 2.5.1 | `product;mode;`**`base_sku`**`;sku;os_version;sw_version;bl_version;serial` |

`base_sku` is new. What distinguishes it from `sku` is not visible on a unit
where both read `TE032AS001`.

## Firmware file

**[verified]**

| Property | 2.0.5 | 2.5.1 |
|---|---|---|
| File size | 488,584 B (`0x77488`) | 479,768 B (`0x75218`) |
| MCUboot `ih_img_size` | `0x5f110` | `0x5f110` — identical |
| Header and TLV offsets | identical | identical |
| `KEYHASH` | `d349a2…84e5` | **byte-identical** |
| Wrapper version triple | `2, 0, 5` | `2, 5, 1` |
| Wrapper digests `A+5` / `B+7` | `0x008dee` / `0xc60874` | `0x008287` / `0x259851` |
| Model / hwrev | `08 00 01 00` | identical |
| Plaintext section size | 95,240 B | 86,424 B |
| Plaintext first 2,660 B | byte-identical | byte-identical |
| Function prologues in section | ~236 | ~242 |
| Filter coefficient tables | — | **zero rows in common** |

**The entire 8,816-byte file-size difference lives in the plaintext section**,
and it is data, not code: the function count barely moves. See
[what the section is](unencrypted-section.md#what-it-is).

**The filter was retuned.** The coefficient tables share no rows between
versions — the one finding here that is directly checkable by ear. See
[the filter retune](unencrypted-section.md#the-filter-was-retuned-between-versions).

**The signing key never rotated.** One key covers the whole 2.x line
([the key never rotated](cryptography.md#the-signing-key-has-never-rotated)).

## What 2.5 changed that is invisible over SysEx

2.5 made the device a class-compliant USB audio endpoint and retuned the filter.
Neither is observable at the protocol layer. The only trace either leaves on the
wire is the slot-metadata extent fields, which are consistent with the sample
engine having been reworked in that release **[inferred]**.
