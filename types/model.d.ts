/**
 * The library: samples with their real names, and what is actually on the pads.
 *
 * A directory listing only gives "001.pcm" and a byte count. The name a person
 * recognises — "micro kick" — lives in the slot's metadata document, one read
 * per sample. On a device holding 340 samples that is a few hundred round
 * trips, so this is a progress-reporting, abortable pass rather than something
 * done inline.
 */
import { type Group, type PadNum } from './ids.js';
import type { DirEntry } from './decode.js';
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
export declare function describeSample(entry: DirEntry, fields: Record<string, unknown> | null): SampleInfo;
export interface LoadProgress {
    done: number;
    total: number;
    current?: string;
}
/**
 * Read metadata for each entry. Sequential on purpose: the device is a small
 * embedded target and we have no evidence it tolerates overlapping requests.
 */
export declare function loadSampleInfo(session: Session, entries: DirEntry[], onProgress?: (p: LoadProgress) => void, signal?: {
    aborted: boolean;
}): Promise<SampleInfo[]>;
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
export declare function readGroup(session: Session, project: number, group: Group, names?: Map<number, string>, onProgress?: (p: LoadProgress) => void): Promise<PadInfo[]>;
/** Every group of a project, in order. */
export declare function readProject(session: Session, project: number, names?: Map<number, string>, onProgress?: (p: LoadProgress) => void): Promise<Record<Group, PadInfo[]>>;
export declare function nameIndex(samples: SampleInfo[]): Map<number, string>;
/** The 4x3 grid in the order the pads are physically laid out. */
export declare function padGrid(pads: PadInfo[]): PadInfo[][];
