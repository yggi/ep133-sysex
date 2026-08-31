# EP-133 K.O. II — SysEx protocol reference

A working reference for the Teenage Engineering EP-133 K.O. II MIDI System
Exclusive protocol, written from our own captures against **OS 2.5.1** plus the
published community reverse engineering that came before it.

Everything here is what the code in this repository assumes. When the device
disagrees, this document is what needs revising — so every claim carries a
confidence marker:

| Marker | Meaning |
|---|---|
| **[verified]** | We captured it on hardware and a test asserts it |
| **[borrowed]** | From published community RE, consistent with what we see, not independently checked |
| **[disputed]** | Published sources contradict each other, or contradict us |
| **[unknown]** | Nobody has published it and we have not probed it |

## Test setup

| | |
|---|---|
| Device | EP-133 K.O. II, `sku:TE032AS001` |
| Firmware | OS 2.5.1, bootloader 1000.0.10 |
| Host | Pixel, Android, Chrome 151 |
| Transport | USB-C, Web MIDI with SysEx permission |
| Contents | 340 samples (40.12 MB), 9 projects |
| Date | 2026-08-30 |

All published community RE stops at **OS 2.0.5**. Where 2.5.1 differs, this
document says so explicitly.

---

# 1. Host layer

Not part of the protocol, but everything above it depends on getting here.

## 1.1 Web MIDI [verified]

`navigator.requestMIDIAccess({ sysex: true })` resolves on Chrome for Android
and yields working SysEx in both directions. SysEx is a separate, more alarming
permission prompt than plain MIDI, and it is stored **per origin**.

The device enumerates as:

```
input   native:port-in-0    "EP-133"   manufacturer "teenage engineering"
output  native:port-out-0   "EP-133"   manufacturer "teenage engineering"
```

Match loosely and always offer manual selection: the desktop name reported
elsewhere is `EP-133 KO II MIDI 1`, so the naming is not stable across
platforms.

## 1.2 Origins [verified]

| Origin | Secure context | MIDI grant |
|---|---|---|
| `https://…` | yes | works |
| `https://…`, installed as a PWA (`display: standalone`) | yes | works |
| `http://localhost` | yes | works |
| `content://downloads` (a file opened locally on Android) | **yes** | **`NotAllowedError`** |

The `file://` case is the trap. Android hands local files a `content://` origin
that *reports as a secure context*, so a naive check passes — but there is no
per-origin permission store for such a document, and the grant is refused. A
single-file build is fine for archiving and useless for talking to hardware.

**Standalone mode does not break the grant.** An installed PWA runs on the
origin it was installed from and reaches the same per-origin permission store,
so SysEx works in the home-screen app exactly as it does in the tab. Verified
2026-08-31 on Chrome for Android against a K.O. II on OS 2.5.1, with the app
served over HTTPS from Cloudflare Pages.

Getting there needs a *real* HTTPS origin, and for a reason worth separating
out: `requestMIDIAccess` is satisfied by any secure context, including a dev
server behind a self-signed certificate, but a service worker will not register
on one — and Chrome will not offer an install without a registered worker. So a
self-signed origin can talk to the device and still never become installable,
which reads as a PWA problem and is really a certificate problem.

## 1.3 Delivery characteristics [verified]

Across four full runs, **every SysEx message arrived in a single
`midimessage` event**. Largest observed: 379 bytes. Nothing fragmented,
nothing left dangling without an `F7`.

Reassembly on `F0`/`F7` is still implemented, because the cost is trivial and
the failure mode of not having it is silent corruption on a stack that behaves
differently. Given the response cap in §4, messages large enough to fragment
may never occur.

## 1.4 Observed latency [verified]

| Operation | Typical |
|---|---|
| Universal inquiry | 7–16 ms |
| GREET | 2–8 ms |
| FILE_INIT | 9–16 ms |
| LIST page | 3–8 ms |
| METADATA page | 2–13 ms |

A full 17-page enumeration of 340 samples completes in about 90 ms of device
time. There is no need for the fixed 20–100 ms inter-message sleeps that
published implementations use; see §3.2.

---

# 2. Framing

