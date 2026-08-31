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

import { MAX_REQUEST_ID, parseMessage, type ParsedMessage } from './frame.js';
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
  parsed: Extract<ParsedMessage, { kind: 'te' }> | null;
  elapsedMs: number;
  timedOut: boolean;
}

export class Session {
  private nextId = 1;
  private pending = new Map<number, (msg: Uint8Array, parsed: ParsedMessage) => void>();
  private unsolicited: Uint8Array[] = [];
  /** One-shot sink for replies that carry no request id (universal inquiry). */
  private uncorrelated: ((msg: Uint8Array, parsed: ParsedMessage) => void) | null = null;
  private detach: () => void;

  constructor(private transport: Transport) {
    this.detach = transport.onMessage((bytes) => {
      const parsed = parseMessage(bytes);
      if (parsed.kind === 'te' && this.pending.has(parsed.requestId)) {
        const resolve = this.pending.get(parsed.requestId)!;
        this.pending.delete(parsed.requestId);
        resolve(bytes, parsed);
      } else if (this.uncorrelated) {
        const resolve = this.uncorrelated;
        this.uncorrelated = null;
        resolve(bytes, parsed);
      } else {
        this.unsolicited.push(bytes);
      }
    });
  }

  /** 12-bit id, wraps, skips ids currently in flight. */
  allocateId(): number {
    for (let i = 0; i <= MAX_REQUEST_ID; i++) {
      const id = this.nextId;
      this.nextId = this.nextId >= MAX_REQUEST_ID ? 1 : this.nextId + 1;
      if (!this.pending.has(id)) return id;
    }
    throw new Error('no free request id');
  }

  /** Fire and forget — for raw pokes where no reply is expected. */
  sendRaw(bytes: Uint8Array) {
    this.transport.send(bytes);
  }

  async request(build: (id: number) => Command, timeoutMs = 2000): Promise<Exchange> {
    const id = this.allocateId();
    const command = build(id);
    const t0 = performance.now();
    return new Promise<Exchange>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({
          command: command.name,
          sent: command.bytes,
          received: null,
          parsed: null,
          elapsedMs: Math.round(performance.now() - t0),
          timedOut: true,
        });
      }, timeoutMs);

      this.pending.set(id, (bytes, parsed) => {
        clearTimeout(timer);
        resolve({
          command: command.name,
          sent: command.bytes,
          received: bytes,
          parsed: parsed.kind === 'te' ? parsed : null,
          elapsedMs: Math.round(performance.now() - t0),
          timedOut: false,
        });
      });

      this.transport.send(command.bytes);
    });
  }

  /**
   * Wait for a reply that carries no request id — the universal inquiry.
   * Routed through the single dispatch path so the answer is not also filed
   * as unsolicited traffic, which would make every run look like the device
   * volunteers messages when it does not.
   */
  async awaitAny(send: () => void, timeoutMs = 2000): Promise<Exchange> {
    const t0 = performance.now();
    return new Promise<Exchange>((resolve) => {
      const timer = setTimeout(() => {
        this.uncorrelated = null;
        resolve({
          command: 'universal inquiry',
          sent: new Uint8Array(),
          received: null,
          parsed: null,
          elapsedMs: Math.round(performance.now() - t0),
          timedOut: true,
        });
      }, timeoutMs);

      this.uncorrelated = (bytes, parsed) => {
        clearTimeout(timer);
        resolve({
          command: 'universal inquiry',
          sent: new Uint8Array(),
          received: bytes,
          parsed: parsed.kind === 'te' ? parsed : null,
          elapsedMs: Math.round(performance.now() - t0),
          timedOut: false,
        });
      };
      send();
    });
  }

  takeUnsolicited(): Uint8Array[] {
    const out = this.unsolicited;
    this.unsolicited = [];
    return out;
  }

  get inFlight(): number {
    return this.pending.size;
  }

  close() {
    this.detach();
    this.pending.clear();
  }
}
