# Handover — @yggi/ep133-sysex

State, and what to do next. Written for whoever picks this up, including
future you.

## Where it stands

102 tests green. Builds to `dist` with declarations. The portability gate
(`npm run typecheck`) passes with no DOM and no node types. `npm run verify`
runs all three, and it is the check before every push; see [Checks](#checks).

Implemented and verified against hardware on OS 2.5.1: framing, request-id
correlation, 7-bit packing, the paging model, `GREET`, `FILE_INIT`, `LIST`,
`STAT`, `METADATA GET`, the read-only `GET` and `PLAYBACK` builders, the node
formulas for the whole project tree, and domain models for samples and pads.

Moved from KO-Multitool @ 8b4b49e (yggi/ep133-sysex#4), with their tests:
`downloadSlot` (a slot's audio, resumable by offset, the page echo checked),
`readDeviceState` (storage and the active project), `audition` (`PLAYBACK` of a
region) and `toWav`, the one place the device's audio becomes a WAV. The
download is verified against KO-Multitool's hardware runs (324 data bytes a
page), not yet against a capture in this repository's traces.

The documentation is indexed at [docs/README.md](docs/README.md); the
[implementation map](docs/implementation-map.md) says which module implements
which page.

Not implemented, on purpose: everything in the write, destructive and
forbidden tiers.

## Next steps, in the order I would do them

### 1. Answer the `GET` page-size question

This is the gating unknown for everything downstream, and it is stated in full
in [docs/open-questions.md](docs/open-questions.md#the-get-page-size). Metadata
and `LIST` both cap at 320 data bytes per page. If `GET` does the same, a 44 kB
sample is ~140 round trips and a 346 kB one is over a thousand — which decides
whether sample download is a progress bar or a background job, and therefore
what the API should look like.

Cheap to answer: `FILE_INIT`, then `03 00 <fid>` on a node you have just
`STAT`ed cleanly, then one `03 01` page, and measure. Read-only, but read
SAFETY.md first — speculative opens are the one read-side operation that has
wedged devices.

### 2. Download (`GET`, `0x03`)

Done: `downloadSlot` (`src/download.ts`), moved from KO-Multitool, which
measured 324 data bytes a page on hardware. What is left is a capture of it in
`traces/`, so the page size is asserted here and not only there.
It does not `STAT` before it opens (SAFETY.md rule 2): its callers do.

### 3. Publish

The package name assumes a scope you control. Either publish to npm under your
scope, or set `publishConfig.registry` for GitHub Packages. Until then,
consumers use `file:` or `npm link`.

This now has a consumer waiting on it. KO-Multitool deploys from CI by checking
this repository out beside itself and building it, which means it tracks this
repository's default branch rather than a version — a commit here can break its
deploy with nothing changed there. Publishing turns that coupling back into a
dependency range.

Suggested versioning: protocol *findings* are minor bumps (new capability),
protocol *corrections* are patch bumps with a note in the relevant page under
`docs/protocol/`, and
anything that changes what a caller must pass is major. The protocol reference
is the changelog that matters.

### 4. The write tier, if ever

`METADATA SET` is the smallest useful write and the one with a captured
example. Before implementing it: read SAFETY.md end to end, back up the device,
and add the capability gating the app expects — a caller should not be able to
reach a destructive operation by accident.

## Checks

The gate is `npm run verify` (tests, typecheck, build), run before every push,
where it costs nothing. A pull request names the commit that passed it.

CI (`.github/workflows/ci.yml`) runs the same once per pull request that is out
of draft, in one job, and by hand; nothing runs on a push. It is a witness, not
required to merge. The account's Actions minutes are shared by every project
and have run out before: then a run fails within seconds with no step, which is
no verdict on the change. `node tools/measure/actions.mjs --status yggi/ep133-sysex`
in [yggi/music-commons](https://github.com/yggi/music-commons/blob/main/CI-BUDGET.md)
tells a blocked repository from a running one.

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

## Open protocol questions

All of them are in [docs/open-questions.md](docs/open-questions.md), with what
would settle each. The interesting ones: where OS 2.5 stores reverse and
arpeggiator state (it is in neither metadata schema), what `0C 00 00 02 00`
means in the `FILE_INIT` response, and whether the device really broadcasts
unsolicited messages — published sources say it does, we have never seen one in
four full runs.
