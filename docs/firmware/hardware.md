---
title: Hardware architecture
summary: The PSoC 63 main processor, the rest of the board, and the peripheral blocks the firmware addresses.
tags: [firmware, hardware]
updated: 2026-08-31
---

# Hardware architecture

## Main processor

**Infineon CY8C6347BZI-BLD54** — PSoC 63 with Bluetooth LE. **[verified /
borrowed]**

The part number comes from Tina Lakinger's 2024 teardown **[borrowed]**. The
firmware confirms the family independently: every peripheral base address in the
unencrypted code section lands on the PSoC 6 memory map, and nothing else does
**[verified]**. The literal-pool evidence is in [the literal-pool clusters](unencrypted-section.md#where-it-thinks-it-lives).

| | |
|---|---|
| CPU 0 | Arm Cortex-M4F @ 150 MHz |
| CPU 1 | Arm Cortex-M0+ @ 100 MHz |
| Flash | 1 MB, mapped at `0x1000_0000` |
| SRAM | 288 KB, mapped at `0x0800_0000` |
| DMA | 2 × DataWire, 16 channels each |
| Radio | BLE 5.0, 2.4 GHz transceiver |
| Package | 124-VFBGA |

**The radio is real and idle.** BLE 5.0 silicon is on the board and no shipped
feature uses it. Nothing in the plaintext code section confirms or contradicts
future use, because a BLE stack would live in the encrypted image.

**The M0+ exists.** On PSoC 6 the M0+ conventionally runs the boot path and the
radio controller while the M4F runs the application. A dual-core split is the
natural explanation for the update file carrying two independent sections
([the byte map](tfw-container.md#byte-map)), but the mapping is not proven **[inferred]**.

## The rest of the board

**[borrowed]** One PCBA, no daughterboards.

| Function | Part | Note |
|---|---|---|
| Codec / speaker driver | Cirrus Logic **CS42L52** | Discontinued; drives the speaker directly off battery |
| Sample storage | Winbond **W25Q512JV** | 512 **Mbit** SPI NOR = **64 MB** |
| Pads | Pressure-sensitive film | Analog, read through the PSoC's SAR |

## Storage

The 128 MB SKU swaps the Winbond part for a larger one. The swap is not purely
mechanical — firmware has to agree about the geometry — which is consistent with
the device reporting capacity rather than probing for it.

**This explains the shape of the protocol's address space.** The `/sounds` node
tree paged over SysEx is a filesystem on the *external* SPI NOR, not on the
MCU's 1 MB internal flash. That is why slot ids are sparse and banked
([slot ids](../protocol/address-space.md#slots)), and why 340 samples occupy 40.12 MB while the entire firmware is
under half a megabyte **[inferred]**.

It also draws the line that matters for safety: the SPI NOR is rewritable and
recoverable, internal flash is not. See [the failure-mode ranking](bricking-and-guardrails.md#failure-modes).

## Peripheral blocks the firmware touches

**[verified]** Base addresses recovered from 4-byte-aligned constants in the
plaintext code section, matched against the PSoC 6 map:

| Address | Block | Plausible use here |
|---|---|---|
| `0x4010_0000`, `0x4011_0000` | CRYPTO | Signature check on update |
| `0x4026_0000` | SRSS | Clocks, power modes, reset |
| `0x4027_0000` | BACKUP | RTC / retained state |
| `0x4028_0000` | DW0 | DMA — almost certainly the audio path |
| `0x4032_0000` | SMARTIO | Pin-level glue |
| `0x4038_0000`, `0x4039_0000` | TCPWM0/1 | Timers; sequencer clock, sync jack |
| `0x4061_0000` … `0x4069_0000` | SCB0 … SCB8 | I²C/SPI/UART — codec control, SPI NOR, MIDI |
| `0x411D_0000` | PASS / SAR ADC | Pad pressure, knobs, input jack level |

The run of **nine consecutive SCB bases at 0x10000 stride** is the strongest
single fingerprint in the file. That layout is specific to PSoC 6.
