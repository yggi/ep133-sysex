---
title: Documentation map
summary: Entry point for the EP-133 K.O. II protocol reference, firmware analysis and safety policy.
tags: [index]
updated: 2026-08-31
---

# Documentation

Two bodies of work, one library.

The **protocol reference** describes the MIDI System Exclusive interface of the
Teenage Engineering EP-133 K.O. II, as implemented by `@yggi/ep133-sysex`. The
**firmware analysis** describes the hardware underneath it and the `.tfw` update
container, and establishes why the library stops where it does.

Conventions used throughout — confidence markers, frontmatter, wikilinks — are
in [[conventions]].

## Protocol reference

| Page | Covers |
|---|---|
| [[protocol-overview]] | What the protocol is, corrections to the published record, capture provenance |
| [[transport]] | Web MIDI, origin requirements, delivery characteristics, latency |
| [[framing]] | The SysEx frame and the 12-bit request id |
| [[payload-encoding]] | The 7-bit codec, the status byte, the paging model |
| [[commands]] | Command surface, every implemented operation, status codes |
| [[address-space]] | Slots, filesystem nodes, pad numbering |
| [[metadata-schemas]] | Slot and pad JSON schemas, write semantics |
| [[audio-format]] | Sample rate, format, frame arithmetic |

## Firmware and hardware

| Page | Covers |
|---|---|
| [[firmware-overview]] | Subject files, what was derived and how |
| [[hardware]] | PSoC 63 main processor, board parts, peripheral map |
| [[tfw-container]] | The `.tfw` byte map, MCUboot header, TLV trailer, TE wrapper |
| [[cryptography]] | Signing and image encryption, and why DFU is closed |
| [[unencrypted-section]] | The 86 KB plaintext Thumb-2 blob and its filter tables |
| [[read-path-audit]] | Boundary analysis of the read-only SysEx surface |
| [[threat-model]] | How closed the device is, ranked by realism |
| [[bricking-and-guardrails]] | Failure modes and the guardrails any write tier needs |
| [[version-matrix]] | Everything that differs between OS 2.0.5 and OS 2.5.1 |

## Project

| Page | Covers |
|---|---|
| [[implementation-map]] | Which source file implements which section |
| [[open-questions]] | Every unresolved item, with what would settle it |
| [Safety policy](../SAFETY.md) | Capability tiers and the rules behind them |
| [Acknowledgments](../ACKNOWLEDGMENTS.md) | The prior work this stands on |
| [Trace archive](../traces/README.md) | First-party hardware captures behind the fixtures |

## Reading paths

**Writing a client.** [[framing]] → [[payload-encoding]] → [[commands]] → [[address-space]]. The
paging model in [[payload-encoding]] is the one part that cannot be skipped: naive
enumeration silently under-reports.

**Auditing the library.** [[protocol-overview]] for provenance, then
[[implementation-map]] to reach the code, then [[read-path-audit]] for what the firmware
does and does not bounds-check.

**Deciding whether to add writes.** [Safety policy](../SAFETY.md) →
[[bricking-and-guardrails]] → [[threat-model]]. In that order.

**Porting to a new firmware version.** [[version-matrix]] first.
