---
title: Read path boundary audit
summary: Whether the read-only SysEx surface can be coaxed past the file it names — five findings, one of them a real divergence between two firmware code paths.
tags: [firmware, security, protocol]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Read path boundary audit

**Question.** Can a `GET` be coaxed into returning memory outside the file it
names?

**Answer.** No, on either firmware version. The offset bounds check is clean,
early and tight; the node-id validation runs before any file-layer logic; the
address space contains no reachable nodes of an unmodelled type. One divergence
exists — the audio engine does not apply the file layer's check — and it returns
no bytes to the host.

**Scope.** Defensive validation of the safe tier. Every probe behind these
findings is read-only and stays on the safe side of the write-tier line in the
[write-tier guardrails](bricking-and-guardrails.md). Nothing here is a step this project takes further.

Wire formats for the commands involved are in [GET](../protocol/commands.md#get) and [PLAYBACK](../protocol/commands.md#playback); the flags byte
is decoded in [node flags](../protocol/address-space.md#node-flags).

---

## The offset bounds check is tight

**[verified]** Probe target: node 1, `001.pcm`, 44,824 bytes.

| Offset | `GET_INIT` status | Returned size field | `GET_DATA` |
|---|---|---|---|
| 0 | OK | 44,824 | 324 B of PCM |
| 44,824 (= fileSize) | OK | **0** | EOF immediately |
| 44,825 (fileSize + 1) | ERROR | — | `invalid offset` |
| `0xFFFFFFFF` | ERROR | — | `invalid offset` |

**The check is at INIT time, not at read time.** The firmware validates `offset
≤ fileSize` before returning OK. The boundary is inclusive on the left — `offset
= fileSize` is accepted and yields zero bytes — and exclusive on the right.

**No out-of-bounds NOR read is reachable through the offset field**, on either
firmware version.

### The size field is remaining, not total

The response's size field is `max(0, totalSize − offset)`, not the file's total
size. The device has already subtracted.

A client that subtracts `offset` again computes `totalSize − 2 × offset` and
reads the wrong number of bytes. The bug is latent in typical use, because
tooling opens at `offset=0` where remaining equals total. **Use the response's
size field directly as the remaining byte count.**

---

## GET rejects directory nodes

**[verified]** `GET_INIT` against nodes 0 (root), 1000 (`/sounds`) and 2000
(`/projects`) all return status `0x01` with the error string `invalid id`.

**`CAPABILITY_READ` (`0x04`) on a directory does not mean GET-readable.** It
means something else — most plausibly "files can be created in this directory".

The error is `invalid id`, not `operation not supported`, which places the check
early: the `GET` dispatcher has a separate lookup table that accepts audio file
node ids only, and validates the node type before any file-layer logic runs.

**No raw NOR filesystem data is accessible via `GET` on directory nodes.** The
boundary between the filesystem metadata layer and the file-data layer is
enforced.

---

## PLAYBACK does not bounds-check its offset

**[verified]** The one real divergence found.

| Offset | `GET_INIT` | `PLAYBACK_START` |
|---|---|---|
| 0 | OK, returns fileSize | OK |
| fileSize (= 44,824) | OK, returns 0 remaining | OK |
| fileSize + 1 (= 44,825) | **`invalid offset`** | **OK** |
| `0xFFFFFFFF` | **`invalid offset`** | **OK** |

All four `PLAYBACK_START` responses were status `0x00` with an empty payload —
the device accepted every offset unconditionally. The behaviour is identical on
2.0.5 and 2.5.1.

**Interpretation.** The file-layer code and the audio-engine code are separate
implementations. The file layer validates the offset before handing off to the
NOR driver; the audio engine passes the raw offset straight through. For
`PLAYBACK_START` with `offset=0xFFFFFFFF` and `length=1`, the firmware computes
`nor_read(file_base_addr + 0xFFFFFFFF, 1)` — a NOR address that wraps or exceeds
the 64 MB chip. The NOR driver evidently handles it gracefully (out-of-range
reads returning zeros or being discarded), which is why the command succeeds
without crashing.

**Risk: low.** No bytes are returned over SysEx — audio, silence or garbage,
plays through the device's own speaker. No write is involved. The audio engine
cannot reach internal PSoC 6 flash, which is memory-mapped at `0x1000_0000` and
not on the SPI NOR.

**Why it is documented anyway.** It establishes that bounds validation in this
firmware is applied *per code path*, not as an OS-wide invariant. The file-layer
check was a deliberate act, not a property of the platform. Any future audit of
this device family should treat `PLAYBACK`'s offset and length handling as code
that was never subjected to the same scrutiny as the file-transfer path.

---

## extraArgs is inert

**[verified]** `GET_INIT` has an extended form: after the offset, eight zero
bytes (a zeroed 64-bit field), then trailing `extraArgs`.

`extraArgs=[0x00]` and `extraArgs=[0x01]` both return responses byte-identical
to the baseline call — `fileSize=44,824`, `flags=0x1d`. The padding and the
extra byte are silently ignored.

The extension activates no hidden mode and changes no `GET` semantics on either
firmware version. It may have been implemented for a firmware that never
shipped, or reserved for future use.

---

## The node space holds no hidden nodes

**[verified]** Scans across the gap ranges and the high boundary:

| Range | Nodes sampled | Result |
|---|---|---|
| 1001–1999, 2001–2999 | 45 across six gap ranges | all `invalid id` |
| 11513–65535 | 20 representative | all `invalid id` |
| 32768, 65534, 65535 | 3 | all `invalid id` |

Of 45 nodes probed in the first scan, 12 responded and 23 errored, with zero
timeouts. **Every responding node was type FILE or DIR.**

The resulting map is complete and is documented as the address space in
[the node map](../protocol/address-space.md#the-node-map). Two consequences:

- **Slot ids are node ids.** `STAT(n)` for *n* in 1–999 returns the same node as
  the `/sounds` listing. There is no translation layer.
- **No unknown-type nodes exist** anywhere in the reachable u16 space. The
  firmware error string `offset not supported for raw` refers to a node kind
  that is either absent in these versions or unreachable via any command that
  can be issued.

---

## Cross-version result

The full probe was re-run on OS 2.5.1 after an official upgrade of the same
unit; the bootloader is unchanged at 1000.0.10.

**Eighteen of nineteen checks are byte-identical to 2.0.5.** Filesystem
structure, the `GET` offset bounds check, the node gap map, `extraArgs`
handling, and all paging mechanics are unchanged. The `PLAYBACK` offset
divergence persists unchanged.

**One check differs: slot-level metadata gained two fields.** Documented in
[the schema page](../protocol/metadata-schemas.md#slot-level-trim-points-are-new-in-25). The full comparison is in the [version matrix](version-matrix.md).

The 2.5.1 engine rework — USB audio, and the filter retune in [the filter retune](unencrypted-section.md#the-filter-was-retuned-between-versions)
— is invisible at the SysEx layer. A client needs no protocol-layer changes for
2.5.1.

## Not covered

`PRODUCT_SPECIFIC` (`cmd=127`) and the `DFU` state machine are untested and stay
that way; what would settle them, and at what cost, is in [open questions](../open-questions.md#read-path).
