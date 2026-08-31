---
title: The unencrypted section
summary: 86 KB of plaintext Thumb-2 at 0x60080 — a stripped DSP blob whose data tail is a filter coefficient sweep, retuned between firmware versions.
tags: [firmware, reverse-engineering]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# The unencrypted section

86,424 bytes at `0x60080` that the MCUboot header does not cover and the
encryption does not touch. It is the only part of the image that can be read,
and the only part that changes size between versions.

## It is Arm Thumb-2

**[verified]** The first bytes disassemble as textbook CMSIS intrinsics:

```
060080  0230    adds r0, #2         ┐
060082  8008    lsrs r0, r0, #2     │ cycle-delay loop
060084  03d0    beq  0x6008e        │
060086  0130    adds r0, #1         │
060088  0238    subs r0, #2         │
06008a  fcd1    bne  0x60086        ┘
060090  7047    bx   lr
060092  eff31080 mrs r0, primask    ┐ __get_PRIMASK
060096  72b6    cpsid i             │ __disable_irq
060098  7047    bx   lr             │
06009a  80f31088 msr primask, r0    ┘ __set_PRIMASK
06009e  7047    bx   lr
```

`MRS`/`MSR PRIMASK` is Cortex-M specific. Linear-sweep decode density stays at
0.7–1.0 from `0x60080` to about `0x71000`, then falls to zero — code, then data.

## Where it thinks it lives

**[verified]** PC-relative literal loads resolve to two clusters, the wrong way
round for most microcontrollers and exactly right for PSoC 6:

| Cluster | Region | PSoC 6 base |
|---|---|---|
| `0x0800_4720` … `0x0800_BE50` | **SRAM** | `0x0800_0000`, 288 KB |
| `0x100E_0020` … `0x100F_xxxx` | **flash** | `0x1000_0000`, 1 MB |

The flash references sit in the **top 128 KB of the 1 MB part**. On an STM32,
`0x0800_xxxx` would be flash and `0x2000_0000` would be RAM; there are no
`0x2000_0000` literal-pool references at all. This is the independent
confirmation of the part family in [the main processor](hardware.md#main-processor).

## What it is

**[inferred]** **Not a standalone bootable image.** No Cortex-M vector table is
present — a scan for a stack pointer in SRAM range followed by handler addresses
in flash range with bit 0 set finds none. It is a section that gets placed
somewhere, best read as a component living at the **top of internal flash**,
outside the MCUboot-managed slot, shipped in the clear because it is not what
the signing scheme protects.

The two-version diff narrows it further:

| | 2.0.5 | 2.5.1 |
|---|---|---|
| Section total | 95,240 B | 86,424 B |
| Function prologues (`push {…,lr}`) | ~236 | ~242 |
| First 2,660 bytes | **byte-identical** | **byte-identical** |
| Common suffix | none | none |

The function count barely moves while the section shrinks by 8,816 bytes, and
the shared 2,660-byte preamble means both builds start with the same code. So
the size delta is not new code — it is **data tables changing size**, with the
code around them shifting to follow.

That is the profile of a **DSP support blob with tuning tables**, not a
bootloader and not a calibration region — calibration would be per-unit, not
shipped identically in a firmware file. There are no strings and no symbol
table: a stripped signal-processing library, compiled position-dependently for
the top of flash.

## The data tail is a filter coefficient sweep

**[verified]** The tabular region resolves cleanly. Records are **32 bytes,
sixteen `int16` each**, and the largest contiguous run in 2.5.1 is **91 rows**
ending at the section's end (`0x14638`–`0x15198` in blob-relative terms).

A mid-row, read as Q14:

```
raw    461  223  -3358  8118  22369  7958  -3361  247  451   (cols 4..12)
Q14   0.028 0.014 -0.205 0.495 1.365  0.486 -0.205 0.015 0.028
```

Across the 91 rows, **nine central columns move monotonically** while the outer
columns hold or trim slowly:

```
col 4:    461 →  866   ▁▃▅▇   col  9:  1526 → 7958   ▁▃▅▇
col 5:  -1225 →  223          col 10: -3363 →-2571
col 6:  -3358 →-1887          col 11:   247 →  900
col 7:   8118 →15340          col 12:    35 →  451
col 8:  20046 →22369   (a1)
```

A single parameter sweeping nine coupled coefficients monotonically, in Q14,
with one coefficient sitting around 1.3–1.4 — the classic biquad `a1` for a
low-ish resonant pole. This is a **filter-coefficient table indexed by cutoff**,
almost certainly the bank behind the X/Y filter knobs.

Two interleaved tables sit ~`0x2000` apart, the same marker value recurring at
`0x131xx` and `0x151xx`, consistent with a **stereo pair or a two-stage
cascade**.

### The filter was retuned between versions

**[verified]** The tables are **completely different between 2.0.5 and 2.5.1** —
zero rows in common — even though the surrounding code is largely shared.
Between those releases the filter was retuned.

That is a checkable claim, and unusually so for a firmware-diff finding: anyone
with both firmwares on hardware can A/B the X/Y filter sweep by ear or by
capture. It also establishes that these tables are *content*, not scratch — they
are the point of the section.

## What remains open

The exact Direct-Form layout — which column is `b0` versus `a2` — and the second
table's role. Both fall out of a short on-hardware correlation. See
[open questions](../open-questions.md#firmware).
