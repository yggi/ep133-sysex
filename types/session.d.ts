/**
 * Session layer: request/response correlation.
 *
 * Every published implementation sleeps 20-100ms between messages because it
 * models byte 6 as an opcode. It isn't — it carries a 12-bit request id that
 * the device echoes back with the request bit cleared. So a send is an async
 * call with a real timeout, and out-of-order or unsolicited traffic is
 * recognised as such instead of being mistaken for our reply.
 *
 * Unsolicited messages matter: the device broadcasts metadata after on-device
 * UI changes. They are surfaced, not swallowed.
 */
import { type ParsedMessage } from './frame.js';
import type { Command } from './commands.js';
/**
 * The one thing this library needs from its host: a way to put bytes on the
 * wire and a way to hear them come back. Web MIDI, node-midi, a socket, a
 * fake — the protocol does not care.
 */
export interface Transport {
    send(bytes: Uint8Array): void;
    /** Returns an unsubscribe function. Messages must be complete F0…F7. */
    onMessage(cb: (bytes: Uint8Array) => void): () => void;
}
export interface Exchange {
    command: string;
    sent: Uint8Array;
    received: Uint8Array | null;
    parsed: Extract<ParsedMessage, {
        kind: 'te';
    }> | null;
    elapsedMs: number;
    timedOut: boolean;
}
export declare class Session {
    private transport;
    private nextId;
    private pending;
    private unsolicited;
    /** One-shot sink for replies that carry no request id (universal inquiry). */
    private uncorrelated;
    private detach;
    constructor(transport: Transport);
    /** 12-bit id, wraps, skips ids currently in flight. */
    allocateId(): number;
    /** Fire and forget — for raw pokes where no reply is expected. */
    sendRaw(bytes: Uint8Array): void;
    request(build: (id: number) => Command, timeoutMs?: number): Promise<Exchange>;
    /**
     * Wait for a reply that carries no request id — the universal inquiry.
     * Routed through the single dispatch path so the answer is not also filed
     * as unsolicited traffic, which would make every run look like the device
     * volunteers messages when it does not.
     */
    awaitAny(send: () => void, timeoutMs?: number): Promise<Exchange>;
    takeUnsolicited(): Uint8Array[];
    get inFlight(): number;
    close(): void;
}
