/**
 * Device-level state: what the filesystem holds, what it will accept, and
 * which project the device is currently on.
 *
 * Two directory nodes carry metadata documents, which every published source
 * and this library's own first four hardware runs assumed were empty. They are
 * not:
 *
 *   /sounds    max_capacity, free_space_in_bytes, and a `formats` block
 *   /projects  active: the node id of the project the device is on
 *   groups     active: the node id of the group that project is on
 *
 * `active` is a chain of node ids, each pointing one level down: /projects
 * names the live project, and that project's `groups` directory names the live
 * group. Verified on hardware with the device switched to group C, which
 * reported 10400 — project 08's group C under the node formula. An unused
 * project's `groups` reports 0.
 *
 * None of it is song state. The live project's own document is `{}`, which is
 * how we know tempo and sequencer patterns are not reachable over SysEx at
 * all. See docs/protocol/metadata-schemas.md.
 *
 * Safe tier: GREET, FILE_INIT and METADATA GET. Nothing is written.
 */

import { fileInit, greet } from './commands.js';
import { parseDeviceInfo, type DeviceInfo } from './decode.js';
import { groupNode, nodeId, projectNode, GROUPS, NODE, PROJECTS, type Group } from './ids.js';
import { readMetadata } from './metadata.js';
import type { Session } from './session.js';

/**
 * Named `StorageInfo` rather than `Storage`: consumers run in browsers where
 * `Storage` is a DOM global, and a barrel import that shadows it is a trap.
 */
export interface StorageInfo {
  /** Total bytes the sample filesystem holds. */
  capacity?: number;
  free?: number;
  used?: number;
  /** Fraction of capacity in use, 0..1. Absent unless both numbers arrived. */
  fraction?: number;
  /**
   * Channel counts the device says it ACCEPTS — which is not what it stores.
   * Every slot observed on hardware is mono s16 at 46875 Hz, and the document
   * still advertises `[1, 2]`. This is an input contract, not a format.
   */
  channels?: number[];
  sampleRateRange?: [number, number];
  nativeRate?: number;
}

export interface DeviceState {
  /** GREET. Carries the serial, among other things. */
  info?: DeviceInfo;
  storage: StorageInfo;
  /** Node id from `/projects.active`. */
  activeNode?: number;
  /** 1..9, resolved from the node id. Absent when it resolves to no project. */
  activeProject?: number;
  /** Set whenever a document could not be read; callers should surface it. */
  note?: string;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

/**
 * The `formats` value nests: `[{type, formats: [{...}]}]`. Only a `pcm` entry
 * has ever been seen; a shape we do not recognise yields undefined rather than
 * a guess.
 */
function readFormats(v: unknown): Pick<StorageInfo, 'channels' | 'sampleRateRange' | 'nativeRate'> {
  if (!Array.isArray(v)) return {};
  const pcm = v.find(
    (f) => f && typeof f === 'object' && (f as Record<string, unknown>)['type'] === 'pcm',
  );
  const inner = pcm && (pcm as Record<string, unknown>)['formats'];
  if (!Array.isArray(inner) || !inner.length) return {};
  const f = inner[0] as Record<string, unknown>;
  const range = f['samplerate.range'];
  const channels = f['channels'];
  return {
    channels: Array.isArray(channels)
      ? channels.filter((c): c is number => typeof c === 'number')
      : undefined,
    sampleRateRange:
      Array.isArray(range) && range.length === 2 && range.every((n) => typeof n === 'number')
        ? [range[0] as number, range[1] as number]
        : undefined,
    nativeRate: num(f['samplerate.native']),
  };
}

/** Parse the `/sounds` document. Capacity and free space are the useful pair. */
export function parseStorage(fields: Record<string, unknown> | null): StorageInfo {
  if (!fields) return {};
  const capacity = num(fields['max_capacity']);
  const free = num(fields['free_space_in_bytes']);
  const used = capacity !== undefined && free !== undefined ? capacity - free : undefined;
  return {
    capacity,
    free,
    used,
    fraction: capacity && used !== undefined ? used / capacity : undefined,
    ...readFormats(fields['formats']),
  };
}

/**
 * Resolve `/projects.active` to a project number by matching the node formula
 * rather than inverting it. An id matching no project yields the raw node and
 * no project number, so a caller can say what it saw instead of rounding an
 * unfamiliar value into a plausible wrong answer.
 */
export function parseActiveProject(fields: Record<string, unknown> | null): {
  activeNode?: number;
  activeProject?: number;
} {
  const activeNode = num(fields?.['active']);
  if (activeNode === undefined) return {};
  for (let p = 1; p <= PROJECTS; p++) {
    if (projectNode(p) === activeNode) return { activeNode, activeProject: p };
  }
  return { activeNode };
}

/**
 * Resolve a `groups` document's `active` to a group letter, the same way
 * `parseActiveProject` resolves a project: by matching the node formula rather
 * than inverting it. Needs the project, because the group nodes are relative to
 * it. A value of 0 — what an unused project reports — resolves to nothing.
 */
export function parseActiveGroup(
  fields: Record<string, unknown> | null,
  project: number,
): { activeGroupNode?: number; activeGroup?: Group } {
  const activeGroupNode = num(fields?.['active']);
  if (!activeGroupNode) return {};
  for (const g of GROUPS) {
    if (groupNode(project, g) === activeGroupNode) return { activeGroupNode, activeGroup: g };
  }
  return { activeGroupNode };
}

/** A GREET and two metadata reads. Well under a second on hardware. */
export async function readDeviceState(session: Session): Promise<DeviceState> {
  const hello = await session.request((id) => greet(id));
  const info = hello.parsed?.status === 0 ? parseDeviceInfo(hello.parsed.payload) : undefined;

  await session.request((id) => fileInit(id));

  const sounds = await readMetadata(session, nodeId(NODE.SOUNDS));
  const projects = await readMetadata(session, nodeId(NODE.ROOT));

  const notes: string[] = [];
  if (!info) notes.push('GREET did not answer, so the device could not be identified');
  if (!sounds.fields) notes.push(`/sounds: ${sounds.note ?? 'no document'}`);
  if (!projects.fields) notes.push(`/projects: ${projects.note ?? 'no document'}`);

  return {
    info,
    storage: parseStorage(sounds.fields),
    ...parseActiveProject(projects.fields),
    note: notes.length ? notes.join('; ') : undefined,
  };
}
