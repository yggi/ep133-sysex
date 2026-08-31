import { Cmd, parseMessage, SysexAssembler } from '../frame.js';
import { pack7 } from '../packing.js';
import type { Transport } from '../session.js';
import * as fx from './fixtures.js';

/** Rewrite a captured response so its request id matches what we just sent. */
function retarget(response: Uint8Array, requestId: number): Uint8Array {
  const out = response.slice();
  out[6] = 0x20 | ((requestId >> 7) & 0x1f);
  out[7] = requestId & 0x7f;
  return out;
}

const ascii = (t: string) => Uint8Array.from(t, (c) => c.charCodeAt(0));

const DEFAULT_DOC =
  '{"channels":1,"samplerate":46875,"format":"s16","name":"micro kick",' +
  '"sound.amplitude":100,"sound.playmode":"oneshot","sound.pan":0,"sound.pitch":0.00,' +
  '"sound.rootnote":60,"time.mode":"off","sound.bpm":0.00,"sound.bars":1.00,' +
  '"envelope.attack":0,"envelope.release":255,"sound.loopstart":-1,"sound.loopend":-1,' +
  '"crc":2874448156,"sound.reverse":false,"arp.mode":"off"}';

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
export class FakeDevice implements Transport {
  private listeners = new Set<(b: Uint8Array) => void>();
  sent: Uint8Array[] = [];

  constructor(private opts: FakeOptions = {}) {}

  send(bytes: Uint8Array) {
    this.sent.push(bytes);
    const parsed = parseMessage(bytes);

    if (parsed.kind === 'universal') {
      queueMicrotask(() => this.deliver(fx.UNIVERSAL_INQUIRY_RESPONSE));
      return;
    }
    if (parsed.kind !== 'te') return;
    if (this.opts.silent?.includes(parsed.cmd)) return;

    let response: Uint8Array | null = null;
    if (parsed.cmd === Cmd.GREET) response = retarget(fx.GREET_RESPONSE, parsed.requestId);
    else if (parsed.cmd === Cmd.FILE) {
      const p = parsed.payload;
      const op = p[0];
      if (op === 0x04) {
        const page = (p[1] << 8) | p[2];
        response = this.listPage(parsed.requestId, page);
      } else if (op === 0x0b) response = retarget(fx.STAT_PROJECT1_RESPONSE, parsed.requestId);
      else if (op === 0x01) response = retarget(fx.STAT_PROJECT1_RESPONSE, parsed.requestId);
      else if (op === 0x07 && p[1] === 0x02) {
        // Without the page word the real device answers `33 40` and no JSON.
        if (p.length === 4) response = this.reply(parsed.requestId, 0x00, Uint8Array.from([0x33, 0x40]));
        else response = this.metadataPage(parsed.requestId, (p[4] << 8) | p[5]);
      } else if (op === 0x03 && p[1] === 0x00) {
        // GET_INIT (with or without extraArgs — same response shape)
        const nodeId = (p[2] << 8) | p[3];
        response = this.getInitReply(parsed.requestId, nodeId);
      } else if (op === 0x03 && p[1] === 0x01) {
        // GET_DATA — always EOF (page=0, no data)
        response = this.reply(parsed.requestId, 0x00, Uint8Array.from([0x00, 0x00]));
      } else if (op === 0x05) {
        // PLAYBACK START or STOP — always OK, no payload
        response = this.reply(parsed.requestId, 0x00, new Uint8Array(0));
      }
    }
    if (!response) return;
    const msg = response;
    queueMicrotask(() => {
      if (this.opts.unsolicited) this.deliver(fx.GREET_RESPONSE); // wrong id on purpose
      this.deliver(msg);
    });
  }

  /**
   * GET_INIT response for a node.
   * Audio file nodes (1–34 in the fake) return a small non-zero file size;
   * everything else (directory nodes like 0, 1000, 2000 and anything outside
   * the fake's range) returns fileSize=0, which the get-directory stage
   * interprets as "readable but no byte content" — the clean expected path.
   */
  private getInitReply(requestId: number, nodeId: number): Uint8Array {
    const isFile = nodeId >= 1 && nodeId <= 34;
    const flags = isFile ? 0x1d : 0x0e;
    const size = isFile ? 40000 + nodeId : 0;
    const name = isFile ? `${String(nodeId).padStart(3, '0')}.pcm` : '';
    const nameBytes = Array.from(name, (c) => c.charCodeAt(0));
    const raw = Uint8Array.from([
      (nodeId >> 8) & 0xff, nodeId & 0xff,
      flags,
      (size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff,
      ...nameBytes, 0x00,
    ]);
    return this.reply(requestId, 0x00, raw);
  }

  /** A JSON document longer than one 320-byte page, delivered in pieces. */
  private metadataPage(requestId: number, page: number): Uint8Array {
    const doc = this.opts.metadataDoc ?? DEFAULT_DOC;
    const body = doc + '\u0000';
    const start = page * 320;
    const chunk = body.slice(start, start + 320);
    const raw = Uint8Array.from([(page >> 8) & 0xff, page & 0xff, ...ascii(chunk)]);
    return this.reply(requestId, 0x00, raw);
  }

  /** 34 samples, 21 to a page, addressed by PAGE index as the real device is. */
  private listPage(requestId: number, page: number): Uint8Array {
    const TOTAL = 34;
    const PER_PAGE = 21;
    const start = (this.opts.ignoreOffset ? 0 : page) * PER_PAGE;
    const raw: number[] = [0x00, 0x00];
    for (let i = start; i < Math.min(start + PER_PAGE, TOTAL); i++) {
      const node = i + 1;
      const name = `${String(node).padStart(3, '0')}.pcm`;
      const size = 40000 + node;
      raw.push(
        (node >> 8) & 0xff, node & 0xff,
        0x1d,
        (size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff,
        ...Array.from(name, (c) => c.charCodeAt(0)),
        0x00,
      );
    }
    return this.reply(requestId, 0x00, Uint8Array.from(raw));
  }

  private reply(requestId: number, status: number, raw: Uint8Array): Uint8Array {
    const packed = pack7(raw);
    const out = new Uint8Array(10 + packed.length + 1);
    out.set([0xf0, 0x00, 0x20, 0x76, 0x33, 0x40], 0);
    out[6] = 0x20 | ((requestId >> 7) & 0x1f);
    out[7] = requestId & 0x7f;
    out[8] = Cmd.FILE;
    out[9] = status;
    out.set(packed, 10);
    out[out.length - 1] = 0xf7;
    return out;
  }

  private deliver(msg: Uint8Array) {
    const size = this.opts.chunkSize ?? msg.length;
    for (let i = 0; i < msg.length; i += size) {
      const chunk = msg.slice(i, i + size);
      for (const cb of this.listeners) cb(chunk);
    }
  }

  onMessage(cb: (b: Uint8Array) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}

/**
 * The fake delivers whole messages; reassembly is the transport's job, so for
 * fragmentation tests we wrap the fake in the same assembler the real
 * transport uses.
 */
export class Reassembling implements Transport {
  private assembler = new SysexAssembler();
  private listeners = new Set<(b: Uint8Array) => void>();
  constructor(private inner: Transport) {
    inner.onMessage((chunk) => {
      for (const msg of this.assembler.push(chunk)) for (const cb of this.listeners) cb(msg);
    });
  }
  send(b: Uint8Array) {
    this.inner.send(b);
  }
  onMessage(cb: (b: Uint8Array) => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}

