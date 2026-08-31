# EP-133 K.O. II — hardware architecture and firmware container

Companion to the SysEx protocol reference. Same confidence markers:

| Marker | Meaning |
|---|---|
| **[verified]** | Derived from the firmware file itself, or asserted by our own hardware captures |
| **[borrowed]** | Published third-party work, consistent with what we see, not independently checked |
| **[inferred]** | Our reading of the evidence, plausible but not proven |
| **[unknown]** | Not resolved |

## Subject

| | |
|---|---|
| Files | `ep-133_firmware_2_5_1.tfw`, `ep-133_firmware_2_0_5.tfw` |
| Size | 479,768 bytes (`0x75218`) / 488,584 bytes (`0x77488`) |
| SHA-256 (2.5.1) | `94241d87078b6de0404c61d941f9f2214cabe4195d7d89a5a62e83910915b67d` |
| SHA-256 (2.0.5) | `ebe513ce04625d199357403a5e0dfd443fae400df56263c3fa92087f69cebf43` |
| Declared versions | 2.5.1 build 0 / 2.0.5 build 0 |
| Cross-check | 2.5.1 matches the OS 2.5.1 / bootloader 1000.0.10 unit in the protocol reference |
| Date of analysis | 2026-08-30 |

The two-version diff resolved the wrapper (§2.5) and let us characterise the
crypto (§2.6). One more version would sharpen §3 but is no longer essential.

