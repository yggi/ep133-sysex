# Trace manifest

One row per committed trace. The point is that every shipped fixture can name a
first-party capture here as its source.

| File | Device | Firmware | Captured | Covers |
|---|---|---|---|---|
| `ko133-2.5.1-20260831131011.trace.json` | EP-133 K.O. II | OS 2.5.1, bl 1000.0.10 | 2026-08-31 | GREET, LIST (/sounds pages 0 & 16), STAT (project 1), FILE_INIT, universal inquiry |

Curated to protocol-structure messages; serial masked, sample-audio GET_DATA
omitted (see the trace's own `note`).

## Recapture checklist — done

Every fixture is now first-party, transcribed from the trace above. The
community bring-up trace (OS 1.1.2, all rights reserved) is no longer a source
for any shipped byte; it remains gratefully credited in ACKNOWLEDGMENTS.md.

- [x] `GREET_REQUEST` / `GREET_RESPONSE` / `GREET_INFO_STRING` — serial masked
- [x] `LIST_REQUEST` / `LIST_RESPONSE_HEAD` — full /sounds page 0 (21 entries)
- [x] `STAT_REQUEST` / `STAT_PROJECT1_RESPONSE`
- [x] `INIT_PAIR` — GREET + FILE_INIT
- [x] `UNIVERSAL_INQUIRY_RESPONSE` — (the request is the standard MIDI inquiry)
- [x] `LIST_PAGE_16_SPARSE`
