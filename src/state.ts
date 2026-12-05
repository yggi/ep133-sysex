// Lifted from yggi/KO-Multitool src/lib/device/state.ts @ 8b4b49e
/**
 * Live device state, read from the two directory documents the fifth hardware
 * run found.
 *
 * `/sounds` carries the filesystem's capacity and the formats it will accept;
 * `/projects` names the project the device is currently on. Both were assumed
 * empty until 2026-08-31 — see the fifth run in KO-Multitool's ROADMAP.md.
 *
 * Domain interpretation of a metadata document, as `model.ts` is; moved here
 * from KO-Multitool (yggi/ep133-sysex#4). The parsers are pure functions over
 * the fields `readMetadata` already returns. No byte layout is encoded here.
 */

import { fileInit, greet } from './commands.js';
import { parseDeviceInfo, type DeviceInfo } from './decode.js';
import { projectNode, NODE, PROJECTS } from './ids.js';
import { readMetadata } from './metadata.js';
import type { Session } from './session.js';

export interface Storage {
  /** Total bytes the sample filesystem holds. */
  capacity?: number;
  free?: number;
  used?: number;
  /** Fraction of capacity in use, 0..1. Absent unless both numbers arrived. */
  fraction?: number;
  /** What the device says it ACCEPTS, which is not what it stores. */
  channels?: number[];
  sampleRateRange?: [number, number];
  nativeRate?: number;
}

export interface DeviceState {
  /** GREET. Carries the serial, which keys the local cache and is never shown. */
  info?: DeviceInfo;
  storage: Storage;
  /** Node id from `/projects.active`. */
  activeNode?: number;
  /** 1..9, resolved from the node id. Absent if it resolved to nothing. */
  activeProject?: number;
  /** Set when a document could not be read; the caller should say so. */
  note?: string;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

/**
 * The `formats` value nests: [{type, formats: [{...}]}]. Only the pcm entry has
 * ever been seen, and a shape we do not recognise yields undefined rather than
 * a guess.
 */
function readFormats(v: unknown): Pick<Storage, 'channels' | 'sampleRateRange' | 'nativeRate'> {
  if (!Array.isArray(v)) return {};
  const pcm = v.find((f) => f && typeof f === 'object' && (f as Record<string, unknown>)['type'] === 'pcm');
  const inner = pcm && (pcm as Record<string, unknown>)['formats'];
  if (!Array.isArray(inner) || !inner.length) return {};
  const f = inner[0] as Record<string, unknown>;
  const range = f['samplerate.range'];
  const channels = f['channels'];
  return {
    channels: Array.isArray(channels) ? channels.filter((c): c is number => typeof c === 'number') : undefined,
    sampleRateRange:
      Array.isArray(range) && range.length === 2 && range.every((n) => typeof n === 'number')
        ? [range[0] as number, range[1] as number]
        : undefined,
    nativeRate: num(f['samplerate.native']),
  };
}

export function parseStorage(fields: Record<string, unknown> | null): Storage {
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
 * Resolve `/projects.active` to a project number by matching the library's node
 * formula, rather than inverting it here. An id that matches no project yields
 * undefined — the app then leaves the selector alone instead of jumping
 * somewhere arbitrary.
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
 * A GREET and two metadata reads. Safe tier, nothing written, well under a
 * second. GREET is here for the serial: it is what keys the local cache, and
 * two devices sharing one cache would show each other's sample names.
 */
export async function readDeviceState(session: Session): Promise<DeviceState> {
  const hello = await session.request((id) => greet(id));
  const info = hello.parsed?.status === 0 ? parseDeviceInfo(hello.parsed.payload) : undefined;

  await session.request((id) => fileInit(id));

  const sounds = await readMetadata(session, NODE.SOUNDS);
  const projects = await readMetadata(session, NODE.ROOT);

  const notes: string[] = [];
  if (!info) notes.push('GREET did not answer — the device cannot be identified, so nothing is cached');
  if (!sounds.fields) notes.push(`/sounds: ${sounds.note ?? 'no document'}`);
  if (!projects.fields) notes.push(`/projects: ${projects.note ?? 'no document'}`);

  return {
    info,
    storage: parseStorage(sounds.fields),
    ...parseActiveProject(projects.fields),
    note: notes.length ? notes.join('; ') : undefined,
  };
}