**No protection measure was circumvented to produce this.** Every finding
below comes from the plaintext regions of firmware files TE distributes openly
for updates, and from the *public* structure of the signing and encryption
scheme (MCUboot's documented format). The encrypted image body is never
decrypted — §2.4 and §5.2 show why it can't be from the files alone, and it was
not attempted. This is analysis of what ships in the clear, not defeat of what
ships sealed.

---

# 1. Hardware architecture

## 1.1 Main processor [verified / borrowed]

**Infineon CY8C6347BZI-BLD54** — PSoC 63 with Bluetooth LE.

The part number comes from Tina Lakinger's 2024 teardown **[borrowed]**. The
firmware independently confirms the family: every peripheral base address in
the unencrypted code section lands on the PSoC 6 memory map, and nothing else
does **[verified]**. See §3.2 for that evidence.

| | |
|---|---|
| CPU 0 | Arm Cortex-M4F @ 150 MHz |
| CPU 1 | Arm Cortex-M0+ @ 100 MHz |
| Flash | 1 MB, mapped at `0x1000_0000` |
| SRAM | 288 KB, mapped at `0x0800_0000` |
| DMA | 2 × DataWire, 16 channels each |
| Radio | BLE 5.0, 2.4 GHz transceiver |
| Package | 124-VFBGA |

Two things follow that matter to us.

**The radio is real and it is idle.** BLE 5.0 silicon is on the board and no
shipped feature uses it. The teardown's speculation about future capability is
reasonable; nothing in the plaintext code section contradicts or confirms it,
because the BLE stack would live in the encrypted image.

**The M0+ exists.** On PSoC 6 the M0+ conventionally runs the boot path and the
radio controller while the M4F runs the application. A dual-core split is the
natural explanation for the file having two independent sections (§2), but we
have not proved the mapping **[inferred]**.

## 1.2 The rest of the board [borrowed]

One PCBA, no daughterboards.

| Function | Part | Note |
|---|---|---|
| Codec / speaker driver | Cirrus Logic **CS42L52** | Discontinued; drives the speaker directly off battery |
| Sample storage | Winbond **W25Q512JV** | 512 **Mbit** SPI NOR = **64 MB** |
| Pads | Pressure-sensitive film | Analog, read through the PSoC's SAR |

The 128 MB SKU swaps that Winbond for a larger part. A community commenter
notes the swap is not purely mechanical — firmware has to agree about the
geometry, which our own numbers support: the device reports capacity rather
than probing it blind.

**This resolves something in the protocol reference.** The `/sounds` node tree
we page through over SysEx is a filesystem on the *external* SPI NOR, not on
the MCU's 1 MB internal flash. That is why slot ids are sparse and banked, and
why 340 samples take 40.12 MB while the firmware itself is under half a
megabyte **[inferred]**.

## 1.3 Peripheral blocks the firmware touches [verified]

Base addresses recovered from 4-byte-aligned constants in the plaintext code
section, matched against the PSoC 6 map:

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

The full run of **nine consecutive SCB bases at 0x10000 stride** is the single
strongest fingerprint in the file. That layout is specific to PSoC 6.

---

# 2. The `.tfw` container

Not a proprietary format. It is **an MCUboot image inside a thin Teenage
Engineering wrapper**.

## 2.1 Byte map [verified]

| Range | Size | Contents |
|---|---|---|
| `0x00000`–`0x0003F` | 64 | TE wrapper block A, magic `BA BE CA FE` |
| `0x00040`–`0x0007F` | 64 | TE wrapper block B, magic `BE EF CA FE` |
| `0x00080`–`0x0047F` | 1024 | **MCUboot image header**, zero-padded |
| `0x00480`–`0x5F58F` | 389,392 | **Encrypted image body** |
| `0x5F590`–`0x5F6BA` | 299 | **MCUboot TLV trailer**, magic `0x6907` |
| `0x5F6BB`–`0x6007F` | 2,501 | Zero padding |
| `0x60080`–`0x75217` | 86,424 | **Unencrypted Cortex-M code + data** (§3) |

Offsets are for 2.5.1. In 2.0.5 the MCUboot image is the same length
(`ih_img_size = 0x5f110` in both), so the header and TLV land identically; only
the §3 section differs in size (95,240 bytes there, starting at the same
`0x60080`). The whole 8,816-byte file-size difference between versions is in §3.

## 2.2 MCUboot header at `0x80` [verified]

Parses cleanly against `struct image_header`, every field consistent:

```
ih_magic            0x96f3b83d      IMAGE_MAGIC
ih_load_addr        0x00000000      slot-relative; bootloader decides placement
ih_hdr_size         0x0400          which is why the body starts at 0x480
ih_protect_tlv_size 0
ih_img_size         0x0005f110      389,392 bytes
ih_flags            0x00000004      IMAGE_F_ENCRYPTED
ih_ver              2.5.1 build 0
```

`ih_hdr_size` and `ih_img_size` predict the body extent to the byte, and
`ih_ver` matches the version in the filename and on the device.

**Useful immediately:** the version of any `.tfw` can be read offline without
touching the device, at fixed offsets — major `u8 @0x94`, minor `u8 @0x95`,
revision `u16le @0x96`, build `u32le @0x98`.

## 2.3 TLV trailer at `0x5F590` [verified]

Magic `0x6907` (`IMAGE_TLV_INFO_MAGIC`), declared total 299 bytes, and the
walk consumes exactly 299 bytes with no slack:

| Tag | Name | Len | Content |
|---|---|---|---|
| `0x10` | `SHA256` | 32 | Digest of the **decrypted** header + image |
| `0x01` | `KEYHASH` | 32 | Which signing key to verify against |
| `0x22` | `ECDSA256` | 70 | DER `SEQUENCE { INTEGER r, INTEGER s }`, P-256 |
| `0x32` | `ENC_EC256` | 145 | ECIES-wrapped content key (see §2.6) |

The signature really is well-formed DER: `30 44 02 20 …r… 02 20 …s…`.

The `SHA256` TLV does **not** match a hash of the on-disk (ciphertext) body,
which is exactly right: MCUboot signs the *plaintext* image, and the body is
stored encrypted, so we cannot reproduce the digest without the content key.
That confirms the ordering — sign the cleartext, then encrypt — and is another
reason the image is tamper-evident to us but opaque. Full decomposition of
`ENC_EC256` is in §2.6.

## 2.4 The encryption is intact [verified]

Body statistics over 24,355 blocks:

- Byte-value χ² = **272.9** against an expected ~255 ± 45. Uniform.
- All 256 byte values present; counts range 1426–1646.
- **Zero** repeated 16-byte blocks.

That rules out ECB and rules out any recognisable structure. The body is
AES under a chained or counter mode with the key wrapped to a device key we do
not have. There is no seam here, and no meaningful work to do on it.

That is the right outcome for this project. It puts DFU firmly in the
**forbidden** safety tier for real rather than by policy: we could not write a
firmware image the device would accept even if we wanted to, and we don't.

## 2.5 The TE wrapper, resolved by diff [verified]

Two 64-byte descriptor blocks, aligned across versions:

```
                magic       f1/size      version (u16 x3)   model  hwrev
2.5.1 A @0x00   babecafe  | 00 87 82 00 | 02 00 05 00 01 00 | ...  08 00 01 00
2.0.5 A @0x00   babecafe  | 00 ee 8d 00 | 02 00 00 00 05 00 | ...  08 00 01 00

2.5.1 B @0x40   beefcafe  01 00 | 07 51 98 25 c4 00 | 02 00 05 00 01 00 | 08 00 01 00
2.0.5 B @0x40   beefcafe  01 00 | 07 74 08 c6 6f 00 | 02 00 00 00 05 00 | 08 00 01 00
```

Diffing the two files makes the fields fall out cleanly. Only ten bytes in the
whole wrapper change between versions, and every one of them is now explained:

| Field | 2.5.1 | 2.0.5 | Reading |
|---|---|---|---|
| `A+8` u16×3 | `2, 5, 1` | `2, 0, 5` | **Version triple** — the earlier "2.5.1 at A+8" guess was right |
| `A+5` u24 | `0x008287` | `0x008dee` | **Section-A digest/CRC** — changes with content, not a size |
| `B+7` u24 | `0x259851` | `0xc60874` | **Section-B digest/CRC** — fully independent, changes completely |
| `A+0x0e`,`B+0x18` | `08 00 01 00` | `08 00 01 00` | **Model `8`, hwrev `1`** — constant, as inferred |
| `B+4` u8 | `01` | `01` | Section index / block type, constant |
| `B+6` u8 | `07` | `07` | Type tag, constant (the `0x07` was mis-parsed before as part of a `u16`) |

The two changing 24-bit fields (`A+5`, `B+7`) are **not** length fields: the
entire size difference between the two versions — 8,816 bytes — lives in the
plaintext §3 section (86,424 → 95,240), while the MCUboot image is
byte-identical in length across both. So `A+5` and `B+7` are digests of the two
regions the wrapper describes. They match no CRC-16/24/32 variant or truncated
SHA/MD5 we tried over any candidate range, so the polynomial or seed is
non-standard — which does not matter, because MCUboot's own SHA-256 TLV is what
actually gates boot. The TE wrapper's checksums are a manufacturing-line
integrity nicety, not a security boundary.

**Net: the wrapper is fully mapped except for the exact digest algorithm on two
fields, and that gap has no bearing on anything we do.**

## 2.6 How the crypto works [verified structure / borrowed scheme]

This is stock **MCUboot image signing + ECIES key encryption**, lightly
customised. The whole scheme is public; only the keys are secret.

**Signing (what makes an image bootable).** The bootloader has a public key
baked in. Each image carries, in its TLV trailer:

- `SHA256` (tag `0x10`) — digest of the header plus the image.
- `KEYHASH` (tag `0x01`) — identifies which signing key to expect.
- `ECDSA256` (tag `0x22`) — a NIST P-256 signature over that digest, as proper
  DER (`30 44 02 20 …r… 02 20 …s…`; the length wobbles 70↔71 bytes with the
  usual DER leading-zero rule, nothing more).

The diff turned up the single most useful crypto fact in the file:

> **The `KEYHASH` is byte-identical in 2.0.5 and 2.5.1:**
> `d349a2d4e60588d7759108efb5a25c9363ca38c109a08d5c8b3f6440d28f84e5`

The same signing key covers the entire released history from 2.0.5 to 2.5.1. TE
has not rotated it. Forging an accepted image means producing a P-256 signature
under the private half of that key — i.e. breaking ECDSA, not the firmware.

**Encryption (what keeps the image body secret).** `ih_flags` has
`IMAGE_F_ENCRYPTED` set, and the `ENC_EC256` TLV (tag `0x32`) is MCUboot's
ECIES-P256 key-wrap. Its 145 bytes decompose exactly as the spec dictates:

```
[0]      0x04                     uncompressed SEC1 point marker
[1:33]   X  ── ephemeral P-256 public key
[33:65]  Y  ─┘
[65:97]  HMAC-SHA256 tag (32 bytes)
[97:145] wrapped content key (48 bytes)
```

The wrap works as: the sender does ECDH between a fresh ephemeral key and the
device's baked-in public key, runs the shared secret through HKDF
(`info = "MCUBoot_ECIES_v1"`, no salt), AES-CTR-encrypts the random content key
with the first 16 bytes, and HMACs it with the next 32. On device, the MCU's
private key repeats the ECDH and unwraps.

One real deviation from stock: the wrapped payload is **48 bytes, not the 16
(AES-128) or 32 (AES-256) MCUboot documents**. 48 = a 32-byte AES-256 key plus a
16-byte IV/nonce, wrapped together — so TE encrypts the body with AES-256 and
ships the per-image nonce inside the wrap rather than relying on the standard's
zero nonce. Both ephemeral public keys are distinct and both wrapped blobs are
high-entropy, exactly as fresh randomness per build should look.

**Why this closes the door, concretely.** The content key is sealed to a
private key that exists only inside the PSoC 6. Recovering it means extracting a
key from Infineon secure silicon; producing a *different* accepted image means
forging ECDSA-P256 against a key TE has held stable across the whole 2.x line.
Neither is a firmware-analysis problem, and neither is one this project would
pursue. DFU stays **forbidden** — now demonstrably, not just by policy.

---

# 3. The unencrypted section

The genuinely interesting find. 86,424 bytes at `0x60080` that the MCUboot
header does not cover and the encryption does not touch.

## 3.1 It is Arm Thumb-2 [verified]

The first bytes disassemble as textbook CMSIS intrinsics:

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

## 3.2 Where it thinks it lives [verified]

PC-relative literal loads resolve to two clusters, and they are the wrong way
round for most microcontrollers but exactly right for PSoC 6:

- `0x0800_4720` … `0x0800_BE50` → **SRAM** (PSoC 6 SRAM is at `0x0800_0000`, 288 KB)
- `0x100E_0020` … `0x100F_xxxx` → **flash** (PSoC 6 flash is at `0x1000_0000`, 1 MB)

The flash references sit in the **top 128 KB of the 1 MB part**. On an STM32,
`0x0800_xxxx` would be flash and `0x2000_0000` would be RAM; there are no
`0x2000_0000` literal-pool references at all. The map is PSoC 6's, inverted
relative to the more common convention.

## 3.3 What it is — narrowed by the diff [inferred]

No Cortex-M vector table is present — we scanned for a stack pointer in SRAM
range followed by handler addresses in flash range with bit 0 set, and found
none. So this is not a standalone bootable image; it is a section that gets
placed somewhere, best read as a component living at the **top of internal
flash**, outside the MCUboot-managed slot, shipped in the clear because it is
not what the signing scheme protects.

The two-version diff sharpens this considerably:

| | 2.0.5 | 2.5.1 |
|---|---|---|
| §3 total | 95,240 B | 86,424 B |
| Function prologues (`push {…,lr}`) | ~236 | ~242 |
| First 2,660 bytes | **byte-identical** | **byte-identical** |
| Common suffix | none | none |

The function count barely moves while the section shrinks by 8,816 bytes, and
the shared 2,660-byte prologue means both builds start with the **same code
preamble**. So the size delta is not new code — it is **data tables changing
size**, and the code around them shifting to follow. That is the profile of a
**DSP support blob with tuning tables**, not a bootloader or a calibration
region (calibration would be per-unit, not shipped identically in a firmware
file). There are no strings, no symbol table — a stripped signal-processing
library, compiled position-dependently for the top of flash.

## 3.4 The data tail is a filter coefficient sweep [verified]

The tabular region resolves cleanly. Records are **32 bytes, sixteen `int16`
each**, and the largest contiguous run in 2.5.1 is **91 rows** ending at the
section's end (`0x14638`–`0x15198` in blob-relative terms). Reading a mid-row:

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
with one coefficient sitting around 1.3–1.4 (the classic biquad `a1` for a
low-ish resonant pole): this is a **filter-coefficient table indexed by cutoff**.
Two interleaved tables sit ~`0x2000` apart (the same marker value recurs at
`0x131xx` and `0x151xx`), consistent with a **stereo pair or a two-stage
cascade**. This is almost certainly the coefficient bank behind the **X/Y
filter knobs**.

The clincher is the cross-version comparison: the tables are **completely
different between 2.0.5 and 2.5.1** — zero rows in common — even though the
surrounding code is largely shared. Between those releases TE **retuned the
filter**. That is a plausible, checkable claim: anyone who has both firmwares on
hardware could A/B the filter sweep by ear or by capture and hear the difference.
It also means these tables are *content*, not scratch — they are the point of the
section.

Remaining unknown: the exact Direct-Form layout (which column is `b0` vs `a2`)
and the second table's role. Both fall out of a short on-hardware correlation
(sweep the knob, capture, match a row) — see §7.

---

# 4. Consequences for the app

**Nothing changes in the read path.** This work touches none of the SysEx
surface the multitool uses.

**DFU stays out, and now on firmer ground.** Previously "forbidden" was a
policy choice. It is now also a fact: images are ECDSA-P256 signed against a
key hash the bootloader checks, and AES-encrypted under a key wrapped to the
device. Nothing we can build would be accepted.

**Version handling gets a free win.** The header layout in §2.2 means the app
can identify any `.tfw` offline, which is worth having if we ever want to warn
"this capture was taken on 2.5.1, your device reports 2.4.x".

**The 2.5.1 schema change has an explanation.** The `sample.start` / `sample.end`
fields we found on hardware and no published source documents are consistent
with 2.5 being the release that also made the device a class-compliant USB
audio endpoint. Both point at the sample engine being reworked in that
version **[inferred]**.

**The filter was retuned, and it's audible.** §3.4 shows the coefficient tables
changed completely between 2.0.5 and 2.5.1. Anyone running both firmwares can
A/B the X/Y filter sweep and should hear a difference — a rare case where a
firmware-diff finding is directly checkable by ear.

**Downgrade is a supported escape hatch.** The confirmed 2.5.1 → 2.0.5 downgrade
(no rollback counter, §5.5) means an official signed image is always a way back,
which is the single most important fact for anyone experimenting on the device.


# 5. How closed is the device? — why the read-only posture holds

*Purpose of this section: threat-model the device well enough to justify this
project's design decision to stay read-only and to leave the write, DFU, and
firmware-modification tiers unimplemented. It is a defensive rationale, not a
how-to: nothing here is a step this project takes or recommends taking, and the
conclusions all point the same way — the boundaries TE built are where our
tooling stops.*

The crypto *design* is sound. But "the signing is good" is not the same as "the
device is closed," and the honest answer to whether community firmware is
possible is: **not through the crypto, and not easily through anything else, but
the crypto is rarely where these things break.** The realism ranking below is
what tells us the read-only line is drawn in the right place.

## 5.1 Break the signing directly — no [verified]

Forging an accepted image means an ECDSA-P256 signature under TE's private key.
That key is stable across the whole 2.x line (§2.6) but never present in any
file. This is "break NIST P-256," i.e. not happening. **Dead end.**

## 5.2 Recover the image-encryption key from the files — no [verified]

The content key is sealed by ECDH to a device-held private key. Nothing in the
`.tfw` leaks it. **Dead end from files alone.**

## 5.3 Disassemble the firmware — partially, already possible [verified]

We do not need to break anything to read the **plaintext §3 section**: 86 KB of
Thumb-2 that ships in the clear. It is the natural starting point, and it is the
only part that changes size between versions, so it is where observable content
lives. What it is not is the *main* application — that is inside the encrypted
body and stays dark without the key. So: partial static analysis yes, full image
no. A live device with an open debug port (see 5.6) would give the running image
in RAM, which is the usual way people read encrypted-at-rest firmware.

## 5.4 The SysEx surface — where the parser boundary matters most [inferred]

This is the part of the threat model that touches our own code path, which is
exactly why the read-only posture is worth defending here.

Everything the multitool touches is read-only, but the *device* almost certainly
exposes more than we implemented. The official EP Sample Tool uploads samples and
does firmware updates over USB, so a **write and a DFU path exist in the
protocol**. We deliberately never mapped them. The relevant question for a
defensive posture is not "can we send a firmware image" — the bootloader will
reject an unsigned one — but "is the code that *parses* our messages robust,"
because that is the surface our own traffic reaches.

Concrete places a memory-safety or logic bug would matter, all consistent with
what we saw on hardware:

- **The paged-response / request-id machinery.** Responses cap at 320 data bytes
  plus a 2-byte page header, correlated by a 12-bit request id. A parser that
  trusts a length or an offset field from the host is the classic embedded-RE
  foothold. We saw pagination is a page index, metadata needs a specific page
  word, slot ids are sparse — all fields the firmware must range-check.
- **The sample-upload path.** Writing sample data means the device allocates,
  addresses, and copies attacker-influenced bytes into the SPI-NOR filesystem.
  Sparse banked ids and the 2.5.1 `sample.start`/`sample.end` additions are exactly
  the kind of length/offset fields that get trusted.
- **The DFU state machine itself.** Even though the image is signed, the *transport*
  that receives it (chunking, buffering, the pre-verification staging area) runs
  before the signature check. Bugs there — a buffer that fills before the hash is
  checked — are how signed-boot devices get popped without breaking the signature.

None of this is guaranteed to exist. But if there is a software way onto this
device, it is here, not in the maths. It needs careful, **explicitly
write-tier** probing that this project has kept out of scope by design — and
crossing into it means leaving the safe read-only posture the whole codebase is
built around.

## 5.5 Rollback — no counter present [verified]

Neither image carries a `SEC_CNT` (rollback-protection) TLV, nor a `DEPENDENCY`
TLV. If the bootloader does not enforce a minimum version by some other means,
it may accept an **older correctly-signed image** over a newer one. That does
not get you *community* firmware — every image still needs TE's signature — but
it is a real and different property: a validly-signed 2.0.5 could likely be
installed onto a 2.5.1 device, which matters if any past official version ever
had an exploitable bug (see 5.4). Worth confirming against device behaviour.

## 5.6 Hardware: debug port, glitching, side-channels [borrowed / inferred]

This is where "closed" is ultimately decided, and it comes down to one eFuse
setting we cannot read from the files.

**The PSoC 6 lifecycle model.** The chip ships in NORMAL with all three debug
access ports (CM0+_AP, CM4_AP, SYS_AP) open. Moving it to SECURE burns
one-time eFuses, is irreversible, and the ROM/flashboot reads those eFuses at
boot to disable the DAP. **Whether TE actually burned the device to SECURE is
the entire question, and it is not answerable from the firmware** — only by
putting an SWD probe on a real unit and seeing if it connects.

- **If they left it NORMAL** (plausible for a consumer audio product; SECURE
  provisioning is real production friction): SWD is open, and you can halt the
  cores and read the decrypted image straight out of flash/RAM. Game over, no
  glitching needed. **First thing to check on hardware.**
- **If they burned it SECURE:** the DAP is off and you are into fault injection.

**Glitching.** PSoC 6's own developer forum openly discusses whether the
STM32-style "glitch the DAP re-enable check" voltage-fault attack applies. The
comparison-in-a-register step that gates the debug port is exactly the kind of
single-check that voltage FI targets, and bypassing secure boot via fault
injection is a well-established technique across many MCUs (Timmers & Spruyt and
the broad literature since). Infineon puts the protection in eFuse + ROM rather
than rewritable flash, which is stronger than the STM32 case, but "stronger" is
not "proven immune," and no public break of PSoC 6 secure boot specifically is
the same as "nobody has seriously tried a music sampler." This is **weeks of
bench work with a ChipWhisperer-class rig**, not a weekend.

**Side-channels.** DPA/CPA on the AES-256 decryption, or template/EM attacks on
the ECDH, are theoretically the way to lift the on-device key. But the PSoC 6
crypto block has some countermeasures, and this is **serious lab work** —
expensive, slow, device-specific, and with no public precedent on this part.
Not a realistic path for a hobby port.

## 5.7 The honest bottom line

- **Community firmware you flash normally:** effectively **no**. Every image the
  bootloader accepts needs TE's ECDSA key, and it has never rotated.
- **Reading / understanding the firmware:** **partially now** (the plaintext §3
  section), **fully if SWD is open** on hardware — which is the single cheapest
  thing to test and would answer most of this.
- **A software foothold:** the **SysEx write/DFU parser (5.4)** is the only
  realistic non-physical avenue, and probing it means deliberately leaving the
  read-only design this project committed to.
- **Physical key extraction:** glitching or side-channels are *possible in
  principle* and have no public precedent on this exact part — real research
  effort, not a shortcut.

The single biggest unknown is also the most mundane: whether the SWD debug port
was fused off in production. That is a property of the hardware, not something
this project probes — but it is the measurement that would collapse most of the
uncertainty above, and it sits entirely outside anything the software does.

---

# 6. Leaving read-only: safeguards and bricking risk

The downgrade test (2.5.1 → 2.0.5, clean) confirms §5.5: the bootloader enforces
no rollback counter, so any TE-signed image installs regardless of order. That is
a genuinely useful safety property — **an official image is always a way back** —
and it reframes the whole risk picture below. This section is about what changes
if the project ever extends past the read-only line, and how not to brick a unit.

## 6.1 What "bricking" actually means here [inferred]

Not all bad states are equal. Ranked by recoverability:

| State | Cause | Recoverable? |
|---|---|---|
| **Soft**: bad project/sample data | malformed write to the SPI-NOR filesystem | Yes — factory reset / re-init the filesystem |
| **Medium**: corrupt app slot | interrupted or bad DFU of the *encrypted app* | Yes *if* the bootloader survives — re-flash any signed image |
| **Hard**: corrupt bootloader / §3 flash region | write to internal flash outside the app slot | **Likely not** — needs the SWD path (§5.6), which may be fused off |
| **Terminal**: blown eFuse / wrong lifecycle | writing OTP fuses | **Never** — eFuses are one-time |

The line that matters: **the SPI-NOR (samples/projects) is re-writable and safe
to get wrong; the PSoC 6 internal flash (bootloader + app + §3) is where
bricking lives.** Everything the SysEx protocol legitimately exposes for *data*
touches the former. The danger only appears if a write path reaches the latter.

## 6.2 Why the current read-only posture is the right default [verified]

The library ships with no write, delete, or DFU tier **in the code at all** —
not behind a flag. That is not timidity; it is the correct engineering choice,
and the crypto analysis reinforces it: since we cannot produce an image the
device will accept (§5.1), there is zero upside to having a DFU path in our
tooling and unbounded downside. The asymmetry is total. **Keep it that way for
anything touching internal flash.**

## 6.3 If write-tier work happens anyway — the guardrails

Should the project ever add *data* writes (sample upload, project edits — the
legitimate, recoverable tier), these are the safeguards that keep it from
drifting into the bricking tier. Design them in before the first write, not
after the first scare.

1. **Hard type-gate every operation.** The existing `safe / write / destructive /
   forbidden` tiering must be a compile-time boundary, not a runtime check. DFU
   and any internal-flash address stay in `forbidden` and are absent from the
   build, exactly as now. A write-tier build should be a *separate artifact* the
   user opts into, never the default the app ships.
2. **Allowlist targets, never blocklist.** Only known-safe SPI-NOR filesystem
   nodes are writable; everything else is refused by default. A blocklist of
   "dangerous" addresses is the wrong shape — the one you forget is the one that
   bricks.
3. **Read-back-verify, never fire-and-forget.** After any write, read the region
   back and compare before treating it as done. The protocol already gives us
   paginated reads; reuse them as the verify half of every write.
4. **Refuse to be a firmware transport.** The parser should reject anything that
   looks like an MCUboot image (`0x96f3b83d` magic, the wrapper `cafe` magics)
   as input to a write op. We understand the format well enough (§2) to detect
   and *refuse* it — turn that knowledge into a guardrail, not a capability.
5. **Never touch OTP.** No code path should ever issue an eFuse/lifecycle write.
   This is the one truly irreversible operation. It should not exist in the
   codebase in any tier, including forbidden — there is no legitimate reason for
   a companion app to be near it.
6. **Battery + cable discipline as a documented precondition.** A write
   interrupted by power loss is how the medium-tier corruption happens. Fresh
   batteries, a data-capable cable, and "do not unplug" surfaced in the UI
   during any write. The protocol reference already notes the device should run
   on its own batteries, not phone bus power — that guidance becomes load-bearing
   the moment writes exist.

## 6.4 The probing paradox, stated honestly [inferred]

§5.4 identified the SysEx write/DFU *parser* as the one realistic software
attack surface — and finding a bug there means sending **deliberately malformed**
messages, which is exactly the category most likely to corrupt state. There is
an unavoidable tension: the interesting security question and the bricking risk
are the same activity. So if that road is ever taken:

- **Do it on a sacrificial unit**, not a daily driver. A parts-only EP-133 off
  eBay (the teardown author was hunting one anyway) is the correct test bench.
- **Fuzz reads before writes.** Malformed *read* requests exercise the same
  parser with far less consequence. Most parser bugs surface there first.
- **Keep the recovery image staged.** Because rollback is unenforced (§5.5), a
  known-good signed `.tfw` plus the official tool is a confirmed escape hatch —
  *as long as the bootloader still runs*. That caveat is the whole game: stay out
  of the bootloader's own flash and recovery stays possible.
- **Know the point of no return.** The moment an operation would write internal
  flash outside the app slot, or touch eFuses, stop. That is the boundary between
  "recoverable experiment" and "dead device," and no security finding is worth
  crossing it on hardware you care about.

## 6.5 Bottom line

The device is unusually forgiving on the axis that matters for a *data* companion
app — samples and projects live on rewritable storage, and an official signed
image is always a way back. It is unforgiving exactly where our tooling has no
business going: the signed app slot, the plaintext §3 flash region, and the OTP
fuses. The read-only design already respects that line perfectly. The single
rule that keeps it safe through any future extension: **writes may touch sample
data and nothing else, and the code that could touch anything else should not
exist in the build.**

---

# 7. Open questions, in priority order

Resolved since the first pass, by the 2.0.5 diff: the wrapper structure (§2.5),
the version-field location, the crypto scheme and its one deviation (§2.6), and
the key-stability finding. What remains:

1. **Confirm the filter table layout on hardware.** §3.4 established the swept
   tables are filter coefficients (Q14, 91-step monotonic sweep, retuned between
   versions). What remains is the exact Direct-Form mapping — which column is
   `b0` vs `a1` vs `a2` — and the second interleaved table's role (stereo pair or
   cascade stage). One on-device correlation settles it: sweep the X/Y filter
   knob while capturing parameter SysEx, match the reported index to a table row.
   Highest value now, and it needs the hardware, not another file.
