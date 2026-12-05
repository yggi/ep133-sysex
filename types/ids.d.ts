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
export type SlotId = number & {
    readonly __brand: 'SlotId';
};
export type NodeId = number & {
    readonly __brand: 'NodeId';
};
export type PadNum = number & {
    readonly __brand: 'PadNum';
};
export type TarPos = number & {
    readonly __brand: 'TarPos';
};
export declare const MAX_SLOT = 999;
export declare const PROJECTS = 9;
export declare function slotId(n: number): SlotId;
export declare function nodeId(n: number): NodeId;
/** Well-known nodes. */
export declare const NODE: {
    readonly SOUNDS: NodeId;
    readonly ROOT: NodeId;
};
export type Group = 'A' | 'B' | 'C' | 'D';
/** Project N (1..9) directory node. */
export declare function projectNode(project: number): NodeId;
/**
 * Each project directory contains exactly one child: a "groups" directory at
 * project + 100. Groups A-D sit at project + 200/300/400/500, and pads hang
 * off those. Verified on OS 2.5.1: LIST(3000) returns only node 3100 "groups",
 * and STAT(3201) reports parent 3200.
 */
export declare function groupsNode(project: number): NodeId;
export declare function groupNode(project: number, group: Group): NodeId;
export declare const GROUPS: Group[];
/** pad node = 3200 + (project-1)*1000 + groupIndex*100 + padNum */
export declare function padNode(project: number, group: Group, pad: PadNum): NodeId;
export declare function padNum(n: number): PadNum;
export declare function tarPos(n: number): TarPos;
/** The label printed on the physical pad. */
export declare function padLabel(pad: PadNum): string;
/** Find a PadNum from what the user sees on the device. */
export declare function padFromLabel(label: string): PadNum;
/** Row inversion between the two conventions. Self-inverse. UNVERIFIED — see header. */
export declare function padNumToTarPos(pad: PadNum): TarPos;
export declare function tarPosToPadNum(pos: TarPos): PadNum;
