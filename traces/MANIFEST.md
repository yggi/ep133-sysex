# Trace manifest

One row per committed trace. The point is that every shipped fixture can name a
first-party capture here as its source.

| File | Device | Firmware | Captured | Covers |
|---|---|---|---|---|
| _(pending first hardware capture)_ | EP-133 K.O. II | — | — | — |

## Recapture checklist

Fixtures still transcribed from the community bring-up trace (OS 1.1.2, all
rights reserved) that need a first-party replacement. Each is a plain safe-tier
message the probe already exercises, so one probe run captures the lot:

- [ ] `GREET_REQUEST` / `GREET_RESPONSE` / `GREET_INFO_STRING` — the greet rung
- [ ] `LIST_REQUEST` / `LIST_RESPONSE_HEAD` — the list-sounds rung (any page)
- [ ] `STAT_REQUEST` / `STAT_PROJECT1_RESPONSE` — the project STAT rung
- [ ] `INIT_PAIR` — the FILE_INIT handshake
- [ ] `UNIVERSAL_INQUIRY_RESPONSE` — the universal-inquiry rung
      (the request itself is the standard MIDI universal inquiry, not TE's)

`LIST_PAGE_16_SPARSE` is already first-party (OS 2.5.1, 2026-08-30).