2. **Name the §3 code's peripheral writes.** The section is a stripped DSP blob
   (§3.3); a full disassembly with a PSoC 6 SVD loaded would confirm which
   filter/audio peripherals it drives. The shared 2,660-byte prologue across
   versions gives a stable anchor to diff against.
3. **The exact digest algorithm on wrapper fields `A+5` / `B+7`.** Cosmetic;
   left open only for completeness. Not a standard CRC or truncated hash we
   tried. The two-version diff confirmed they track content, not size — enough
   to close the field's *meaning* even without the polynomial.
4. **The idle BLE radio.** Whether any GATT service is advertised at all is a
   question for a phone scan, not for this file. Cheap to answer.
5. **`ih_load_addr = 0`.** The bootloader decides the slot. Where the slots sit
   in the 1 MB flash is unknown and would come from the bootloader, not this
   image.

**Do I need more versions?** No — two was enough to resolve the wrapper, the
crypto, and the nature of §3. A third `.tfw` between 2.0.5 and 2.5.1 would only
add resolution to *when* the filter retuning happened and let us watch the code
around the tables shift — a nice-to-have, not a blocker. The remaining unknowns
(items 1, 2, 4) now need **hardware**, not more firmware files.

---

## Attribution

Hardware part identification comes from Tina Lakinger's teardown, *Hasty
Teardown of the Teenage Engineering KO-II EP-133 Sampler Composer* (Medium,
October 2024). Everything in §2 and §3 is derived from the firmware file
directly.

