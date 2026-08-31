---
title: Audio format
summary: Sample rate, encoding and the frame arithmetic that converts file sizes to durations.
tags: [protocol, audio]
firmware: ["2.5.1"]
updated: 2026-08-31
---

# Audio format

Derived from slot metadata across a full 340-sample library. [verified]

| | |
|---|---|
| Sample rate | 46875 Hz |
| Format | `s16`, little-endian |
| Channels | 1 (mono) |
| Frames | bytes ÷ 2 |
| Duration | frames ÷ 46875 |

Slot files are named `NNN.pcm` and hold **raw PCM, not RIFF**. The WAV container
is a concern for the upload path only.

Observed sizes span 18 kB to 346 kB — 0.2 s to 3.7 s.

## Worked example

Slot 1, `001.pcm`, 44,824 bytes:

```
44824 bytes ÷ 2          = 22412 frames    ← matches sample.end in slot metadata
22412 frames ÷ 46875 Hz  = 0.478 s
```

The agreement between the file size in the directory listing and `sample.end` in
[slot metadata](metadata-schemas.md#slot-metadata) is what establishes the unit as frames rather than bytes.

## Upload requirements

**[borrowed]** Not implemented here — write tier.

A RIFF header with a `smpl` chunk and a `LIST`/`INFO`/`TNGE` chunk is required.
OS 2.0 and later stores sub-46875 Hz material at its original rate and
downsamples anything above.

**The device accepts more than it stores.** The `/sounds` document advertises
`channels: [1, 2]` and a sample-rate range of 1-65535 Hz — an input contract,
not a description of what is on the flash. Every slot read from hardware is
mono `s16` at the native rate. See [directory metadata](metadata-schemas.md#sounds--capacity-and-the-accepted-input-contract).

Helpers: `framesFromBytes()`, `bytesFromFrames()`, `estimateSeconds()` and
`formatBytes()` in `src/paging.ts`. Trim points are in frames and every protocol
offset is in bytes, so anything turning a trim into a `GET` or `PLAYBACK` region
crosses `bytesFromFrames()`.
