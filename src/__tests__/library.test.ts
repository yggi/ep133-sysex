import { describe, expect, it } from 'vitest';
import { describeSample, nameIndex, padGrid, readGroup, loadSampleInfo } from '../model.js';
import { Session } from '../session.js';
import { FakeDevice } from '../testing/fake-device.js';

const entry = (node: number, name: string, size: number) => ({
  node, name, size, flags: 0x1d, isDir: false,
});

describe('describeSample', () => {
  it('uses sample.end as frames, matching the hardware observation', () => {
    // slot 1 on the real device: 44824 bytes, sample.end 22412
    const s = describeSample(entry(1, '001.pcm', 44824), {
      name: 'micro kick', samplerate: 46875, 'sample.start': 0, 'sample.end': 22412,
    });
    expect(s.name).toBe('micro kick');
    expect(s.frames).toBe(22412);
    expect(s.seconds).toBeCloseTo(0.478, 3);
  });

  it('falls back to bytes/2 when the document has no trim points', () => {
    const s = describeSample(entry(2, '002.pcm', 43270), { name: 'snare' });
    expect(s.frames).toBe(21635);
  });

  it('survives a slot with no metadata at all', () => {
    const s = describeSample(entry(3, '003.pcm', 100), null);
    expect(s.name).toBeUndefined();
    expect(s.file).toBe('003.pcm');
    expect(s.bytes).toBe(100);
  });
});

describe('loadSampleInfo', () => {
  it('reports progress and can be aborted mid-pass', async () => {
    const session = new Session(new FakeDevice());
    const entries = [entry(1, '001.pcm', 100), entry(2, '002.pcm', 200), entry(3, '003.pcm', 300)];
    const seen: number[] = [];
    const signal = { aborted: false };
    const out = await loadSampleInfo(
      session,
      entries,
      (p) => {
        seen.push(p.done);
        if (p.done === 2) signal.aborted = true;
      },
      signal,
    );
    expect(seen).toEqual([1, 2]);
    expect(out).toHaveLength(2);
  });
});

describe('pads', () => {
  it('reads a group of twelve and resolves slot ids to sample names', async () => {
    const session = new Session(new FakeDevice({ metadataDoc: '{"sym":343,"sound.playmode":"oneshot"}' }));
    const names = new Map([[343, 'micro kick']]);
    const pads = await readGroup(session, 1, 'A', names);

    expect(pads).toHaveLength(12);
    expect(pads[0]).toMatchObject({ label: '7', node: 3201, slot: 343, sampleName: 'micro kick' });
    expect(pads[11]).toMatchObject({ label: 'ENTER', node: 3212 });
  });

  it('lays pads out as the device does: 7 8 9 / 4 5 6 / 1 2 3 / . 0 ENTER', () => {
    const pads = Array.from({ length: 12 }, (_, i) => ({
      pad: (i + 1) as never, label: ['7','8','9','4','5','6','1','2','3','.','0','ENTER'][i], node: 3201 + i,
    }));
    expect(padGrid(pads).map((row) => row.map((p) => p.label))).toEqual([
      ['7', '8', '9'], ['4', '5', '6'], ['1', '2', '3'], ['.', '0', 'ENTER'],
    ]);
  });

  it('builds a name index only from slots that have names', () => {
    const idx = nameIndex([
      { node: 1, file: '001.pcm', bytes: 1, name: 'kick' },
      { node: 2, file: '002.pcm', bytes: 1 },
    ]);
    expect(idx.get(1)).toBe('kick');
    expect(idx.has(2)).toBe(false);
  });
});