```
F0 00 20 76 33 40 <b6> <b7> <cmd> [status] <packed7 payload> F7
   └─ TE mfg ──┘  └EP-133┘                  └ responses only
```

| Byte | Value | Meaning |
|---|---|---|
| 0 | `F0` | SysEx start |
| 1–3 | `00 20 76` | Teenage Engineering manufacturer id |
| 4 | `33` | EP-133 product id |
| 5 | `40` | constant |
| 6 | flags + id high | see §3 |
| 7 | id low | see §3 |
| 8 | cmd | top-level command, §5 |
| 9 | status | **responses only**, §6 |
| 10… | packed7 | payload, §4 |
| last | `F7` | SysEx end |

Minimum message: 10 bytes (`GREET` request, no payload).

---

# 3. The request id

## 3.1 Layout [verified]

Bytes 6 and 7 carry a **12-bit request id**, not an opcode:

```
b6 = 0x40 (BIT_IS_REQUEST) | 0x20 (BIT_HAS_REQUEST_ID) | (id >> 7 & 0x1F)
b7 = id & 0x7F
```

A response echoes the same id with the request bit cleared:

```
b6' = 0x20 | (id >> 7 & 0x1F)
b7' = id & 0x7F
```

**Evidence.** On the wire, byte 6 is built as `0x40 | 0x20 | (id >> 7 & 0x1F)`
and byte 7 as `id & 0x7F`. Our own allocator, starting at id 1, produced
`b6=0x60 b7=0x01` — a value that appears
in no published opcode table — and the device replied `20 01`:

```
TX  F0 00 20 76 33 40 60 01 01 F7          GREET,  id 1
RX  F0 00 20 76 33 40 20 01 01 00 …  F7    reply,  id 1
```

## 3.2 Why this matters

Published tables list byte 6 values as opcodes:

| Published as | Actually |
|---|---|
| `0x61` = INIT | id 151 (`0x40\|0x20\|0x01`, low `0x17`) |
| `0x77` = INFO | id ~2836 |
| `0x7C` = PROJECT | id with high bits `0x1C` |
| `0x7D` = DOWNLOAD | id with high bits `0x1D` |
| `0x7E` = UPLOAD | id with high bits `0x1E` |

These are request ids that happened to recur in one capture session. The same
sources note, correctly but without explanation, that "any value works" and
that responses come back "minus 0x40" — both fall straight out of the bit
layout above.

The practical consequence: a client can correlate replies to requests properly,
with real timeouts and an in-flight window, instead of sleeping between
messages and hoping. This is where the order-of-magnitude speed difference in
§1.4 comes from.

Dispatch is byte 8 (`cmd`) plus the op/sub-op inside the payload.

**Allocation.** 12 bits, so ids 0–4095. Wrap and skip ids currently in flight.
The device does not appear to care about ordering or reuse. [verified]

---

# 4. Payload encoding

## 4.1 packed7 [verified]

MIDI SysEx data bytes must be ≤ `0x7F`, so 8-bit data is packed into groups of
**8 wire bytes: one flag byte followed by up to 7 data bytes**. Bit *N* of the
flag byte is the high bit of data byte *N* in that group. A trailing partial
group carries its own flag byte.

```
raw     04 00 00 03 E8
                     ^ high bit set, index 4  ->  flag = 1 << 4 = 0x10
packed  10 04 00 00 03 68
```

which is exactly what the device accepts for `LIST(1000)`:

```
TX  F0 00 20 76 33 40 60 04 05 10 04 00 00 03 68 F7
```

Sizes: packing *n* bytes yields `n + ceil(n / 7)`.

**One published spec says "9-byte groups". The arithmetic rules it out.** The
OS 2.5.1 GREET response is exactly 162 bytes:

```
  9  header (F0, 3 mfg, 33, 40, b6, b7, cmd)
+ 1  status
+ 151  packed: a 132-byte info string at stride 8
       (18 full groups x 8 + a 7-byte tail)
+ 1  F7
= 162
```

At stride 9 the same info string closes at 160 bytes, not 162, so the message
cannot close on those bytes. Stride is 8. (The earlier OS 1.1.2 capture, whose
info string omits `base_sku`, is 139 bytes by the same arithmetic.)

