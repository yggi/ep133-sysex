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
import { type DeviceInfo } from './decode.js';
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
export declare function parseStorage(fields: Record<string, unknown> | null): Storage;
/**
 * Resolve `/projects.active` to a project number by matching the library's node
 * formula, rather than inverting it here. An id that matches no project yields
 * undefined — the app then leaves the selector alone instead of jumping
 * somewhere arbitrary.
 */
export declare function parseActiveProject(fields: Record<string, unknown> | null): {
    activeNode?: number;
    activeProject?: number;
};
/**
 * A GREET and two metadata reads. Safe tier, nothing written, well under a
 * second. GREET is here for the serial: it is what keys the local cache, and
 * two devices sharing one cache would show each other's sample names.
 */
export declare function readDeviceState(session: Session): Promise<DeviceState>;