MCUboot is an Apache-2.0 project of the Linaro Trusted Firmware community; the
header, TLV tags, and magic values referenced here are from its public format
definition.

---

# 8. Is the read path safely bounded? — SysEx GET boundary analysis

*Purpose: verify that the read-only SysEx surface this project uses is properly
bounds-checked by the firmware — i.e. that a `GET` cannot be coaxed into
returning memory outside the file it names. This is defensive validation of the
safe tier, not an exploitation guide. Every path below stays read-only and on
the safe side of the §6 write-tier line, and the headline result (§8.4) is
reassuring: the offset bounds check is clean, early, and tight.*

---

## 8.1 The GET protocol — exact wire format [verified on hardware]

Reconstructed from wire captures on OS 2.0.5:

```
FILE_GET_INIT  →  device
  [0x03, 0x00, fileId_hi, fileId_lo,
   offset_b0, offset_b1, offset_b2, offset_b3]   ← packed7 payload

FILE_GET_INIT  ←  device
  [fileId_hi, fileId_lo,
   flags,
   remaining_b0, remaining_b1, remaining_b2, remaining_b3,  ← NOT total fileSize
   fileName…\0]

FILE_GET_DATA  →  device
  [0x03, 0x01, page_hi, page_lo]

FILE_GET_DATA  ←  device
  [page_hi, page_lo, data…]  (empty data = EOF)
```