## 4.2 The status byte [verified]

Responses carry **one unpacked status byte** between `cmd` and the packed
payload. Requests do not.

This is easy to miss and produces convincing garbage when missed: decoding the
GREET response without accounting for it yields `\0produc` where the info
string should begin, which looks like an off-by-one in the packer rather than a
missing field.

## 4.3 Paging [verified]

**Every paged response carries a 2-byte page header and at most 320 bytes of
data**, so the largest raw payload is 322 bytes and the largest wire message is
379 bytes.

Two independent response types pin this down:

| Response | Raw bytes | Wire | Why it stopped |
|---|---|---|---|
| METADATA page 0 | 322 = 2 + **320** | 379 | hit the data cap exactly |
| LIST page | 317 = 2 + 21 × 15 | 374 | a 22nd 15-byte entry needs 332 > 322 |

The 2-byte header **echoes the requested page number**. Requesting a page past
the end returns the header alone with no data — a clean EOF:

```
TX  F0 00 20 76 33 40 60 0A 05 10 04 00 15 03 68 F7   LIST(1000) page 21
RX  F0 00 20 76 33 40 20 0A 05 00 00 00 15 F7         header 00 15, nothing more
```

Neither the cap nor the paging appears in any published spec.

---

# 5. Commands

## 5.1 Top-level (byte 8)

| Value | Name | Status |
|---|---|---|
| `0x01` | GREET | [verified] |
| `0x02` | ECHO | [unknown] — named in TE's JS constants, never exercised |
| `0x03` | DFU | [unknown] — `DFU_ENTER`, `DFU_ENTER_MIDI`, `DFU_EXIT`. **Deliberately unexplored**, see SAFETY.md |
| `0x05` | FILE | [verified] — everything below |
| `0x7F` | PRODUCT_SPECIFIC | [unknown] |

## 5.2 GREET — `0x01` [verified]

No payload. The response carries the device info string as bare ASCII.

```
TX  F0 00 20 76 33 40 60 01 01 F7
RX  F0 00 20 76 33 40 20 01 01 00 00 70 72 6F 64 75 63 74 00 3A 45 50 …  F7
```

decodes to:

```
product:EP-133;mode:normal;base_sku:TE032AS001;sku:TE032AS001;
os_version:2.5.1;sw_version:2.5.1;bl_version:1000.0.10;serial:XXXXXXXX
```

`key:value` pairs separated by `;`. The "null every 8th character" that puzzled
early RE is simply the packed7 flag byte — always zero here, because ASCII is
7-bit.

**Version difference [verified]:**

```
1.1.2  product;mode;sku;os_version;sw_version;bl_version;serial
2.5.1  product;mode;base_sku;sku;os_version;sw_version;bl_version;serial
```

`base_sku` is new. On our unit both SKU fields read `TE032AS001`, so what
distinguishes them is not yet visible.

The serial number is personally identifying; redact it before sharing captures.

## 5.3 FILE — `0x05`

The first raw payload byte selects the operation.

| Op | Name | Tier | Status |
|---|---|---|---|
| `0x01` | INIT | safe | [verified] |
| `0x02` | PUT | write | [borrowed] |
| `0x03` | GET | read | [borrowed] |
| `0x04` | LIST | safe | [verified] |
| `0x05` | PLAY | safe | [borrowed] |
| `0x06` | DELETE | destructive | [borrowed] |
| `0x07` | METADATA | safe (GET) / write (SET) | [verified] |
| `0x0B` | STAT | safe | [verified] |

### 5.3.1 FILE_INIT — `01 <byte> <u32 BE>` [verified]

Sent once at session start.

```
TX  F0 00 20 76 33 40 60 02 05 00 01 01 00 40 00 00 F7
RX  F0 00 20 76 33 40 20 02 05 00 00 0C 00 00 02 00 F7
```

raw request payload `01 01 00 40 00 00`, raw response `0C 00 00 02 00`.

**[disputed]** One published spec reads the second byte as read/write flags
(0 = read, 1 = write). On OS 2.5.1 it is **not a mode selector**: `flags=0x00`
and `flags=0x01` return byte-identical responses. Either it is ignored, or it
means something not yet identified. The `0x00400000` word is presumably a
maximum response length, but the device caps responses at 322 raw bytes
regardless (§4.3), so it has no observable effect either.

