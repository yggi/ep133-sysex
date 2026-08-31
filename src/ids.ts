/**
 * Two addressing namespaces that look identical and are not.
 *
 *   SlotId  1..999  — audio data, global across projects
 *   NodeId          — the device's filesystem: dirs, projects, groups, pads
 *
 * And two numbering conventions for the same physical 4x3 pad grid:
 *
 *   PadNum   top-down, left-right:  1 = "7" (top-left) .. 12 = "ENTER"
 *   PadLabel what is printed on the device: 7 8 9 / 4 5 6 / 1 2 3 / . 0 ENTER
 *
 * Node addressing uses PadNum (top-down). Both published community specs
 * agree on that, but they contradict each other about which convention the
 * project TAR's `pads/x/pNN` filenames use — see
 * docs/protocol/address-space.md. Until we
 * verify it ourselves, TarPos stays a separate branded type so the two can
 * never be mixed by accident.
 *
 * Branded types make the classic footgun (assigning to the wrong physical
 * pad) a compile error rather than a silent surprise on the device.
 */

export type SlotId = number & { readonly __brand: 'SlotId' };
export type NodeId = number & { readonly __brand: 'NodeId' };
export type PadNum = number & { readonly __brand: 'PadNum' };
export type TarPos = number & { readonly __brand: 'TarPos' };

export const MAX_SLOT = 999;
export const PROJECTS = 9;

export function slotId(n: number): SlotId {
  if (!Number.isInteger(n) || n < 1 || n > MAX_SLOT) {
    throw new RangeError(`slot ${n} outside 1..${MAX_SLOT}`);
  }
  return n as SlotId;
}

export function nodeId(n: number): NodeId {
  if (!Number.isInteger(n) || n < 0 || n > 0xffff) {
    throw new RangeError(`node ${n} outside 16-bit range`);
  }
  return n as NodeId;
}

/** Well-known nodes. */
export const NODE = {
  SOUNDS: nodeId(1000),
  ROOT: nodeId(2000),
} as const;

export type Group = 'A' | 'B' | 'C' | 'D';
const GROUP_INDEX: Record<Group, number> = { A: 0, B: 1, C: 2, D: 3 };

/** Project N (1..9) directory node. */
export function projectNode(project: number): NodeId {
  if (!Number.isInteger(project) || project < 1 || project > PROJECTS) {
    throw new RangeError(`project ${project} outside 1..${PROJECTS}`);
  }
  return nodeId(3000 + (project - 1) * 1000);
}

/**
 * Each project directory contains exactly one child: a "groups" directory at
 * project + 100. Groups A-D sit at project + 200/300/400/500, and pads hang
 * off those. Verified on OS 2.5.1: LIST(3000) returns only node 3100 "groups",
 * and STAT(3201) reports parent 3200.
 */
export function groupsNode(project: number): NodeId {
  return nodeId(projectNode(project) + 100);
}

export function groupNode(project: number, group: Group): NodeId {
  return nodeId(projectNode(project) + 200 + GROUP_INDEX[group] * 100);
}

export const GROUPS: Group[] = ['A', 'B', 'C', 'D'];

/** pad node = 3200 + (project-1)*1000 + groupIndex*100 + padNum */
export function padNode(project: number, group: Group, pad: PadNum): NodeId {
  return nodeId(projectNode(project) + 200 + GROUP_INDEX[group] * 100 + pad);
}

const PAD_LABELS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'ENTER'] as const;

export function padNum(n: number): PadNum {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new RangeError(`pad ${n} outside 1..12`);
  return n as PadNum;
}

export function tarPos(n: number): TarPos {
  if (!Number.isInteger(n) || n < 1 || n > 12) throw new RangeError(`tar pos ${n} outside 1..12`);
  return n as TarPos;
}

/** The label printed on the physical pad. */
export function padLabel(pad: PadNum): string {
  return PAD_LABELS[pad - 1];
}

/** Find a PadNum from what the user sees on the device. */
export function padFromLabel(label: string): PadNum {
  const i = PAD_LABELS.indexOf(label.toUpperCase() as (typeof PAD_LABELS)[number]);
  if (i < 0) throw new RangeError(`no pad labelled ${label}`);
  return padNum(i + 1);
}

/** Row inversion between the two conventions. Self-inverse. UNVERIFIED — see header. */
export function padNumToTarPos(pad: PadNum): TarPos {
  const row = Math.floor((pad - 1) / 3);
  const col = (pad - 1) % 3;
  return tarPos((3 - row) * 3 + col + 1);
}

export function tarPosToPadNum(pos: TarPos): PadNum {
  const row = Math.floor((pos - 1) / 3);
  const col = (pos - 1) % 3;
  return padNum((3 - row) * 3 + col + 1);
}
