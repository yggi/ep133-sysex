---
title: Framing and request ids
summary: The SysEx frame layout, and the 12-bit request id that published opcode tables misread.
tags: [protocol, wire-format]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Framing and request ids

## The frame

```
F0 00 20 76 33 40 <b6> <b7> <cmd> [status] <packed7 payload> F7
   └─ TE mfg ──┘  └EP-133┘                  └ responses only
```

| Byte | Value | Meaning |
|---|---|---|
| 0 | `F0` | SysEx start |
| 1–3 | `00 20 76` | Teenage Engineering manufacturer id |
| 4 | `33` | EP-133 product id |
| 5 | `40` | constant |
| 6 | flags + id high | see below |
| 7 | id low | see below |
| 8 | cmd | top-level command — [Commands](commands.md) |
| 9 | status | **responses only** — [Status codes](commands.md#status-codes) |
| 10… | packed7 | payload — [Payload encoding](payload-encoding.md) |
| last | `F7` | SysEx end |

Minimum message: 10 bytes, a `GREET` request with no payload.

Dispatch is byte 8 (`cmd`) plus the op and sub-op inside the payload. Bytes 6
and 7 take no part in dispatch.

## The request id

### Layout

**[verified]** Bytes 6 and 7 carry a **12-bit request id**, not an opcode:

```
b6 = 0x40 (BIT_IS_REQUEST) | 0x20 (BIT_HAS_REQUEST_ID) | (id >> 7 & 0x1F)
b7 = id & 0x7F
```

A response echoes the same id with the request bit cleared:

```
b6' = 0x20 | (id >> 7 & 0x1F)
b7' = id & 0x7F
```

An allocator starting at id 1 produces `b6=0x60 b7=0x01` — a value that appears
in no published opcode table — and the device replies `20 01`:

```
TX  F0 00 20 76 33 40 60 01 01 F7          GREET,  id 1
RX  F0 00 20 76 33 40 20 01 01 00 …  F7    reply,  id 1
```

### Why the opcode reading is wrong

**[verified]** Published tables list byte 6 values as opcodes. Each resolves to
an ordinary request id:

| Published as | Actually |
|---|---|
| `0x61` = INIT | id 151 (`0x40\|0x20\|0x01`, low `0x17`) |
| `0x77` = INFO | id ~2836 |
| `0x7C` = PROJECT | id with high bits `0x1C` |
| `0x7D` = DOWNLOAD | id with high bits `0x1D` |
| `0x7E` = UPLOAD | id with high bits `0x1E` |

These are request ids that happened to recur in one capture session. The same
sources note, correctly but without explanation, that "any value works" and that
responses come back "minus `0x40`" — both fall straight out of the bit layout
above.

The practical consequence is the whole reason to model it correctly: a client
can correlate replies to requests, with real timeouts and an in-flight window,
instead of sleeping between messages and hoping. This is where the
order-of-magnitude difference in [latency](transport.md#latency) comes from.

### Allocation

**[verified]** 12 bits, so ids 0–4095. Wrap, and skip ids currently in flight.
The device does not appear to care about ordering or reuse.

## Reassembly

The library reassembles on `F0`/`F7` even though no fragmentation has ever been
observed — see [delivery characteristics](transport.md#delivery-characteristics) for why.

Implementation: `src/frame.ts`, `SysexAssembler`. Every claim on this page is
asserted in `src/__tests__/frame.test.ts`.
