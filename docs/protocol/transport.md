---
title: Transport and host layer
summary: What a host needs to reach the device over Web MIDI — origin requirements, delivery guarantees and measured latency.
tags: [protocol, host]
firmware: ["2.5.1"]
updated: 2026-08-31
---

# Transport and host layer

Not part of the protocol, but everything above it depends on getting here. The
library itself needs none of this — it takes a `Transport` with two methods and
does not care what is behind them. This page is for whoever writes that
transport.

## Web MIDI

**[verified]** `navigator.requestMIDIAccess({ sysex: true })` resolves on Chrome
for Android and yields working SysEx in both directions. SysEx is a separate,
more alarming permission prompt than plain MIDI, and the grant is stored **per
origin**.

The device enumerates as:

```
input   native:port-in-0    "EP-133"   manufacturer "teenage engineering"
output  native:port-out-0   "EP-133"   manufacturer "teenage engineering"
```

Match loosely and always offer manual selection: the desktop name reported
elsewhere is `EP-133 KO II MIDI 1`, so the naming is not stable across
platforms.

## Origin requirements

**[verified]**

| Origin | Secure context | MIDI grant |
|---|---|---|
| `https://…` | yes | works |
| `https://…`, installed as a PWA (`display: standalone`) | yes | works |
| `http://localhost` | yes | works |
| `content://downloads` (a local file opened on Android) | **yes** | **`NotAllowedError`** |

The local-file case is the trap. Android hands local files a `content://` origin
that *reports as a secure context*, so a naive check passes — but there is no
per-origin permission store for such a document, and the grant is refused. A
single-file build is fine for archiving and useless for talking to hardware.

**Standalone mode does not break the grant.** An installed PWA runs on the
origin it was installed from and reaches the same per-origin permission store,
so SysEx works in the home-screen app exactly as it does in the tab. Verified
2026-08-31 on Chrome for Android against a K.O. II on OS 2.5.1, served over
HTTPS from Cloudflare Pages.

Reaching that state needs a *real* HTTPS origin, for a reason worth separating
out: `requestMIDIAccess` is satisfied by any secure context, including a dev
server behind a self-signed certificate, but a service worker will not register
on one — and Chrome will not offer an install without a registered worker. A
self-signed origin can therefore talk to the device and still never become
installable, which presents as a PWA problem and is a certificate problem.

## Delivery characteristics

**[verified]** Across four full runs, **every SysEx message arrived in a single
`midimessage` event**. Largest observed: 379 bytes. Nothing fragmented, nothing
left dangling without an `F7`.

Reassembly on `F0`/`F7` is implemented anyway — the cost is trivial and the
failure mode of omitting it is silent corruption on a stack that behaves
differently. Given the 322-byte response cap in [Payload encoding](payload-encoding.md), messages large
enough to fragment may never occur.

## Latency

**[verified]**

| Operation | Typical |
|---|---|
| Universal inquiry | 7–16 ms |
| `GREET` | 2–8 ms |
| `FILE_INIT` | 9–16 ms |
| `LIST` page | 3–8 ms |
| `METADATA` page | 2–13 ms |

A full 17-page enumeration of 340 samples completes in about 90 ms of device
time. The fixed 20–100 ms inter-message sleeps that published implementations
use are unnecessary; correlating on the request id ([the request id](framing.md#the-request-id)) removes the
need for them entirely.

## Power

The device should run on its own batteries rather than drawing from phone bus
power. This is advisory for the read-only tier and becomes load-bearing the
moment writes exist — see the [write-tier guardrails](../firmware/bricking-and-guardrails.md).