The response payload `0C 00 00 02 00` is **[unknown]**. `0x0200` = 512 is
suggestive but does not match any observed limit.

### 5.3.2 LIST — `04 <page u16 BE> <node u16 BE>` [verified]

Response: 2-byte page header, then repeating entries:

```
[node u16 BE][flags u8][size u32 BE][name … NUL]
```

Flags observed: `0x1D` for files, `0x0E` for directories. Bit 1 marks a
directory.

```
TX  F0 00 20 76 33 40 60 04 05 10 04 00 00 03 68 F7        LIST(1000) page 0
RX  … raw: 00 00 | 00 01 1D 00 00 AF 18 "001.pcm\0" | 00 02 1D 00 00 A9 06 "002.pcm\0" | …
                  └ node 1, file, 44824 bytes
```

21 entries per page for 7-character names — the count varies with name length,
so **the only reliable stop condition is an empty page** (§4.3), not a count.

**The pagination trap.** Walking by *entry count* rather than page number jumps
from page 0 straight to page 21, gets an empty response, and looks exactly like
a directory containing 21 samples. We made this mistake; on a device holding
340 samples it silently reported 21 and the arithmetic looked plausible.

### 5.3.3 STAT — `0B <node u16 BE>` [verified]

Response: `[node u16][parent u16][flags u8][size u32 BE][name … NUL]`

```
TX  F0 00 20 76 33 40 60 07 05 04 0B 0B 38 F7
RX  … raw: 0B B8 07 D0 0E 00 00 00 00 "01\0"
           node 3000, parent 2000, dir, size 0, name "01"
```

Safe for any node id. This is the enumeration primitive and the only operation
we are willing to point at an address we do not yet understand.

Root directories report `parent 0`.

### 5.3.4 METADATA GET — `07 02 <node u16 BE> <page u16 BE>` [verified]

**The page word is required.** Without it the device replies *status OK* with
the two bytes `33 40` and no JSON:

```
TX  F0 00 20 76 33 40 60 0D 05 00 07 02 00 01 F7      no page word
RX  F0 00 20 76 33 40 20 0D 05 00 00 33 40 F7         status 0, useless
```

A client that trusts the status byte concludes the node has no metadata. With
the page word:

```
TX  F0 00 20 76 33 40 60 1B 05 00 07 02 00 01 00 00 F7    slot 1, page 0
RX  … 00 00 {"channels":1,"samplerate":46875, … "envelope.release":2
TX  F0 00 20 76 33 40 60 1C 05 00 07 02 00 01 00 01 F7    slot 1, page 1
RX  … 00 01 55,"sample.start":0,"sample.end":22412}\0
```

Note the split: page 0 ends `"envelope.release":2` and page 1 begins `55,`.
**Paging is by byte, not by field** — the value 255 is torn across pages. An
assembler that concatenates before parsing is mandatory; anything that parses
per page will fail on most documents.

The final page ends with a NUL after the closing brace.

### 5.3.5 METADATA SET — `07 01 <node u16 BE> <json ascii> 00` [borrowed]

From a captured write:

```
raw: 07 01 14 5B {"sym":2} 00
             └ node 5211
```

Not implemented in this repository — write tier.

---

# 6. Status and errors

| Value | Meaning |
|---|---|
| `0x00` | OK |
| `0x01` | error, ASCII reason follows in the payload |
| `0x02` | command not found [borrowed] |
| `0x03` | bad request [borrowed] |

Observed error strings [borrowed]: `invalid id`, `invalid area`,
`invalid offset`, `unknown command`, `not initialized`, `failed to delete`,
`sample load failed`, `offset not supported for raw`.

Caution: as §5.3.4 shows, **status OK does not mean the response is useful**.
Validate the shape of what came back, not just the status byte.

---

# 7. Address space

Two namespaces that look identical and are not.

## 7.1 Slots [verified]

Sample slots are addressed by their numeric id directly — `07 02 00 01` is slot
1 — and named `NNN.pcm` in the `/sounds` listing, where `NNN` matches the node
id.