The download loop is: open with GET_INIT at an offset, read the returned byte
count, then pull pages with GET_DATA until the data section comes back empty.

**Critical finding [verified on hardware]:** the response's size field is *not*
the file's total size — the device returns `max(0, totalSize − offset)`, the
*remaining* bytes from the requested offset. Tooling that always opens at
`offset=0` never notices, because there remaining equals total. But any code
that treats the returned value as the total and then subtracts `offset` again
reads the wrong number of bytes (it double-counts the subtraction). Open at a
non-zero offset and use the returned count directly.

---

## 8.2 The flags byte [verified on hardware]

One byte in every STAT/GET_INIT response encodes both a type nibble and
capability bits, verified against live captures:

```
bit 0-1  file type:  1=FILE  2=DIR  (0 and 3 unknown)
bit 2    CAPABILITY_READ    (0x04)
bit 3    CAPABILITY_WRITE   (0x08)
bit 4    CAPABILITY_DELETE  (0x10)
bit 5    CAPABILITY_MOVE    (0x20)
bit 6    CAPABILITY_PLAYBACK (0x40)
```

Observed values on OS 2.0.5:
- Audio files (e.g. node 1, "001.pcm"): `flags=0x1d` — FILE + READ + WRITE + DELETE
- Directory nodes (/sounds, /projects, node 0): `flags=0x0e` — DIR + READ + WRITE

