/**
 * The library: samples with their real names, and what is actually on the pads.
 *
 * A directory listing only gives "001.pcm" and a byte count. The name a person
 * recognises — "micro kick" — lives in the slot's metadata document, one read
 * per sample. On a device holding 340 samples that is a few hundred round
 * trips, so this is a progress-reporting, abortable pass rather than something
 * done inline.
 */

import { GROUPS, nodeId, padLabel, padNode, padNum, type Group, type PadNum } from './ids.js';
import type { DirEntry } from './decode.js';
import { readMetadata } from './metadata.js';
import type { Session } from './session.js';

export interface SampleInfo {
  node: number;
  file: string;
  bytes: number;
  name?: string;
  frames?: number;
  start?: number;
  end?: number;
  seconds?: number;
  error?: string;
}

const SAMPLE_RATE = 46875;

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

export function describeSample(entry: DirEntry, fields: Record<string, unknown> | null): SampleInfo {
  const info: SampleInfo = { node: entry.node, file: entry.name, bytes: entry.size };
  if (!fields) return info;
  info.name = str(fields['name']);
  info.start = num(fields['sample.start']);
  info.end = num(fields['sample.end']);
  const rate = num(fields['samplerate']) ?? SAMPLE_RATE;
  // sample.end is in frames, and defaults to the whole sample: bytes / 2.
  info.frames = info.end ?? Math.floor(entry.size / 2);
  info.seconds = info.frames / rate;
  return info;
}

export interface LoadProgress {
  done: number;
  total: number;
  current?: string;
}

/**
 * Read metadata for each entry. Sequential on purpose: the device is a small
 * embedded target and we have no evidence it tolerates overlapping requests.
 */
export async function loadSampleInfo(
  session: Session,
  entries: DirEntry[],
  onProgress?: (p: LoadProgress) => void,
  signal?: { aborted: boolean },
): Promise<SampleInfo[]> {
  const out: SampleInfo[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (signal?.aborted) break;
    const entry = entries[i];
    const md = await readMetadata(session, nodeId(entry.node));
    const info = describeSample(entry, md.fields);
    if (!md.fields) info.error = md.note ?? 'no metadata';
    out.push(info);
    onProgress?.({ done: i + 1, total: entries.length, current: info.name ?? entry.name });
  }
  return out;
}

export interface PadInfo {
  pad: PadNum;
  label: string;
  node: number;
  /** Slot id assigned to this pad, from `sym`. Absent means empty. */
  slot?: number;
  sampleName?: string;
  start?: number;
  end?: number;
  playmode?: string;
  error?: string;
}

/** Read all 12 pads of one group. One metadata read each, all safe-tier. */
export async function readGroup(
  session: Session,
  project: number,
  group: Group,
  names?: Map<number, string>,
  onProgress?: (p: LoadProgress) => void,
): Promise<PadInfo[]> {
  const out: PadInfo[] = [];
  for (let n = 1; n <= 12; n++) {
    const pad = padNum(n);
    const node = padNode(project, group, pad);
    const md = await readMetadata(session, node);
    const info: PadInfo = { pad, label: padLabel(pad), node };
    if (md.fields) {
      info.slot = num(md.fields['sym']);
      info.start = num(md.fields['sample.start']);
      info.end = num(md.fields['sample.end']);
      info.playmode = str(md.fields['sound.playmode']);
      if (info.slot !== undefined) info.sampleName = names?.get(info.slot);
    } else {
      info.error = md.note ?? 'no metadata';
    }
    out.push(info);
    onProgress?.({ done: n, total: 12, current: info.label });
  }
  return out;
}

/** Every group of a project, in order. */
export async function readProject(
  session: Session,
  project: number,
  names?: Map<number, string>,
  onProgress?: (p: LoadProgress) => void,
): Promise<Record<Group, PadInfo[]>> {
  const result = {} as Record<Group, PadInfo[]>;
  let done = 0;
  for (const g of GROUPS) {
    result[g] = await readGroup(session, project, g, names, (p) =>
      onProgress?.({ done: done + p.done, total: 48, current: `${g}${p.current}` }),
    );
    done += 12;
  }
  return result;
}

export function nameIndex(samples: SampleInfo[]): Map<number, string> {
  return new Map(samples.filter((s) => s.name).map((s) => [s.node, s.name!] as const));
}

/** The 4x3 grid in the order the pads are physically laid out. */
export function padGrid(pads: PadInfo[]): PadInfo[][] {
  return [pads.slice(0, 3), pads.slice(3, 6), pads.slice(6, 9), pads.slice(9, 12)];
}
