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

Conventions used throughout — confidence markers, frontmatter, link style — are
in [Conventions](conventions.md).

## Protocol reference

| Page | Covers |
|---|---|
| [Protocol overview](protocol/protocol-overview.md) | What the protocol is, corrections to the published record, capture provenance |
| [Transport and host layer](protocol/transport.md) | Web MIDI, origin requirements, delivery characteristics, latency |
| [Framing and request ids](protocol/framing.md) | The SysEx frame and the 12-bit request id |
| [Payload encoding](protocol/payload-encoding.md) | The 7-bit codec, the status byte, the paging model |
| [Commands](protocol/commands.md) | Command surface, every implemented operation, status codes |
| [Address space](protocol/address-space.md) | Slots, filesystem nodes, pad numbering |
| [Metadata schemas](protocol/metadata-schemas.md) | Slot and pad JSON schemas, write semantics |
| [Audio format](protocol/audio-format.md) | Sample rate, format, frame arithmetic |

## Firmware and hardware

| Page | Covers |
|---|---|
| [Firmware analysis overview](firmware/firmware-overview.md) | Subject files, what was derived and how |
| [Hardware architecture](firmware/hardware.md) | PSoC 63 main processor, board parts, peripheral map |
| [The .tfw container](firmware/tfw-container.md) | The `.tfw` byte map, MCUboot header, TLV trailer, TE wrapper |
| [Image signing and encryption](firmware/cryptography.md) | Signing and image encryption, and why DFU is closed |
| [The unencrypted section](firmware/unencrypted-section.md) | The 86 KB plaintext Thumb-2 blob and its filter tables |
| [Read path boundary audit](firmware/read-path-audit.md) | Boundary analysis of the read-only SysEx surface |
| [How closed the device is](firmware/threat-model.md) | How closed the device is, ranked by realism |
| [Failure modes and write-tier guardrails](firmware/bricking-and-guardrails.md) | Failure modes and the guardrails any write tier needs |
| [Version matrix — 2.0.5 vs 2.5.1](firmware/version-matrix.md) | Everything that differs between OS 2.0.5 and OS 2.5.1 |

## Project

| Page | Covers |
|---|---|
| [Implementation map](implementation-map.md) | Which source file implements which section |
| [Open questions](open-questions.md) | Every unresolved item, with what would settle it |
| [Safety policy](../SAFETY.md) | Capability tiers and the rules behind them |
| [Acknowledgments](../ACKNOWLEDGMENTS.md) | The prior work this stands on |
| [Trace archive](../traces/README.md) | First-party hardware captures behind the fixtures |

## Reading paths

**Writing a client.** [Framing and request ids](protocol/framing.md) → [Payload encoding](protocol/payload-encoding.md) → [Commands](protocol/commands.md) →
[Address space](protocol/address-space.md). The paging model in [Payload encoding](protocol/payload-encoding.md) is the one part that cannot
be skipped: naive enumeration silently under-reports.

**Auditing the library.** [Protocol overview](protocol/protocol-overview.md) for provenance, then
[Implementation map](implementation-map.md) to reach the code, then [Read path boundary audit](firmware/read-path-audit.md) for what the
firmware does and does not bounds-check.

**Deciding whether to add writes.** [Safety policy](../SAFETY.md) →
[Failure modes and write-tier guardrails](firmware/bricking-and-guardrails.md) → [How closed the device is](firmware/threat-model.md). In that
order.

**Porting to a new firmware version.** [Version matrix — 2.0.5 vs 2.5.1](firmware/version-matrix.md) first.