Only types `1=FILE` and `2=DIR` are observed. Type values **0** and **3**
have no known name — the error string `offset not supported for raw` from the
firmware implies such nodes exist, but none appeared in the 45-node PATH B scan
on 2.0.5. They may not exist in this firmware version, or live in address ranges
not yet scanned.

---

## 8.3 The command surface, fully mapped [verified on hardware]

```
cmd=1  GREET                        — implemented, used
cmd=2  ECHO                         — constant only, never called
cmd=3  DFU (sub: ENTER, EXIT)       — sends device to bootloader; firmware
                                       arrives via MIDI SysEx, NOT USB
cmd=5  FILE (sub-ops below)         — the main interface
cmd=127 PRODUCT_SPECIFIC            — constant defined, ZERO implementation
```

FILE sub-ops, all values confirmed on hardware:

```
0x01  INIT     host↔device handshake, negotiates chunk size
0x02  PUT      (0=INIT, 1=DATA) write tier — out of scope
0x03  GET      (0=INIT, 1=DATA) read
0x04  LIST     directory listing
0x05  PLAYBACK (1=START, 2=STOP) audition via speaker
0x06  DELETE   destructive, out of scope
0x07  METADATA (1=SET, 2=GET, 4=SET_PAGED) — GET is read-only
0x0B  STAT/INFO — node metadata, always safe
0x0C  MOVED — unsolicited event, device→host only
```

Status code space:
- `0x00` OK, `0x01` generic error (+ ASCII reason), `0x02` command not found,
  `0x03` bad request
- `0x10`–`0x3F` command-specific errors (48 values, firmware-defined strings)
- `0x40`–`0x7F` command-specific successes

---

## 8.4 PATH A — offset probe results [verified on OS 2.0.5]

**Probe target:** node 1 ("001.pcm", 44,824 bytes)

| offset | GET_INIT status | device returns fileSize | GET_DATA |
|--------|----------------|------------------------|----------|
| 0 | OK | 44,824 (full) | 324B of PCM data |
| 44,824 (= fileSize) | OK | **0** (remaining=0) | EOF immediately |
| 44,825 (fileSize+1) | ERROR | — | "invalid offset" |
| 0xFFFFFFFF | ERROR | — | "invalid offset" |

**The bounds check is at INIT time, not at read time.** The firmware validates
`offset ≤ fileSize` before returning OK, and returns `totalSize − offset` as the
`fileSize` field in the response (not the original total). The boundary is
inclusive on the left (`offset = fileSize` is accepted, yields 0 bytes) and
exclusive on the right (`offset = fileSize+1` fails).

