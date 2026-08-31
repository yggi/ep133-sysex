---
title: Failure modes and write-tier guardrails
summary: What bricking means on this device, why read-only is the right default, and the six guardrails any future write tier needs designed in from the start.
tags: [firmware, security, safety]
updated: 2026-08-31
---

# Failure modes and write-tier guardrails

The read-only posture is a design decision, not an accident of scope. This page
records what it protects against and what would have to be true before it
changed.

Operational rules for using the device are in the [safety policy](../../SAFETY.md); this page is
about the boundary itself.

## Failure modes

**[inferred]** Not all bad states are equal. Ranked by recoverability:

| State | Cause | Recoverable? |
|---|---|---|
| **Soft** — bad project or sample data | Malformed write to the SPI-NOR filesystem | Yes — factory reset, or re-init the filesystem |
| **Medium** — corrupt app slot | Interrupted or bad DFU of the encrypted app | Yes *if* the bootloader survives — re-flash any signed image |
| **Hard** — corrupt bootloader or plaintext flash region | Write to internal flash outside the app slot | **Likely not** — needs the SWD path, which may be fused off |
| **Terminal** — blown eFuse, wrong lifecycle | Writing OTP fuses | **Never** — eFuses are one-time |

**The line that matters:** the SPI NOR holding samples and projects is
rewritable and safe to get wrong; the PSoC 6 internal flash holding the
bootloader, the app and the plaintext section is where bricking lives. See
[storage](hardware.md#storage).

Everything the SysEx protocol legitimately exposes for *data* touches the
former. The danger appears only if a write path reaches the latter.

Recovery has a floor and a ceiling: rollback is unenforced, so an official
signed image is always a way back ([rollback is unenforced](threat-model.md#rollback-is-unenforced)) — **as long as the
bootloader still runs**. That caveat is the whole game.

## Why read-only is the right default

**[verified]** The library ships with no write, delete or DFU tier **in the code
at all** — not behind a flag. The crypto analysis reinforces the choice rather
than motivating it: since no image the device would accept can be produced
([why DFU is closed](cryptography.md#why-dfu-is-closed)), a DFU path in this tooling has zero upside and unbounded
downside. The asymmetry is total.

Absence is a stronger guarantee than a disabled button.

## Guardrails for a data-write tier

Should the project ever add *data* writes — sample upload, project edits, the
legitimate and recoverable tier — these are the safeguards that keep it from
drifting into the bricking tier. They are design constraints, to be built in
before the first write, not added after the first scare.

1. **Hard type-gate every operation.** The `safe / write / destructive /
   forbidden` tiering must be a compile-time boundary, not a runtime check. DFU
   and any internal-flash address stay in `forbidden` and absent from the build,
   exactly as now. A write-tier build should be a *separate artifact* the user
   opts into, never the default.

2. **Allowlist targets, never blocklist.** Only known-safe SPI-NOR filesystem
   nodes are writable; everything else is refused by default. A blocklist of
   "dangerous" addresses is the wrong shape — the one you forget is the one that
   bricks.

3. **Read-back-verify, never fire-and-forget.** After any write, read the region
   back and compare before treating it as done. The protocol already provides
   paginated reads; they become the verify half of every write.

4. **Refuse to be a firmware transport.** The parser should reject anything
   resembling an MCUboot image — the `0x96f3b83d` magic, the wrapper `cafe`
   magics — as input to a write op. The format is understood well enough
   ([the container map](tfw-container.md)) to detect and *refuse* it. Turn that knowledge into a
   guardrail, not a capability.

5. **Never touch OTP.** No code path should ever issue an eFuse or lifecycle
   write. This is the one truly irreversible operation, and it should not exist
   in the codebase in any tier, `forbidden` included. A companion app has no
   legitimate reason to be near it.

6. **Battery and cable discipline as a documented precondition.** A write
   interrupted by power loss is how medium-tier corruption happens. Fresh
   batteries, a data-capable cable, and "do not unplug" surfaced in the UI
   during any write. The device running on its own batteries rather than phone
   bus power ([power](../protocol/transport.md#power)) becomes load-bearing the moment writes exist.

## The probing paradox

[The threat model](threat-model.md#the-sysex-parser-surface) identifies the write/DFU parser as the one realistic software
attack surface — and finding a bug there means sending **deliberately
malformed** messages, which is precisely the category most likely to corrupt
state. The interesting security question and the bricking risk are the same
activity.

If that road is ever taken:

- **Use a sacrificial unit**, not a daily driver. A parts-only EP-133 is the
  correct test bench.
- **Fuzz reads before writes.** Malformed *read* requests exercise the same
  parser with far less consequence, and most parser bugs surface there first.
  That is the shape the existing [read path audit](read-path-audit.md) already took.
- **Keep the recovery image staged.** A known-good signed `.tfw` plus the
  official tool is a confirmed escape hatch, conditional on the bootloader still
  running.
- **Know the point of no return.** The moment an operation would write internal
  flash outside the app slot, or touch eFuses, stop. That is the boundary
  between a recoverable experiment and a dead device.

## Bottom line

The device is unusually forgiving on the axis that matters for a *data*
companion app: samples and projects live on rewritable storage, and an official
signed image is always a way back. It is unforgiving exactly where this tooling
has no business going — the signed app slot, the plaintext flash region, and the
OTP fuses.

The read-only design respects that line by construction. One rule keeps it safe
through any future extension: **writes may touch sample data and nothing else,
and the code that could touch anything else should not exist in the build.**
