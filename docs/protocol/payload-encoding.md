---
title: Payload encoding
summary: The 7-bit packing codec, the unpacked status byte, and the paging model that caps every response at 322 raw bytes.
tags: [protocol, wire-format]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Payload encoding

Three mechanisms sit between the frame and the data. Two of them are missing
from every published description, and a client that does not model them decodes
plausible-looking garbage or silently truncates listings.

## packed7

**[verified]** MIDI SysEx data bytes must be ≤ `0x7F`, so 8-bit data is packed
into groups of **8 wire bytes: one flag byte followed by up to 7 data bytes**.
Bit *N* of the flag byte is the high bit of data byte *N* in that group. A
trailing partial group carries its own flag byte.

```
raw     04 00 00 03 E8
                     ^ high bit set, index 4  ->  flag = 1 << 4 = 0x10
packed  10 04 00 00 03 68
```

which is what the device accepts for `LIST(1000)`:

```
TX  F0 00 20 76 33 40 60 04 05 10 04 00 00 03 68 F7
```

Packing *n* bytes yields `n + ceil(n / 7)` bytes.

### The stride is 8, not 9

One published spec states 9-byte groups. The arithmetic rules it out. The OS
2.5.1 `GREET` response is exactly 162 bytes:

```
    9  header (F0, 3 mfg, 33, 40, b6, b7, cmd)
+   1  status
+ 151  packed: a 132-byte info string at stride 8
        (18 full groups x 8 + a 7-byte tail)
+   1  F7
= 162
```

At stride 9 the same info string closes at 160 bytes, so the message cannot end
where it does. Stride is 8. The earlier OS 1.1.2 capture, whose info string
omits `base_sku`, is 139 bytes by the same arithmetic.

## The status byte

**[verified]** Responses carry **one unpacked status byte** between `cmd` and
the packed payload. Requests do not.

Missing it produces convincing garbage rather than an obvious failure: decoding
the `GREET` response without accounting for it yields `\0produc` where the info
string should begin, which reads as an off-by-one in the unpacker rather than a
missing field.

Status values are in [Status codes](commands.md#status-codes).

## Paging

**[verified]** **Every paged response carries a 2-byte page header and at most
320 bytes of data.** The largest raw payload is therefore 322 bytes and the
largest wire message 379 bytes.

Two independent response types pin the cap down:

| Response | Raw bytes | Wire | Why it stopped |
|---|---|---|---|
| `METADATA` page 0 | 322 = 2 + **320** | 379 | hit the data cap exactly |
| `LIST` page | 317 = 2 + 21 × 15 | 374 | a 22nd 15-byte entry needs 332 > 322 |

The 2-byte header **echoes the requested page number**. Requesting a page past
the end returns the header alone with no data — a clean EOF:

```
TX  F0 00 20 76 33 40 60 0A 05 10 04 00 15 03 68 F7   LIST(1000) page 21
RX  F0 00 20 76 33 40 20 0A 05 00 00 00 15 F7         header 00 15, nothing more
```

Neither the cap nor the paging appears in any published spec.

### Consequences

**The only reliable stop condition is an empty page.** Entry counts per page
vary with name length, so counting entries and inferring a page number does not
work — see the trap in [LIST](commands.md#list).

**Paging is by byte, not by field.** A `METADATA` document can split a value
across a page boundary; assembling before parsing is mandatory, not an
optimisation. See [METADATA GET](commands.md#metadata-get).

**Response size is not negotiable.** `FILE_INIT` carries a `maxResponseLen` word
of `0x00400000`, and the device caps at 322 raw bytes regardless.

Implementation: `src/packing.ts` for the codec, `src/frame.ts` for
`MAX_PAGE_DATA_BYTES`, `src/paging.ts` for enumeration across the cap. Asserted
in `src/__tests__/packing.test.ts` and `src/__tests__/enumerate.test.ts`.