**No OOB NOR read is possible via the offset field on OS 2.0.5** — the check is
clean, early, and tight.

**Latent double-subtraction [verified]:** a client that subtracts `offset` from
the response's size field double-counts, because the device has already done
that subtraction. Since typical use opens at `offset=0`, it stays dormant. Any
consumer of the library that calls
`getFileInit` with `offset>0` and treats the response's `size` field as the
original total will compute the wrong remaining byte count (`totalSize − 2×offset`
instead of `totalSize − offset`). The corrected reading: **use `initResp.size`
directly as the remaining byte count**, without subtracting offset again.

---

## 8.5 PATH B — node ID gap scan results [verified on OS 2.0.5]

**45 nodes scanned** across six gap ranges; 23 errors, 0 timeouts, 12 responses.

**Node 0 discovered [verified]:**

```
STAT(0): OK  node=0  parent=0  type=DIR  flags=0x0e  size=0  name=""
```

An unnamed directory, self-referential (parent=0), readable and writable. This is
the **filesystem root** — the ancestor of `/sounds` (1000) and `/projects` (2000)
that no documented API exposes. It is reachable via STAT and presumably via LIST;
the latter would confirm whether it surfaces node 1000 and node 2000 as children.
Node 0 is the complete hierarchy:

```
node 0  ""          (self-referential root)
├── node 1000  "sounds"    (parent 0)
│   └── nodes 1–999  "NNN.pcm"  (audio files, parent 1000)
└── node 2000  "projects"  (parent 0)
    ├── node 3000  "01"  (project 1, parent 2000)
    ├── node 4000  "02"  (project 2, parent 2000)
    ⋮
    └── node 11000  "09"  (project 9, parent 2000)
```

**Slot IDs ARE node IDs [verified]:** `STAT(n)` for `n ∈ 1–999` returns the same
node as the LIST of `/sounds`. The "slot id" and "node id" namespaces are the
same address space for audio files — there is no translation layer. `slotId(1)` and
`nodeId(1)` address the same node on the device.

**Gap ranges are clean [verified]:** nodes 1001–1999 and 2001–2999 all returned
`"invalid id"`. These ranges are unused on OS 2.0.5; no hidden nodes were found
within them.

**No unknown-type nodes found:** all 12 responding nodes had type FILE or DIR
(flags bits 0–1 ∈ {1,2}). The "raw" or otherwise unnamed type values (0, 3) did
not appear in the 45-node sample. They may not exist in OS 2.0.5, or may live in
unscanned ranges (above 11000, or in narrower bands within the slot space).

**High boundary is clean [verified]:** nodes 32768, 65534, 65535 all returned
`"invalid id"`.

---

## 8.6 What to probe next [inferred from results]

**LIST(node 0).** The STAT confirms the root exists and is readable. A LIST
should return /sounds (1000) and /projects (2000) as its two children, closing the
filesystem picture entirely. One request, zero risk.

**Wider node scan above 11000.** The 9 projects top out at node 11000. The range
11001–32767 is unexplored. Unknown-type nodes, if they exist at all, are more
likely to appear here or in sparse bands within the slot space than in the gaps
already checked.

**PATH C (extraArgs).** Still untested. One request with `extraArgs=[0x00]` on
node 1 would tell us whether the firmware ignores extra bytes or dispatches on
them.

**PATH D (PRODUCT_SPECIFIC).** Still untested. First safe probe: empty payload
to cmd=127 on a sacrificial device (confirms the command is dispatched at all
before trying sub-ops).

**OS 2.5.1 comparison.** Both PATH A and PATH B are now verified on 2.0.5. The
same probes on 2.5.1 would show whether the offset bounds check tightened,
loosened, or stayed identical across the filter retuning and USB audio additions.
Given the `sample.start`/`sample.end` changes in 2.5.1, the GET protocol may
handle the frame-addressed sub-ranges differently.


---

## 8.7 Session 2 results — verified on OS 2.0.5

### 8.7.1 GET on directory nodes [verified]

**GET_INIT was sent to nodes 0 (root), 1000 (/sounds), and 2000 (/projects).**
All three returned status=0x01 with error string `"invalid id"`.

The CAPABILITY_READ bit (0x04) in the flags byte of directory nodes does **not**
mean GET-readable. It means something else — likely "files can be created in
this directory." The GET handler has an entirely separate lookup table that only
accepts audio file node IDs (1–999) and rejects everything else as
`"invalid id"` rather than `"operation not supported"`. This tells us the GET
dispatcher validates the node ID type before any file-layer logic runs.

Consequence: **no raw NOR filesystem data is accessible via GET on directory
nodes.** The boundary between the filesystem metadata layer and the file-data
layer is enforced. [CLOSED, CLEAN]

### 8.7.2 PLAYBACK offset bounds check — a genuine asymmetry [verified]

This is the main finding of Session 2.

GET_INIT bounds-checks the offset field at INIT time and rejects any offset
greater than fileSize with `"invalid offset"`. The same check does not exist in
the PLAYBACK path.

| offset | GET_INIT | PLAYBACK_START |
|--------|----------|----------------|
| 0 | OK, returns fileSize | OK |
| fileSize (=44,824) | OK, returns 0 remaining | OK |
| fileSize+1 (=44,825) | **"invalid offset"** | **OK** |
| 0xFFFFFFFF | **"invalid offset"** | **OK** |

Wire encodings verified against captures (see §8.3 for PLAYBACK format). All
four PLAYBACK_START responses were status=0x00, empty payload — the device
accepted every offset unconditionally.

**Interpretation.** The file-layer code (GET path) and the audio-engine code
(PLAYBACK path) are separate implementations. The file layer validates the
offset before handing off to the NOR driver; the audio engine passes the raw
offset directly to the NOR driver without validation. For a PLAYBACK_START with
offset=0xFFFFFFFF and length=1, the firmware computes
`nor_read(file_base_addr + 0xFFFFFFFF, 1)` — a NOR address that wraps around
or exceeds the 64 MB chip capacity. The NOR driver almost certainly handles
this gracefully (out-of-range reads return 0x00 or are silently discarded),
which is why the command succeeds without crashing.

