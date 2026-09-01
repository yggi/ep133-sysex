---
title: Metadata schemas
summary: The slot and pad JSON documents, what OS 2.5.1 added, and what is in neither.
tags: [protocol, metadata]
firmware: ["2.0.5", "2.5.1"]
updated: 2026-08-31
---

# Metadata schemas

`METADATA GET` returns an ASCII JSON document, paged by byte and terminated by a
NUL after the closing brace. Read the paging rules in [METADATA GET](commands.md#metadata-get) before
consuming these: a value can be torn across a page boundary, so pages must be
concatenated before parsing.

Two schemas exist — one for sample slots, one for pads.

## Slot metadata

**[verified]** Nineteen fields on OS 2.5.1.

```json
{"channels":1,"samplerate":46875,"format":"s16","crc":2874448156,
 "sound.loopstart":-1,"sound.loopend":-1,"name":"micro kick",
 "sound.amplitude":100,"sound.playmode":"oneshot","sound.pan":0,
 "sound.pitch":0.00,"sound.rootnote":60,"time.mode":"off","sound.bpm":0.00,
 "sound.bars":1.00,"envelope.attack":0,"envelope.release":255,
 "sample.start":0,"sample.end":22412}
```

`name` is the human-readable name shown on the device — "micro kick" — which the
directory listing does not carry. Resolving a listing entry to a display name
requires this document.

Spans two pages for a typical slot.

### Slot-level trim points are new in 2.5

**[verified]** The published 2.0.5 schema has 17 fields and keeps trim points on
pads only. OS 2.5.1 adds `sample.start` and `sample.end` at slot level, growing
metadata page 2 from 4 to 40 bytes. This is the first published difference in
the OS 2.5 metadata schema.

**The unit is frames, not bytes.** Slot 1 is 44,824 bytes and reports
`sample.end: 22412` — exactly bytes ÷ 2, consistent with mono 16-bit — and the
default is the whole sample. Duration is `sample.end / samplerate`; 0.478 s for
slot 1. See [Audio format](audio-format.md).

The two levels record different things:

| Level | `sample.end` for slot 1 | Meaning |
|---|---|---|
| Slot | 22412 | Full extent of the loaded PCM |
| Pad | 26897 | Active playback sub-range within that extent |

In 2.0.5 only the pad-level values are stored. In 2.5.1 both are.

**Why 2.5 added them [inferred]:** 2.5 also made the device a class-compliant
USB audio endpoint. A USB audio host streaming from a slot needs the full sample
range without traversing a project/pad tree, so the slot record now carries the
extent as a first-class field. Both changes point at the sample engine being
reworked in that version.

## Pad metadata

**[verified]** Twelve fields, unchanged from OS 2.0.5.

```json
{"sym":343,"sound.playmode":"oneshot","sample.start":0,"sample.end":26897,
 "envelope.attack":0,"envelope.release":255,"sound.pitch":0.00,
 "sound.amplitude":100,"sound.pan":0,"sound.mutegroup":false,
 "time.mode":"off","midi.channel":0}
```

`sym` is the slot id loaded on the pad — resolve it against the `/sounds`
enumeration to get a name. A pad with no `sym` is empty.

Complete in a single page.

## Directory metadata

**[verified]** `METADATA GET` works on **directory** nodes, not just files.
Nobody had asked, and the first four hardware runs assumed they were empty. Two
of them carry real content.

### /sounds — capacity, and the accepted-input contract

```json
{
  "max_capacity": 62853120,
  "free_space_in_bytes": 20050800,
  "formats": [{
    "type": "pcm",
    "formats": [{
      "samplerate.range": [1, 65535],
      "samplerate.native": 46875,
      "channels": [1, 2],
      "format": ["s16"]
    }]
  }]
}
```

Free space is one read rather than a sum over the listing, and it is the number
an upload path needs to answer "does this fit".

**`channels: [1, 2]` is an input contract, not a storage format.** Every slot
observed on hardware is mono `s16` at 46875 Hz, and this document still
advertises stereo and a sample-rate range down to 1 Hz. It describes what the
device will *accept*; see [audio format](audio-format.md) for what it stores.

### `active` is a chain of node ids

**[verified]** `/projects` and each project's `groups` directory both carry an
`active` field, and each names the node one level down:

```json
/projects                {"active": 10000}    project 08
/projects/08/groups      {"active": 10400}    that project's group C
```

Both values are **node ids**, not ordinals: 10000 is project 08 and 10400 is its
group C under the formula in [address space](address-space.md#project-tree).
Confirmed by switching the device to group C by hand and re-reading.

Resolve them by matching the node formula rather than inverting it, and say what
you saw when an id matches nothing — an unfamiliar value rounded into a
plausible project or group is exactly the kind of confident wrong answer this
reference exists to prevent. `parseActiveProject()` and `parseActiveGroup()` in
`src/device.ts` do this.

**An inactive branch reports 0.** An unused project's `groups` returns
`{"active": 0}`, as does a group that is not the one selected. Zero means "not
here", not "the first one".

### The project tree carries nothing else

**[verified]** A **project** directory returns `{}` — three bytes, complete, on
the project the device was actually on at the time. A group directory returns
`{"active": …}` and nothing more.

What a **group's** `active` names is still **[unknown]**: by the pattern above it
should be the selected pad's node, but every group read so far has been an
inactive one reporting 0. Reading the *active* group's document settles it. See
[open questions](../open-questions.md).

## What is in neither schema

**[verified]** Neither document contains a reverse flag or any arpeggiator
field, despite both being headline OS 2.5 features. Wherever that state lives,
it is not in slot or pad metadata. **[unknown]** — see [Open questions](../open-questions.md).

**[verified] Tempo and sequencer patterns are not reachable over SysEx.** The
node space is fully mapped and contains only directories and pads; pad documents
hold per-sound parameters; and the directory documents above hold capacity and
UI pointers. The live project's own document is `{}`. A control read in the same
run — a pad returning its full twelve fields — is what distinguishes this from a
malformed request.

The consequence for anything built on this library: a backup assembled from this
protocol can hold samples, pad assignments and sound parameters, and **cannot**
hold a song. It has to say so.

## Write semantics

**[borrowed, 2.0.5]** Not verified here; the write tier is not implemented.

- Writes are partial-merge: send only the fields being changed.
- Enums must be **written** as strings even though the device **emits** them as
  integers in some contexts.
- `sound.playmode` is inert unless paired with the matching `envelope.release`
  in the same message.
- `sound.loopstart` / `sound.loopend` are trim points only, not auto-loop.
- A partial write to a pad node can re-sync all pad fields from the slot.

## Version baselines in code

`src/metadata.ts` ships the field lists as constants — `SLOT_FIELDS_2_0_5`,
`SLOT_FIELDS_ADDED_2_5`, `KNOWN_SLOT_FIELDS`, `KNOWN_PAD_FIELDS` — and
`novelFields()` reports anything a device returns that is not in the baseline.
That is how a future firmware's additions surface without a code change.

Assembly and assertions: `src/metadata.ts`, `src/__tests__/metadata.test.ts`.