**Slot ids are sparse and banked.** A full enumeration returned 340 samples
spread across ids up to 724:

```
001-050, 100-147, 200-253, 300-359, 400-460, 500-560, 700, 720-724
```

384 ids inside that span do not exist. The hundreds digit reflects the device's
own sound-group organisation, and the banks are not full.

Consequences for any client:

- "does slot *n* exist" is an enumeration question, never arithmetic;
- "next free slot" must find a gap (51 here), not append past the maximum;
- a listing of 340 samples whose last id is 724 is normal, not corruption.

## 7.2 Filesystem nodes [verified]

```
1000   /sounds      dir, parent 0
2000   /projects    dir, parent 0

3000   project 01   dir, parent 2000        project N = 3000 + (N-1) * 1000
4000   project 02                           …
11000  project 09

3100   groups       dir, parent 3000        groups dir = project + 100

3200   group A      dir, parent 3100        group    = project + 200 + index*100
3300   group B
3400   group C
3500   group D

3201   pad "01"     file, parent 3200       pad      = group + padNum
…
3212   pad "12"
```

Verified end to end: `LIST(2000)` returns nine projects at 3000…11000;
`LIST(3000)` returns exactly one child, `3100 "groups"`; `LIST(3100)` returns
`3200 "A"`, `3300 "B"`, `3400 "C"`, `3500 "D"`; `LIST(3200)` returns twelve
entries `3201 "01"` … `3212 "12"`.

Full formula:

```
padNode(project, group, pad) = 3200 + (project-1)*1000 + groupIndex*100 + pad
```

**A pad is a zero-length file whose entire content is its metadata document.**
Project directories, group directories and pads all report size 0.

## 7.3 Pad numbering [verified]

Node addressing uses the **top-down, left-right** number:

| PadNum | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Printed on device | 7 | 8 | 9 | 4 | 5 | 6 | 1 | 2 | 3 | . | 0 | ENTER |

Two independent captures settle this:

- a METADATA SET on project 3, group A, described as "pad 2", targets node
  `0x145B` = 5211 = `3200 + 2000 + 0 + 11`, and 11 is "0" in the table above;
- an audition on project 3, group A, pad "." targets `0x145A` = 5210, and 10 is
  "." in the same table.

The listing confirms it: pad node 3201 is named `"01"`.

**[disputed]** Community sources contradict each other about the project TAR's
`pads/x/pNN` filenames — one says they count from the bottom left, another says
top-down. The ambiguity is in *their filenames*, not in the protocol. Keep the
two conventions as separate types until the TAR side is checked directly.

---

# 8. Metadata schemas

## 8.1 Slot — 19 fields on OS 2.5.1 [verified]

```json
{"channels":1,"samplerate":46875,"format":"s16","crc":2874448156,
 "sound.loopstart":-1,"sound.loopend":-1,"name":"micro kick",
 "sound.amplitude":100,"sound.playmode":"oneshot","sound.pan":0,
 "sound.pitch":0.00,"sound.rootnote":60,"time.mode":"off","sound.bpm":0.00,
 "sound.bars":1.00,"envelope.attack":0,"envelope.release":255,
 "sample.start":0,"sample.end":22412}
```

**`sample.start` and `sample.end` are new since the published 2.0.5 schema**,
which had 17 fields and kept trim points on pads only. This is the first
published difference in the OS 2.5 metadata schema.

The unit is **frames, not bytes**: slot 1 is 44824 bytes and reports
`sample.end: 22412` — exactly bytes ÷ 2, consistent with mono 16-bit — and the
default is the whole sample. Duration is therefore `sample.end / samplerate`;
0.478 s for slot 1.

`name` is the human-readable name shown on the device ("micro kick"), which the
directory listing does not carry.

## 8.2 Pad — 12 fields, unchanged from 2.0.5 [verified]

```json
{"sym":343,"sound.playmode":"oneshot","sample.start":0,"sample.end":26897,
 "envelope.attack":0,"envelope.release":255,"sound.pitch":0.00,
 "sound.amplitude":100,"sound.pan":0,"sound.mutegroup":false,
 "time.mode":"off","midi.channel":0}
```