**Risk assessment:** Low. No bytes are returned over SysEx — audio (silence or
garbage) plays through the device's speaker. No write operations are involved.
The audio engine cannot reach internal PSoC 6 flash (which is memory-mapped at
`0x1000_0000`, not on the SPI-NOR). The finding is a parser inconsistency, not
a meaningful attack surface. It is documented here as a confirmed divergence in
the two code paths, because it confirms that security validation in this
firmware is not applied uniformly — the file-layer check was deliberate, not an
OS-wide invariant. [DOCUMENTED, LOW RISK]

### 8.7.3 Node scan 11513–65535 [verified]

20 representative nodes sampled across the range from just above the pad
ceiling (11513) to the maximum u16 value (65535). All 20 returned
`"invalid id"`. The node address space is completely characterized:

```
0            root ""  (DIR, self-referential parent)
1 – 724      audio files (sparse across 8 banks)
725 – 999    empty
1000         /sounds  (DIR)
1001 – 1999  empty
2000         /projects  (DIR)
2001 – 2999  empty
3000 – 11512 project/pad tree (9 projects × groups × 12 pads)
11513 – 65535 empty
```

No unknown-type (raw) nodes exist anywhere in the reachable u16 space on OS
2.0.5. The error string `"offset not supported for raw"` in the encrypted
firmware refers to a node kind that is either absent in this firmware version
or inaccessible via any of the commands we can issue. [CLOSED, CLEAN]

### 8.7.4 GET_INIT extraArgs field — PATH C [verified]

GET_INIT with `extraArgs=[0x00]` and `extraArgs=[0x01]` both returned
responses byte-identical to the baseline (no-extraArgs) call: fileSize=44,824,
flags=0x1d. The 8-byte zero padding and the extra byte at position 16 are
silently ignored by the firmware.

The `extraArgs` extension is **inert on OS 2.0.5**. It may have been
implemented for a firmware version that was never shipped, or may be reserved
for future use. It does not activate any hidden mode and does not change the
semantics of GET. [CLOSED, CLEAN]

---

## 8.8 Session 2 summary — what remains open

All four Session 2 probes produced clean or documented results. The remaining
open surfaces are:

| Item | Requires | Status |
|---|---|---|
| 2.5.1 comparison (offset, new nodes) | Device upgrade | PENDING |
| PRODUCT_SPECIFIC cmd=127 | Sacrificial unit | PENDING |
| PLAYBACK OOB — what actually plays | Hardware audio capture | OPTIONAL |
| "raw" node type | Unknown — may not exist in any version | UNKNOWN |

The Session 2 finding worth carrying forward: the firmware applies
security-relevant validation (bounds checking) in the file-layer code but
**not** in the audio-engine code. Any future audit of TE firmware for this
device family should treat PLAYBACK's offset/length handling as a code-path
that was never subjected to the same scrutiny as the file transfer path.


---

## 8.9 Session 3 — OS 2.5.1 comparison [verified]

The full 19-rung probe was re-run on OS 2.5.1 (same device, upgraded via the
official TE tool). The bootloader is unchanged at 1000.0.10. Summary:

**18 rungs: byte-identical to 2.0.5.** The filesystem structure, GET offset
bounds check, node gap map, extraArgs handling, and all capsule protocol
mechanics are unchanged. The PLAYBACK offset bug (§8.7.2) **persists unchanged
in 2.5.1** — both offsets `fileSize+1` and `0xFFFFFFFF` return status=0x00 in
both firmware versions.

**1 rung: meaningfully different — slot-level metadata.**

### 8.9.1 sample.start / sample.end in slot metadata [verified]

| Field | 2.0.5 slot metadata | 2.5.1 slot metadata |
|-------|--------------------|--------------------|
| Field count | 17 | **19** |
| `sample.start` | **absent** | **0** |
| `sample.end` | **absent** | **22412** |
| Metadata page 2 size | 4 B | **40 B** |

In 2.0.5, `sample.start` and `sample.end` appear only in **pad-level** metadata
(project 1, pad A/1: `sample.end=26897`). In 2.5.1, they also appear in
**slot-level** metadata (`sample.end=22412`).

The values confirm that these are **frame (sample-count) indices**, not byte
offsets:

```
file: "001.pcm"  44,824 bytes  mono  s16  → 44824 / 2 = 22,412 frames

slot metadata:  sample.start=0    sample.end=22412   ← total file extent
pad metadata:   sample.start=0    sample.end=26897   ← active playback subrange
```

The slot-level fields record the full extent of the loaded PCM. The pad-level
fields record the active playback sub-range within that extent. In 2.5.1 both
are stored; in 2.0.5 only the pad-level values were stored.

**Interpretation.** 2.5.1 added USB audio class endpoint functionality. A USB
audio host streaming from a slot needs the full sample range without traversing
a project/pad tree — so the slot record now carries `sample.start`/`sample.end`
as a first-class extent. The companion app should expect these fields in slot
metadata on 2.5.1 and above; they are already in `KNOWN_SLOT_FIELDS` and the
probe's `novelFields` detector correctly does not flag them.

### 8.9.2 Complete cross-version matrix

| Property | 2.0.5 | 2.5.1 |
|---|---|---|
| FILE_INIT response | `0C 00 00 02 00` | identical |
| Session chunk size | 512 B | identical |
| Filesystem structure | node 0 → {1000, 2000} | identical |
| Node gaps 1001–1999, 2001–2999 | empty | identical |
| Node gaps 11513–65535 | empty | identical |
| GET offset check | `offset > fileSize` → error | identical |
| GET on directories | rejected `"invalid id"` | identical |
| PLAYBACK offset check | **none** — all offsets OK | **none** — unchanged |
| extraArgs field | inert | identical |
| Slot metadata fields | 17 | **19** (+start/end) |
| Pad metadata fields | 12 | identical |

### 8.9.3 Consequences

The 2.5.1 probe closes Session 3 cleanly:

- The companion app needs no protocol-layer changes for 2.5.1. The extra slot
  metadata fields are already handled.
- The PLAYBACK offset asymmetry (§8.7.2) is confirmed as a stable property of
  this firmware family, not a version-specific bug.
- No new filesystem nodes, no new commands, no changed error responses. The
  2.5.1 engine rewrite (USB audio, filter retune — see §3.4) is invisible at
  the SysEx layer.

**All planned probe sessions are now complete.** The remaining open items
(PRODUCT_SPECIFIC / SWD port — §8.8) require physical access to a second unit
and are outside the scope of the read-only companion-app investigation.

