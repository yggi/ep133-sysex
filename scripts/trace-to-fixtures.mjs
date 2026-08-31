#!/usr/bin/env node
/**
 * trace-to-fixtures — read a *.trace.json captured by the KO-Multitool probe
 * and print paste-ready fixture declarations for src/testing/fixtures.ts.
 *
 * It does not guess which fixture is which — it decodes each message's frame
 * enough to label it (direction, command, request id) and prints a `fromHex`
 * literal, so you can lift the ones a fixture needs and attribute them to the
 * trace file they came from.
 *
 *   node scripts/trace-to-fixtures.mjs traces/ko133-2.5.1-20260831102030.trace.json
 *
 * No dependencies; pure Node.
 */

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const path = process.argv[2];
if (!path) {
  console.error('usage: node scripts/trace-to-fixtures.mjs <file.trace.json>');
  process.exit(2);
}

const trace = JSON.parse(readFileSync(path, 'utf8'));
if (trace.schema !== 'ko133.trace/1') {
  console.error(`warning: unexpected schema "${trace.schema}", expected "ko133.trace/1"`);
}

const bytesOf = (hex) => hex.trim().split(/\s+/).map((h) => parseInt(h, 16));

const CMD = { 1: 'GREET', 2: 'ECHO', 3: 'DFU', 5: 'FILE', 127: 'PRODUCT_SPECIFIC' };
const FILE_OP = { 1: 'INIT', 2: 'PUT', 3: 'GET', 4: 'LIST', 5: 'PLAYBACK', 6: 'DELETE', 7: 'METADATA', 0x0b: 'STAT', 0x0c: 'MOVED' };

/** Decode just the frame header — enough to label a message. */
function label(bytes) {
  // Standard MIDI universal inquiry lives outside the TE frame.
  if (bytes[1] === 0x7e) return bytes[3] === 0x06 && bytes[4] === 0x01 ? 'universal-inquiry request' : 'universal-inquiry response';
  if (bytes[0] !== 0xf0 || bytes[1] !== 0x00 || bytes[2] !== 0x20 || bytes[3] !== 0x76) return 'non-TE message';

  const b6 = bytes[6];
  const isRequest = (b6 & 0x40) !== 0;
  const reqId = ((b6 & 0x1f) << 7) | (bytes[7] & 0x7f);
  const cmd = bytes[8];
  let name = CMD[cmd] ?? `cmd=${cmd}`;
  if (cmd === 5) {
    // FILE requests carry the op as the first payload byte. Responses do not
    // echo it at a fixed offset, so only label the op on the request side.
    if (isRequest) {
      const op = bytes[9];
      name = `FILE.${FILE_OP[op] ?? `op=0x${(op ?? 0).toString(16)}`}`;
    } else {
      name = 'FILE';
    }
  }
  return `${isRequest ? 'request ' : 'response'} ${name} (id ${reqId})`;
}

console.log(`// Transcribed from ${basename(path)}`);
if (trace.device) {
  const d = trace.device;
  console.log(`// Device ${d.product ?? '?'} ${d.sku ?? ''} OS ${d.osVersion ?? '?'} bl ${d.blVersion ?? '?'} — captured ${trace.capturedAt}`);
}
console.log(`// @source first-party (OS ${trace.device?.osVersion ?? '?'}, ${(trace.capturedAt ?? '').slice(0, 10)}) — ${basename(path)}`);
console.log('');

let i = 0;
for (const m of trace.messages) {
  const bytes = bytesOf(m.hex);
  const tag = `${m.dir.toUpperCase()} ${label(bytes)}`;
  const multiline = bytes.length > 16;
  console.log(`// [${i}] t=${m.t}ms  ${tag}`);
  if (multiline) {
    const rows = [];
    for (let j = 0; j < bytes.length; j += 8) {
      rows.push('  ' + bytes.slice(j, j + 8).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '));
    }
    console.log('export const MSG_' + i + ' = fromHex(`\n' + rows.join('\n') + '\n`);');
  } else {
    console.log(`export const MSG_${i} = fromHex('${m.hex}');`);
  }
  console.log('');
  i++;
}

console.error(`\n${i} messages. Rename MSG_n to the fixture role and keep the @source line above the group.`);
