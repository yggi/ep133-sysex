---
title: How closed the device is
summary: The realism ranking behind the read-only posture — what the crypto forecloses, what it does not, and where the one open question actually sits.
tags: [firmware, security]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# How closed the device is

**Purpose.** Threat-model the device well enough to justify keeping this project
read-only, with the write, DFU and firmware-modification tiers unimplemented.
This is a defensive rationale, not a how-to: nothing here is a step this project
takes or recommends taking, and every conclusion points the same way — the
boundaries Teenage Engineering built are where this tooling stops.

The crypto *design* is sound. But "the signing is good" is not the same as "the
device is closed", and the crypto is rarely where these things break. The
ranking below is what says the read-only line is drawn in the right place.

## Summary ranking

| Avenue | Realism | Verdict |
|---|---|---|
| Break the signing | None | Breaking NIST P-256 |
| Recover the image key from the files | None | Sealed to device silicon |
| Static analysis of the plaintext section | **Already done** | Partial by construction |
| The SysEx write / DFU parser | The only realistic software avenue | Explicitly out of scope here |
| Rollback to an older signed image | **Real, and confirmed** | Still requires TE's signature |
| SWD debug port | **Unknown — the pivotal question** | A hardware property, not a software one |
| Glitching / side-channels | Possible in principle | Weeks to months of bench work |

## Breaking the signing

**[verified]** Forging an accepted image means an ECDSA-P256 signature under
Teenage Engineering's private key. That key is stable across the whole 2.x line
([the key never rotated](cryptography.md#the-signing-key-has-never-rotated)) and never present in any file. **Dead end.**

## Recovering the image key from the files

**[verified]** The content key is sealed by ECDH to a device-held private key.
Nothing in the `.tfw` leaks it. **Dead end from files alone.**

## Static analysis

**[verified]** The [**plaintext section**](unencrypted-section.md) needs nothing broken: 86 KB of Thumb-2
shipping in the clear, and the only part that changes size between versions, so
it is where observable content lives.

What it is not is the *main* application — that is inside the encrypted body and
stays dark without the key. Partial static analysis yes; full image no. A live
device with an open debug port would give the running image in RAM, which is the
usual way encrypted-at-rest firmware gets read.

## The SysEx parser surface

**[inferred]** This is the part of the threat model that touches this project's
own code path, which is why the read-only posture is worth defending here
specifically.

Everything this library touches is read-only, but the *device* exposes more than
is implemented. The official EP Sample Tool uploads samples and does firmware
updates over USB, so a write path and a DFU path exist in the protocol. They
were deliberately never mapped.

The relevant question for a defensive posture is not "can an unsigned image be
sent" — the bootloader rejects it — but **"is the code that parses host messages
robust"**, because that is the surface this project's own traffic reaches.

Three places where a memory-safety or logic bug would matter, all consistent
with observed behaviour:

- **The paged-response and request-id machinery.** Responses cap at 320 data
  bytes plus a 2-byte page header, correlated by a 12-bit id. A parser that
  trusts a length or offset field from the host is the classic embedded
  foothold. Pagination is a page index, metadata needs a specific page word,
  slot ids are sparse — all fields the firmware must range-check.
- **The sample-upload path.** Writing sample data means the device allocates,
  addresses and copies host-influenced bytes into the SPI-NOR filesystem. Sparse
  banked ids and the 2.5.1 `sample.start` / `sample.end` additions are exactly
  the kind of length/offset fields that get trusted.
- **The DFU state machine itself.** Even though the image is signed, the
  *transport* that receives it — chunking, buffering, the pre-verification
  staging area — runs before the signature check. Bugs there are how signed-boot
  devices get popped without the signature ever being broken.

None of this is known to exist. The [read path audit](read-path-audit.md) found the read half of that
surface properly bounds-checked, with the one documented exception. But if there
is a software way onto this device, it is here, not in the maths — and finding
out requires explicitly write-tier probing that this project keeps out of scope
by design.

## Rollback is unenforced

**[verified]** Neither image carries a `SEC_CNT` (rollback protection) TLV, nor
a `DEPENDENCY` TLV. Unless the bootloader enforces a minimum version by some
other means, it accepts an **older correctly-signed image** over a newer one —
and a 2.5.1 → 2.0.5 downgrade with the official tool completes cleanly.

This does not produce community firmware: every image still needs TE's
signature. It is a different property, and it cuts two ways:

- **For safety:** an official signed image is always a way back. This is the
  single most useful fact for anyone experimenting on the device.
- **For security:** any past official version with an exploitable bug remains
  installable.

## Hardware: debug port, glitching, side-channels

**[borrowed / inferred]** This is where "closed" is ultimately decided, and it
comes down to one eFuse setting that cannot be read from the files.

**The PSoC 6 lifecycle model.** The chip ships in NORMAL with all three debug
access ports (CM0+_AP, CM4_AP, SYS_AP) open. Moving it to SECURE burns one-time
eFuses, is irreversible, and the ROM/flashboot reads those eFuses at boot to
disable the DAP.

**Whether the device was burned to SECURE is not answerable from the firmware**
— only by putting an SWD probe on a real unit and seeing whether it connects.

- **If left NORMAL** — plausible for a consumer audio product, since SECURE
  provisioning is real production friction — SWD is open, the cores can be
  halted, and the decrypted image reads straight out of flash and RAM. No
  glitching needed.
- **If burned SECURE** — the DAP is off, and what remains is fault injection.

**Glitching.** PSoC 6's own developer forum openly discusses whether the
STM32-style "glitch the DAP re-enable check" voltage-fault attack applies. The
comparison-in-a-register step that gates the debug port is exactly what voltage
fault injection targets, and bypassing secure boot this way is well established
across many MCUs. Infineon puts the protection in eFuse and ROM rather than
rewritable flash, which is stronger than the STM32 case — but "stronger" is not
"proven immune", and no public break of PSoC 6 secure boot is not the same as
anyone having seriously tried on a music sampler. This is weeks of bench work
with a ChipWhisperer-class rig.

**Side-channels.** DPA/CPA on the AES-256 decryption, or template/EM attacks on
the ECDH, are in principle how the on-device key would be lifted. The PSoC 6
crypto block has countermeasures, and this is serious lab work — expensive,
slow, device-specific, with no public precedent on this part.

## Bottom line

- **Community firmware flashed normally:** effectively **no**. Every accepted
  image needs TE's ECDSA key, and it has never rotated.
- **Reading the firmware:** **partially now** via the plaintext section, **fully
  if SWD is open** — the cheapest test available, and the one that would answer
  most of this.
- **A software foothold:** the SysEx write/DFU parser is the only realistic
  non-physical avenue, and probing it means deliberately leaving the read-only
  design this project committed to.
- **Physical key extraction:** possible in principle, no public precedent on
  this part — real research effort, not a shortcut.

The single biggest unknown is also the most mundane: whether the SWD debug port
was fused off in production. That is a property of the hardware, not something
this project probes — but it is the one measurement that would collapse most of
the uncertainty above, and it sits entirely outside anything the software does.