`sym` is the slot id loaded on the pad — resolve it against the `/sounds`
enumeration to get a name. A pad with no `sym` is empty.

Complete in a single page.

## 8.3 What is not in either document [verified]

Neither schema contains a reverse flag or any arpeggiator field, despite both
being headline OS 2.5 features. Wherever that state lives, it is not in slot or
pad metadata. **[unknown]**

## 8.4 Write semantics [borrowed, 2.0.5]

- Writes are partial-merge: send only the fields you are changing.
- Enums must be **written** as strings even though the device **emits** them as
  integers in some contexts.
- `sound.playmode` is inert unless paired with the matching `envelope.release`
  in the same message.
- `sound.loopstart` / `sound.loopend` are trim points only, not auto-loop.
- A partial write to a pad node can re-sync all pad fields from the slot.

None of this is verified by us — the write tier is not implemented here.

---

# 9. Audio format [verified from metadata]

| | |
|---|---|
| Sample rate | 46875 Hz |
| Format | `s16`, little-endian |
| Channels | 1 (mono) |
| Frames | bytes ÷ 2 |
| Duration | frames ÷ 46875 |

Slot files are named `NNN.pcm` and are raw PCM, not RIFF — the WAV container is
a concern for the upload path only. Observed sizes span 18 kB to 346 kB
(0.2 s to 3.7 s).

Upload requirements [borrowed]: a RIFF header with a `smpl` chunk and a
`LIST`/`INFO`/`TNGE` chunk. OS 2.0 and later stores sub-46875 Hz material at its
original rate and downsamples anything above.

---

# 10. Safety

The community paid for these rules; see SAFETY.md for the full tier system.

1. `STAT` is safe for any node — the only op to point at an unknown address.
2. Never open a file (`03 00`) without a clean `STAT` for that node first.
   Speculative opens accumulate state inside the device.
3. Never `FILE_INIT` in write mode against an unmapped node.
4. On any error state, **power-cycle**. Unplugging USB does not clear internal
   state.
5. Never synthesize a `.ppak` from scratch — patch a real backup. The one
   attempt to build one from spec produced a persistent `ERROR CLOCK 43` that
   survived power cycling and needed a flash format.
6. `DFU` (`cmd 0x03`) is not implemented here and should not be. The downside is
   a brick; the upside is nothing.

---

# 11. Open questions

- The meaning of `0C 00 00 02 00` in the FILE_INIT response.
- What distinguishes `base_sku` from `sku`.
- What the FILE_INIT flags byte actually selects, given it is not read/write.
- Where OS 2.5 stores reverse and arpeggiator state.
- The `GET` page size — metadata and LIST both cap at 320 data bytes, but a
  44 kB sample at that rate is ~140 round trips. Whether `GET` negotiates
  something larger decides the shape of the download path.
- Whether the device really broadcasts metadata unprompted after on-device UI
  changes, as published sources claim. We have seen **zero** unsolicited
  messages in four runs — though we never touched the device mid-run.
- The project TAR layout, and which pad numbering its filenames use.
- `ECHO` (`0x02`) and `PRODUCT_SPECIFIC` (`0x7F`).

---

# 12. Reference implementation

| Section | Source |
|---|---|
| §2, §3 | `src/lib/ep133/frame.ts` |
| §4.1 | `src/lib/ep133/packing.ts` |
| §5 | `src/lib/ep133/commands.ts` |
| §5.3.2–5.3.3, §6 | `src/lib/ep133/decode.ts` |
| §7 | `src/lib/ep133/ids.ts` |
| §4.3, §7.1 | `src/lib/probe/enumerate.ts` |
| §5.3.4, §8 | `src/lib/probe/metadata.ts` |
| §8.1–8.2 | `src/lib/probe/library.ts` |
| §1 | `src/lib/transport/midi.ts` |

Fixtures transcribed from real captures live in
`src/lib/ep133/__tests__/fixtures.ts`, and the tests assert every [verified]
claim above against them.

# 13. Sources

See [ACKNOWLEDGMENTS.md](../ACKNOWLEDGMENTS.md). Where this document disagrees
with earlier published work, it says so and shows the arithmetic. Corrections
welcome in both directions.
