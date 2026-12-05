import type { Transport } from '../session.js';
interface FakeOptions {
    /** Model a device where the page bytes do nothing — the pessimistic case. */
    ignoreOffset?: boolean;
    /** Override the metadata document, e.g. to test a short single-page one. */
    metadataDoc?: string;
    /** Deliver responses split into chunks of this size, as a fragmenting stack would. */
    chunkSize?: number;
    /** Commands to simply not answer. */
    silent?: number[];
    /** Emit one message nobody asked for. */
    unsolicited?: boolean;
}
/**
 * A device that replays real captures. Not an emulator — it knows nothing
 * about semantics. It exists so the ladder, the correlator and the report can
 * be exercised end to end before the hardware is in the room.
 */
export declare class FakeDevice implements Transport {
    private opts;
    private listeners;
    sent: Uint8Array[];
    constructor(opts?: FakeOptions);
    send(bytes: Uint8Array): void;
    /**
     * GET_INIT response for a node.
     * Audio file nodes (1–34 in the fake) return a small non-zero file size;
     * everything else (directory nodes like 0, 1000, 2000 and anything outside
     * the fake's range) returns fileSize=0, which the get-directory stage
     * interprets as "readable but no byte content" — the clean expected path.
     */
    private getInitReply;
    /** A JSON document longer than one 320-byte page, delivered in pieces. */
    private metadataPage;
    /** 34 samples, 21 to a page, addressed by PAGE index as the real device is. */
    private listPage;
    private reply;
    private deliver;
    onMessage(cb: (b: Uint8Array) => void): () => boolean;
}
/**
 * The fake delivers whole messages; reassembly is the transport's job, so for
 * fragmentation tests we wrap the fake in the same assembler the real
 * transport uses.
 */
export declare class Reassembling implements Transport {
    private inner;
    private assembler;
    private listeners;
    constructor(inner: Transport);
    send(b: Uint8Array): void;
    onMessage(cb: (b: Uint8Array) => void): () => boolean;
}
export {};
