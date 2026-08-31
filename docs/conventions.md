---
title: Conventions
summary: Confidence markers, frontmatter fields and link style used across this documentation.
tags: [meta]
updated: 2026-08-31
---

# Conventions

## Confidence markers

Every non-obvious claim carries a marker. The markers are the point of the
documentation: this describes a device whose protocol is not published, so the
difference between a measurement and a citation is load-bearing.

| Marker | Meaning |
|---|---|
| **[verified]** | Captured on hardware, or derived from a firmware file, and asserted by a test where a test is possible |
| **[borrowed]** | From published third-party reverse engineering, consistent with what is observed here, not independently checked |
| **[inferred]** | A reading of the evidence — plausible, not proven |
| **[disputed]** | Published sources contradict each other, or contradict the captures here |
| **[unknown]** | Not resolved by anyone, as far as is known |

Where a page's claims all share one confidence level, the marker sits on the
heading rather than on every sentence.

When the device disagrees with a document, the document is what is wrong.

## Provenance

**[verified] protocol claims** trace to a capture in [the trace
archive](../traces/README.md) and, where they are machine-checkable, to a test
in `src/__tests__/`. The chain is: trace file → fixture in
`src/testing/fixtures.ts` → assertion.

**[verified] firmware claims** derive from the `.tfw` files identified in
[[firmware-overview]], which Teenage Engineering distributes openly for updates. No
protection measure was circumvented to produce them; the encrypted image body is
never decrypted.

## Page frontmatter

Every page carries YAML frontmatter:

| Field | Required | Meaning |
|---|---|---|
| `title` | yes | Page title, as it appears in a link or index |
| `summary` | yes | One sentence; what the page settles |
| `tags` | yes | Topic tags — `protocol`, `firmware`, `security`, `hardware`, `meta`, `index` |
| `updated` | yes | ISO date of last substantive revision |
| `firmware` | where relevant | OS versions the page's claims are verified against |

## Links

Pages link to each other with wikilinks — `[[framing]]`, or `[[framing|the frame layout]]` when
the sentence needs different words. Targets are filenames without the extension,
and every filename in `docs/` is unique, so the folder layout can change without
rewriting links.

Wikilinks resolve in Obsidian, Quartz, Foam and similar tooling. GitHub's
repository view does not render them, so anything that must be clickable from
GitHub or npm — the root `README.md`, links from `docs/` out to `SAFETY.md` or
to source files — uses ordinary relative Markdown links instead.

## Voice

These pages state conclusions. The route to a conclusion appears only where it
is itself the evidence: the arithmetic that rules out a 9-byte packing stride,
the two-version diff that resolves the wrapper fields. Probe sessions, dead ends
and the order in which things were learned are not part of the record.

Anything still open lives in [[open-questions]], not scattered through the pages as
asides.
