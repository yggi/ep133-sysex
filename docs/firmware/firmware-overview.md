---
title: Firmware analysis overview
summary: The subject files, what the analysis established, and the legal footing it rests on.
tags: [firmware, index]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Firmware analysis overview

Companion to the [protocol reference](../protocol/protocol-overview.md). Where that describes what the device says
on the wire, this describes what is running underneath and what ships in an
update file.

## Subject

| | |
|---|---|
| Files | `ep-133_firmware_2_5_1.tfw`, `ep-133_firmware_2_0_5.tfw` |
| Size | 479,768 bytes (`0x75218`) / 488,584 bytes (`0x77488`) |
| SHA-256 (2.5.1) | `94241d87078b6de0404c61d941f9f2214cabe4195d7d89a5a62e83910915b67d` |
| SHA-256 (2.0.5) | `ebe513ce04625d199357403a5e0dfd443fae400df56263c3fa92087f69cebf43` |
| Declared versions | 2.5.1 build 0 / 2.0.5 build 0 |
| Cross-check | 2.5.1 matches the OS 2.5.1 / bootloader 1000.0.10 unit in [the capture provenance](../protocol/protocol-overview.md#capture-provenance) |
| Date of analysis | 2026-08-30 |

Two versions were enough. The diff between them resolves the container wrapper
([the wrapper diff](tfw-container.md#the-te-wrapper)), characterises the [crypto](cryptography.md), and establishes the nature of the
[plaintext section](unencrypted-section.md).

## No protection measure was circumvented

Every finding derives from the plaintext regions of firmware files Teenage
Engineering distributes openly for updates, and from the *public* structure of
the signing and encryption scheme — MCUboot's documented format.

The encrypted image body is never decrypted. The [signing and encryption](cryptography.md) page
shows why it cannot be, from the files alone, and it was not attempted. This is
analysis of what ships in the clear, not defeat of what ships sealed.

## What the analysis establishes

| Finding | Page |
|---|---|
| The main processor is an Infineon PSoC 63, confirmed independently by the firmware's own peripheral map | [Hardware architecture](hardware.md) |
| `.tfw` is an MCUboot image inside a 128-byte TE wrapper, fully mapped | [The .tfw container](tfw-container.md) |
| Images are ECDSA-P256 signed and AES-256 encrypted under a key sealed to the device | [Image signing and encryption](cryptography.md) |
| 86 KB ships unencrypted: a stripped DSP blob whose data tail is a filter coefficient sweep, retuned between versions | [The unencrypted section](unencrypted-section.md) |
| The read-only SysEx surface is properly bounds-checked, with one documented exception in the audio path | [Read path boundary audit](read-path-audit.md) |
| The device is closed through the crypto and open only through avenues this project will not take | [How closed the device is](threat-model.md) |
| Sample storage is recoverable; internal flash is where bricking lives | [Failure modes and write-tier guardrails](bricking-and-guardrails.md) |
| Everything that differs between 2.0.5 and 2.5.1 | [Version matrix — 2.0.5 vs 2.5.1](version-matrix.md) |

## Consequences for the library

**Nothing changes in the read path.** None of this touches the SysEx surface the
library uses.

**DFU stays out, on firmer ground.** "Forbidden" was a policy choice. It is now
also a fact: nothing this project could build would be accepted by the
bootloader. See [why DFU is closed](cryptography.md#why-dfu-is-closed).

**Version identification is free.** The header layout in [the MCUboot header](tfw-container.md#mcuboot-header) lets
any `.tfw` be identified offline at fixed offsets, which is what a "this capture
was taken on 2.5.1, your device reports 2.4.x" warning needs.

**The 2.5.1 metadata change has an explanation.** The `sample.start` /
`sample.end` fields found on hardware and documented in no published source are
consistent with 2.5 being the release that also made the device a
class-compliant USB audio endpoint. Both point at the sample engine being
reworked in that version. **[inferred]**

**Downgrade is a supported escape hatch.** No rollback counter is present
([rollback is unenforced](threat-model.md#rollback-is-unenforced)), and a 2.5.1 → 2.0.5 downgrade with an official signed
image completes cleanly. An official image is always a way back — the single
most important fact for anyone experimenting on this device.

## Attribution

Hardware part identification comes from Tina Lakinger's teardown, *Hasty
Teardown of the Teenage Engineering KO-II EP-133 Sampler Composer* (Medium,
October 2024). Everything in the [container map](tfw-container.md) and the [plaintext section](unencrypted-section.md) is
derived from the firmware files directly.

MCUboot is an Apache-2.0 project of the Linaro Trusted Firmware community; the
header layout, TLV tags and magic values referenced here are from its public
format definition.
