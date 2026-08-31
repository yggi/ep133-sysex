# traces — first-party hardware captures

This directory is the project's **own** ground truth: SysEx traces captured from
real EP-133 K.O. II hardware we operated, using the KO-Multitool probe. Every
test fixture in [`../src/testing/fixtures.ts`](../src/testing/fixtures.ts)
should be transcribable from a file here.

Keeping the raw captures in-tree, rather than only the transcribed fixtures,
does two things:

1. **Provenance.** A fixture's authority is "captured on our hardware on this
   date, at this firmware" — not "someone published these bytes." A trace file
   carries that header inside it, so the claim is checkable, not asserted.
2. **Reproducibility.** A finding can be re-derived from the capture that
   produced it. If a fixture ever looks wrong, the trace it came from is right
   here to re-read.

The full chain — trace to fixture to assertion — is drawn in the
[implementation map](../docs/implementation-map.md#provenance-chain), and the
confidence markers it backs are defined in
[conventions](../docs/conventions.md).

## Why this exists (the short version)

The earliest fixtures were transcribed from a community bring-up trace that ships
under no license (all rights reserved). That was fine for bootstrapping and is
gratefully credited in [`../ACKNOWLEDGMENTS.md`](../ACKNOWLEDGMENTS.md), but it is
not a base to publish an MIT library on. So we re-derive the same protocol facts
from our own hardware. The protocol *facts* were never anyone's to own; this just
makes the *captures* ours too.

## Format

Each file is a `*.trace.json` written by the KO-Multitool probe
(`buildTrace` / "Copy trace" / "Download trace"). Schema `ko133.trace/1`:

```jsonc
{
  "schema": "ko133.trace/1",
  "capturedAt": "2026-08-31T10:20:30.000Z",
  "app": "ko133-multitool 0.1.0",
  "transport": "web-midi",
  "origin": "https://ko133-multitool.pages.dev",
  "device": {                       // parsed from the run's GREET response
    "product": "EP-133",
    "sku": "TE032AS001",
    "osVersion": "2.5.1",
    "swVersion": "2.5.1",
    "blVersion": "1000.0.10",
    "serial": "<redacted>"          // readable copy; see the serial note below
  },
  "ports": { "input": { … }, "output": { … } },
  "messageCount": 42,
  "messages": [
    { "t": 0, "dir": "tx", "hex": "F0 00 20 76 33 40 77 14 01 F7" },
    { "t": 5, "dir": "rx", "events": 1, "hex": "F0 00 20 76 33 40 37 14 01 00 …" }
  ]
}
```

**Serial number.** The readable `device.serial` field is redacted by default,
but the raw `messages[]` are verbatim wire bytes — so the serial is still present
in packed form inside the GREET response. A trace identifies the unit it came
from. That is fine for our own test data; just don't treat a trace as anonymised.

## Adding a trace

1. Run the probe against hardware (KO-Multitool → **Run probe**).
2. **Download trace** (or **Copy trace**) and save the `*.trace.json` here.
3. Note the device and firmware in [`MANIFEST.md`](MANIFEST.md).
4. Transcribe the fixtures you need:
   ```
   node scripts/trace-to-fixtures.mjs traces/<file>.trace.json
   ```
   The script prints paste-ready `fromHex(...)` declarations, one per message,
   annotated with the decoded frame so you can pick the ones a fixture needs.
5. Update `src/testing/fixtures.ts`, keeping each fixture's `@source` tag
   pointing at the trace file it came from.

## What belongs here

- Traces from hardware **we** operated. First-party only.
- No third-party captures, and no TE factory sample audio content — a trace is
  protocol traffic (GREET, LIST, STAT, metadata), not sample payload. If a future
  download trace (M1) includes sample bytes, keep factory-content samples out of
  the committed set.
