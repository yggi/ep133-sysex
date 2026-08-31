---
title: Image signing and encryption
summary: Stock MCUboot signing plus ECIES key wrap, with one deviation — and why that closes DFU as a fact rather than a policy.
tags: [firmware, security]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Image signing and encryption

Stock **MCUboot image signing + ECIES key encryption**, lightly customised. The
whole scheme is public; only the keys are secret.

## The encryption is intact

**[verified]** Statistics over the 389,392-byte body, 24,355 blocks:

- Byte-value χ² = **272.9** against an expected ~255 ± 45. Uniform.
- All 256 byte values present; counts range 1426–1646.
- **Zero** repeated 16-byte blocks.

That rules out ECB and rules out any recognisable structure. The body is AES
under a chained or counter mode, with the key wrapped to a device key that is
not in the file. There is no seam here.

## Signing

**[verified structure]** What makes an image bootable.

The bootloader has a public key baked in. Each image carries, in its
[TLV trailer](tfw-container.md#tlv-trailer):

| Tag | Purpose |
|---|---|
| `SHA256` (`0x10`) | Digest of the header plus the plaintext image |
| `KEYHASH` (`0x01`) | Identifies which signing key to expect |
| `ECDSA256` (`0x22`) | NIST P-256 signature over that digest, proper DER |

The DER length wobbles 70↔71 bytes with the usual leading-zero rule, nothing
more.

### The signing key has never rotated

**[verified]**

> The `KEYHASH` is byte-identical in 2.0.5 and 2.5.1:
> `d349a2d4e60588d7759108efb5a25c9363ca38c109a08d5c8b3f6440d28f84e5`

One signing key covers the entire released history from 2.0.5 to 2.5.1. Forging
an accepted image means producing a P-256 signature under the private half of
that key — that is breaking ECDSA, not breaking the firmware.

## Encryption

**[verified structure / borrowed scheme]** What keeps the body secret.

`ih_flags` has `IMAGE_F_ENCRYPTED` set, and the `ENC_EC256` TLV (`0x32`) is
MCUboot's ECIES-P256 key wrap. Its 145 bytes decompose exactly as the spec
dictates:

```
[0]      0x04                     uncompressed SEC1 point marker
[1:33]   X  ── ephemeral P-256 public key
[33:65]  Y  ─┘
[65:97]  HMAC-SHA256 tag (32 bytes)
[97:145] wrapped content key (48 bytes)
```

The wrap works as: the sender does ECDH between a fresh ephemeral key and the
device's baked-in public key, runs the shared secret through HKDF (`info =
"MCUBoot_ECIES_v1"`, no salt), AES-CTR-encrypts the random content key with the
first 16 bytes, and HMACs it with the next 32. On device, the MCU's private key
repeats the ECDH and unwraps.

### One deviation from stock

**[verified]** The wrapped payload is **48 bytes, not the 16 (AES-128) or 32
(AES-256) MCUboot documents**. 48 = a 32-byte AES-256 key plus a 16-byte
IV/nonce, wrapped together. Teenage Engineering encrypts the body with AES-256
and ships the per-image nonce inside the wrap rather than relying on the
standard's zero nonce.

Both ephemeral public keys are distinct and both wrapped blobs are high-entropy
— exactly what fresh randomness per build looks like.

## Why DFU is closed

Two independent locks, both outside reach:

| Lock | To defeat it | Verdict |
|---|---|---|
| ECDSA-P256 signature over the plaintext digest | Forge a signature under a key TE has held stable across the whole 2.x line | Break NIST P-256 |
| AES-256 body key sealed by ECDH to the device's private key | Extract a private key from Infineon secure silicon | Not a firmware-analysis problem |

Neither is a firmware-analysis problem, and neither is one this project would
pursue. No image this project could build would be accepted by the bootloader,
so a DFU path in the tooling has zero upside and unbounded downside.

`DFU` (`cmd 0x03`) is therefore in the **forbidden** tier as a demonstrated
fact, not as caution. See the [safety policy](../../SAFETY.md) and the [threat model](threat-model.md).
