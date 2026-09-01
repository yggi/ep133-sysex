# Handover — @yggi/ep133-sysex

State, and what to do next. Written for whoever picks this up, including
future you.

## Where it stands

80 tests green. Builds to `dist` with declarations. The portability gate
(`npm run typecheck`) passes with no DOM and no node types. All three run in CI
on push and pull request (`.github/workflows/ci.yml`).

Implemented and verified against hardware on OS 2.5.1: framing, request-id
correlation, 7-bit packing, the paging model, `GREET`, `FILE_INIT`, `LIST`,
`STAT`, `METADATA GET`, the read-only `GET` and `PLAYBACK` builders, the node
formulas for the whole project tree, and domain models for samples and pads.

Added since: **`download.ts`**, the paged `GET` loop with a page-echo check and
byte-offset resume; and **`device.ts`**, the two directory documents nobody had
read — `/sounds` carrying filesystem capacity and the accepted-input contract,
`/projects` naming the live project.

**Both are verified on hardware** (OS 2.5.1, 2026-09-01). The download loop moved
a 3,988-byte slot in 13 pages at 64.9 kB/s with the page size measured at
exactly the 324 bytes the captures predicted, and a transfer reopened halfway
returned bytes identical to the tail of the straight-through read. That last
one is the property resumable backup rests on and it had never been tested.
`active` also turned out to be a chain of node ids — `/projects` names the live
project, its `groups` names the live group — confirmed by switching the device
to group C and re-reading.

The documentation is indexed at [docs/README.md](docs/README.md); the
[implementation map](docs/implementation-map.md) says which module implements
which page.

Not implemented, on purpose: everything in the write, destructive and
forbidden tiers.

## Next steps, in the order I would do them

### 1. Publish

The package name assumes a scope you control. Either publish to npm under your
scope, or set `publishConfig.registry` for GitHub Packages. Until then,
consumers use `file:` or `npm link`.

This now has a consumer waiting on it, and the coupling is the reason to hurry.
KO-Multitool deploys from CI by checking this repository out beside itself and
building it, which means it tracks this repository's *default branch* rather
than a version — a commit here can break its deploy with nothing changed there.
Publishing turns that coupling back into a dependency range.

Suggested versioning: protocol *findings* are minor bumps (new capability),
protocol *corrections* are patch bumps with a note in the relevant page under
`docs/protocol/`, and anything that changes what a caller must pass is major.
The protocol reference is the changelog that matters.

### 2. Lift the rest of the app's protocol code

Two things still live in KO-Multitool that arguably belong here. Both are small
and neither is urgent.

- **`regionFor`** — clamping a trim into a byte region that is inside the file.
  It exists because `PLAYBACK` is the one command whose offset the firmware does
  **not** bounds-check, which is a fact this reference documents; a consumer
  calling `filePlayback` directly has the same hazard and no clamp.
- **WAV export and peak envelopes** — host-side audio, arguably not protocol at
  all. It would need `channels`/`samplerate` from the slot document to be
  honest about stereo, which the device says it accepts.

### 3. The write tier, if ever

`METADATA SET` is the smallest useful write and the one with a captured
example. Before implementing it: read SAFETY.md end to end, back up the device,
and add the capability gating the app expects — a caller should not be able to
reach a destructive operation by accident.

## Adding a capture as a fixture

The workflow that produced everything here:

1. Run the probe app against hardware; it emits a JSONL capture.
2. Transcribe the interesting message into `src/testing/fixtures.ts` with a
   comment naming the device, firmware and date.
3. Write a test that decodes it and asserts the *meaning*, not the bytes.
4. Only then change the code.

Two fixtures are worth understanding before you add more: `GREET_RESPONSE`,
whose 139 bytes prove the packing stride, and `LIST_PAGE_16_SPARSE`, a real
final page proving slot ids are sparse.

## Traps that cost us time

- **Status OK does not mean the response is useful.** `METADATA GET` without
  the page word returns status 0 and the bytes `33 40`. Validate shape.
- **Paging is by byte, not by field.** A metadata page can split the value
  `255` across two pages. Concatenate before parsing.
- **Walking a listing by entry count** instead of page number silently reports
  21 of 340 samples, with arithmetic that looks right.
- **Two pad numbering conventions.** The branded `PadNum` and `TarPos` types
  exist because of this; do not collapse them until the TAR side is verified.
- **A directory node's metadata is not empty.** `METADATA GET` on `/sounds` and
  `/projects` returns real documents. Four hardware runs assumed otherwise
  because nobody asked.
- **Averaging page sizes understates them.** The last page of a transfer is
  short, so a mean over pages reported 286 bytes where the device pages at 324 —
  a 12% error in every duration derived from it. `Download.maxPage` is the
  largest page seen, which is the page size.

## Open protocol questions

All of them are in [docs/open-questions.md](docs/open-questions.md), with what
would settle each. The interesting ones: where OS 2.5 stores reverse and
arpeggiator state (it is in neither metadata schema), what `0C 00 00 02 00`
means in the `FILE_INIT` response, and whether the device really broadcasts
unsolicited messages — published sources say it does, we have never seen one in
four full runs.
