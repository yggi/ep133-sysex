import { describe, expect, it } from 'vitest';
import { KNOWN_SLOT_FIELDS, novelFields, readMetadata } from '../metadata.js';
import { nodeId, slotId } from '../ids.js';
import { Session } from '../session.js';
import { FakeDevice } from '../testing/fake-device.js';

const SLOT = nodeId(slotId(1));

describe('readMetadata', () => {
  it('assembles a document that spans more than one page', async () => {
    const session = new Session(new FakeDevice());
    const md = await readMetadata(session, SLOT);

    expect(md.pages.length).toBeGreaterThan(1);
    expect(md.complete).toBe(true);
    expect(md.fields).not.toBeNull();
    expect(md.fields!['name']).toBe('micro kick');
    expect(md.fields!['samplerate']).toBe(46875);
    expect(md.pages[0].header).toBe('00 00');
    expect(md.pages[1].header).toBe('00 01');
  });

  it('stops after a single short page', async () => {
    const session = new Session(new FakeDevice({ metadataDoc: '{"sym":343}' }));
    const md = await readMetadata(session, SLOT);
    expect(md.pages).toHaveLength(1);
    expect(md.fields).toEqual({ sym: 343 });
  });

  it('reports a document that never closes rather than parsing garbage', async () => {
    const session = new Session(new FakeDevice({ metadataDoc: '{"truncated":' }));
    const md = await readMetadata(session, SLOT);
    expect(md.fields).toBeNull();
    expect(md.complete).toBe(false);
    expect(md.note).toMatch(/did not parse/);
  });

  it('flags fields the published 2.0.5 schema does not have', async () => {
    const session = new Session(new FakeDevice());
    const md = await readMetadata(session, SLOT);
    expect(novelFields(md.fields!, KNOWN_SLOT_FIELDS).sort()).toEqual(['arp.mode', 'sound.reverse']);
  });

  it('finds nothing novel in a document made only of known fields', () => {
    const fields = Object.fromEntries(KNOWN_SLOT_FIELDS.map((f) => [f, 0]));
    expect(novelFields(fields, KNOWN_SLOT_FIELDS)).toEqual([]);
  });
});
