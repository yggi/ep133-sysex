# Acknowledgments

None of this would exist without people who plugged a sampler into a sniffer
and published what they saw.

**[garrettjwilke/ep_133_sysex_thingy](https://github.com/garrettjwilke/ep_133_sysex_thingy)**
— the first public working SysEx dumps, the WAV header requirements, and the
vendored bring-up trace (originally by wmealing) that every fixture in
`src/lib/ep133/__tests__/fixtures.ts` is transcribed from.

**[icherniukh/ep133-krate](https://github.com/icherniukh/ep133-krate)** — the
deepest live-wire RE published: captures, a confidence matrix, the upload and
download protocols, node-vs-slot addressing, and a device emulator.

**[ZacharySBrown/ep133-ppak](https://github.com/ZacharySBrown/ep133-ppak)** —
the `.ppak` archive layer, the binary pad record, the reproducible diff
method, and the safety rules in SAFETY.md, several of which were learned the
hard way.

**phones24** — the foundational `.ppak` archive parser that opened up the
file-format side.

**Teenage Engineering** — for shipping a device whose protocol is consistent
enough to learn by watching, and a web tool whose JS made the framing legible.

Where this repository disagrees with any of the above, `docs/PROTOCOL.md` says
so and shows its working. Corrections welcome in both directions.
