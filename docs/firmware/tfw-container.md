---
title: The .tfw container
summary: A complete byte map of the update file — MCUboot header, encrypted body, TLV trailer and the 128-byte Teenage Engineering wrapper.
tags: [firmware, format]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# The `.tfw` container

Not a proprietary format. It is **an MCUboot image inside a thin Teenage
Engineering wrapper**, followed by a plaintext code section the MCUboot header
does not cover.

## Byte map

**[verified]**

| Range | Size | Contents |
|---|---|---|
| `0x00000`–`0x0003F` | 64 | TE wrapper block A, magic `BA BE CA FE` |
| `0x00040`–`0x0007F` | 64 | TE wrapper block B, magic `BE EF CA FE` |
| `0x00080`–`0x0047F` | 1024 | **MCUboot image header**, zero-padded |
| `0x00480`–`0x5F58F` | 389,392 | **Encrypted image body** |
| `0x5F590`–`0x5F6BA` | 299 | **MCUboot TLV trailer**, magic `0x6907` |
| `0x5F6BB`–`0x6007F` | 2,501 | Zero padding |
| `0x60080`–`0x75217` | 86,424 | **Unencrypted Cortex-M code + data** — [The unencrypted section](unencrypted-section.md) |

Offsets are for 2.5.1. In 2.0.5 the MCUboot image is the same length
(`ih_img_size = 0x5f110` in both), so the header and TLV land identically; only
the plaintext section differs in size — 95,240 bytes there, starting at the same
`0x60080`. **The whole 8,816-byte file-size difference between versions lives in
that section.**

## MCUboot header

**[verified]** At `0x80`, parsing cleanly against `struct image_header` with
every field consistent:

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
`ih_ver` matches both the filename and the version the device reports.

**Offline version identification.** Any `.tfw` can be identified without
touching the device, at fixed offsets:

| Offset | Type | Field |
|---|---|---|
| `0x94` | `u8` | major |
| `0x95` | `u8` | minor |
| `0x96` | `u16le` | revision |
| `0x98` | `u32le` | build |

## TLV trailer

**[verified]** At `0x5F590`: magic `0x6907` (`IMAGE_TLV_INFO_MAGIC`), declared
total 299 bytes, and the walk consumes exactly 299 bytes with no slack.

| Tag | Name | Len | Content |
|---|---|---|---|
| `0x10` | `SHA256` | 32 | Digest of the **decrypted** header + image |
| `0x01` | `KEYHASH` | 32 | Which signing key to verify against |
| `0x22` | `ECDSA256` | 70 | DER `SEQUENCE { INTEGER r, INTEGER s }`, P-256 |
| `0x32` | `ENC_EC256` | 145 | ECIES-wrapped content key |

The signature is well-formed DER: `30 44 02 20 …r… 02 20 …s…`.

The `SHA256` TLV does **not** match a hash of the on-disk ciphertext body, which
is exactly right: MCUboot signs the *plaintext* image and the body is stored
encrypted, so the digest cannot be reproduced without the content key. That
fixes the ordering — sign the cleartext, then encrypt — and is a second reason
the image is tamper-evident but opaque. Full decomposition of the tags is in
[signing and encryption](cryptography.md).

## The TE wrapper

**[verified]** Two 64-byte descriptor blocks, aligned across versions:

```
                magic       f1/size      version (u16 x3)   model  hwrev
2.5.1 A @0x00   babecafe  | 00 87 82 00 | 02 00 05 00 01 00 | ...  08 00 01 00
2.0.5 A @0x00   babecafe  | 00 ee 8d 00 | 02 00 00 00 05 00 | ...  08 00 01 00

2.5.1 B @0x40   beefcafe  01 00 | 07 51 98 25 c4 00 | 02 00 05 00 01 00 | 08 00 01 00
2.0.5 B @0x40   beefcafe  01 00 | 07 74 08 c6 6f 00 | 02 00 00 00 05 00 | 08 00 01 00
```

Only ten bytes in the whole wrapper change between versions, and every one is
accounted for:

| Field | 2.5.1 | 2.0.5 | Reading |
|---|---|---|---|
| `A+8` u16×3 | `2, 5, 1` | `2, 0, 5` | **Version triple** |
| `A+5` u24 | `0x008287` | `0x008dee` | **Section-A digest** — changes with content, not a size |
| `B+7` u24 | `0x259851` | `0xc60874` | **Section-B digest** — fully independent, changes completely |
| `A+0x0e`, `B+0x18` | `08 00 01 00` | `08 00 01 00` | **Model `8`, hwrev `1`** — constant |
| `B+4` u8 | `01` | `01` | Section index / block type, constant |
| `B+6` u8 | `07` | `07` | Type tag, constant |

**The two changing 24-bit fields are digests, not lengths.** The entire
8,816-byte size difference between versions lives in the plaintext section,
while the MCUboot image is byte-identical in length across both — so `A+5` and
`B+7` cannot be describing size. They match no CRC-16/24/32 variant or truncated
SHA/MD5 tried over any candidate range, so the polynomial or seed is
non-standard.

That gap does not matter. MCUboot's own SHA-256 TLV is what gates boot; the TE
wrapper's checksums are a manufacturing-line integrity nicety, not a security
boundary.

**Net: the wrapper is fully mapped except for the exact digest algorithm on two
fields.**
