---
title: Open questions
summary: Everything unresolved, what would settle it, and what it would cost.
tags: [meta]
updated: 2026-08-31
---

# Open questions

Every unresolved item, in one place, so the reference pages can state
conclusions without hedging.

Each entry names what would settle it. Items needing hardware are separated from
items needing only analysis, because the two have very different costs.

## Protocol

| Question | What would settle it |
|---|---|
| What `0C 00 00 02 00` means in the `FILE_INIT` response | Identical on both firmware versions; likely needs the encrypted image, or a capture of the official tool doing something that changes it |
| What distinguishes `base_sku` from `sku` | A second unit — a different SKU, or a 128 MB model |
| What the `FILE_INIT` flags byte selects, given it is not read/write | Captures of the official tool across more operations |
| Where OS 2.5 stores reverse and arpeggiator state | It is in neither metadata schema, and not in any directory document either. Diff a project TAR before and after toggling the feature |
| What a **group's** `active` names | `/projects.active` is a project node and `groups.active` is a group node, both verified. By the pattern a group's should be the selected pad's node, but every group read so far was an inactive one reporting 0. Read the *active* group's document — follow `groups.active` rather than assuming group A |
| Whether a slot can exceed the 346 kB previously observed | The sixth run's largest slot measured 2.73 MB (~30 s), which contradicts the range in [audio format](protocol/audio-format.md). Either a long loop was added to the device since that range was derived, or a listing entry is being mis-sized. Have the download rung name the largest slot's id, then read it |
| Whether the device broadcasts metadata unprompted after on-device UI changes | Published sources claim it does; **zero** unsolicited messages in four full runs — though the device was never touched mid-run. Repeat a run while operating the device |
| The project TAR layout, and which pad numbering its filenames use | Parse a real `.ppak`. Until then `PadNum` and `TarPos` stay separate branded types — [pad numbering](protocol/address-space.md#pad-numbering) |
| `ECHO` (`0x02`) and `PRODUCT_SPECIFIC` (`0x7F`) | See *Read path* below |

## Read path

Both remaining items from the [read path audit](firmware/read-path-audit.md) need physical access to a second
unit and sit outside the scope of a read-only companion app.

| Question | Requires |
|---|---|
| Whether `PRODUCT_SPECIFIC` (`cmd=127`) is dispatched at all | A sacrificial unit. First safe probe is an empty payload, before any sub-op |
| What actually plays when `PLAYBACK` is given an out-of-range offset | Hardware audio capture. Optional — no bytes reach the host either way |
| Whether a "raw" node type exists in any firmware version | Unknown. None is reachable in the u16 space on 2.0.5 or 2.5.1 |

## Firmware

In priority order.

1. **Confirm the filter table layout on hardware.** The swept tables are
   established as filter coefficients — Q14, 91-step monotonic sweep, retuned
   between versions; see [the sweep](firmware/unencrypted-section.md#the-data-tail-is-a-filter-coefficient-sweep). What remains is the exact Direct-Form
   mapping — which column is `b0`, `a1`, `a2` — and the second interleaved
   table's role, stereo pair or cascade stage. One on-device correlation settles
   it: sweep the X/Y filter knob while capturing parameter SysEx, and match the
   reported index to a table row. Highest value, and it needs hardware rather
   than another file.

2. **Name the plaintext section's peripheral writes.** A full disassembly with a
   PSoC 6 SVD loaded would confirm which filter and audio peripherals the blob
   drives. The shared 2,660-byte preamble across versions gives a stable anchor
   to diff against.

3. **Whether the SWD debug port was fused off in production.** The single
   measurement that would collapse most of the uncertainty in the [threat model](firmware/threat-model.md).
   It is a hardware property, outside anything the software does, and this
   project does not probe it.

4. **The digest algorithm on wrapper fields `A+5` / `B+7`.** Cosmetic. Not a
   standard CRC or truncated hash. The two-version diff already closed the
   fields' *meaning* — they track content, not size — so only the polynomial is
   missing.

5. **Whether the idle BLE radio advertises any GATT service.** A question for a
   phone scan, not for a firmware file. Cheap to answer.

6. **Where the MCUboot slots sit in the 1 MB flash.** `ih_load_addr` is 0, so
   the bootloader decides; the answer is in the bootloader, not in these images.

## Resolved

For the record, so they are not re-opened:

- **The `GET` page size**, and with it the shape of the download path. A page
  carries 324 bytes; at the 4-8 ms round trip in the trace that is 40-80 kB/s,
  so a 44 kB slot is about a second and a 40 MB library is 8-16 minutes.
  Download is a progress bar, and a whole-library backup is a background job
  rather than an impossibility. Implemented in `src/download.ts`.
- **Whether tempo and sequencer patterns are reachable over SysEx.** They are
  not — [directory metadata](protocol/metadata-schemas.md#directory-metadata).
  Established with a control read in the same run, so it is a fact about the
  firmware rather than about our request.

- The `.tfw` wrapper structure and version-field location — resolved by the
  two-version diff, [the wrapper diff](firmware/tfw-container.md#the-te-wrapper).
- The crypto scheme and its one deviation from stock MCUboot —
  [one deviation from stock](firmware/cryptography.md#one-deviation-from-stock).
- Whether the signing key rotates — it does not.
- The nature of the plaintext section — a stripped DSP blob with tuning tables,
  [what the section is](firmware/unencrypted-section.md#what-it-is).
- Whether a third firmware version is needed — no. Two resolved the wrapper, the
  crypto and the section's nature. A version between 2.0.5 and 2.5.1 would only
  narrow *when* the filter retuning happened. The remaining firmware unknowns
  need hardware, not more files.
