# Safety

Two people have wedged an EP-133 doing exactly what this repository does, and
one corrupted a device badly enough to need a flash format that survived power
cycling. The rules below are not caution for its own sake; they are the
community's paid-for experience.

## Capability tiers

Every command carries a `tier`. The tier is part of the type, not a comment.

| Tier | Commands | Gate |
|---|---|---|
| **safe** | `GREET`, `FILE_INIT`, `LIST`, `STAT`, `PLAY` | Always available |
| **write** | metadata SET, upload, pad assign | Deliberate connect |
| **destructive** | `DELETE`, project import | Explicit per-session arming |
| **forbidden** | `DFU`, speculative `READ_OPEN`, write-init on unmapped nodes | Not implemented at all |

The probe build implements the safe tier only. Absence is a stronger guarantee
than a disabled button.

Before designing anything in the write tier, read [failure modes and
guardrails](docs/firmware/bricking-and-guardrails.md) — it ranks what is
recoverable, and lists the six constraints a data-write tier needs built in from
the start rather than added afterwards.

## Rules

1. `STAT` is safe for any node. It is the only operation we point at an
   address we do not already understand.
2. Never open a file (`03 00`) without a clean `STAT` for that node first.
   Speculative opens accumulate state inside the device.
3. Never `FILE_INIT` in write mode against an unmapped node.
4. On any error state, **power-cycle** the device. Unplugging USB does not
   clear its internal state.
5. Never synthesize a `.ppak` from scratch. Patch a real backup. The one
   attempt to build one from spec produced a persistent `ERROR CLOCK 43`.
6. Back up before anything in the write tier. Every time.

Rule 6 has a floor worth knowing: the bootloader enforces no rollback counter,
so an official signed image is always a way back — as long as the bootloader
itself still runs. See [how closed the device
is](docs/firmware/threat-model.md#rollback-is-unenforced).

## Report privacy

Device info includes a serial number. Reports redact it by default, because
their whole purpose is to be pasted somewhere else.
