// Lifted from yggi/webmidi tools/types.test.ts @ 7acb327, as a script: the library's tests typecheck with no host
// types, so this check, which needs Node's, runs beside them in `npm run verify`.
// types/ is what `npm run types` writes from src/: written again into a scratch directory and compared file by file.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const files = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
const out = mkdtempSync(join(tmpdir(), 'ep133-sysex-types-'));
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.types.json', '--outDir', out]);
const fresh = files(out).map((f) => relative(out, f)).sort();
const kept = files('types').map((f) => relative('types', f)).sort();
const stale = [
  ...fresh.filter((f) => !kept.includes(f)).map((f) => `missing ${f}`),
  ...kept.filter((f) => !fresh.includes(f)).map((f) => `extra ${f}`),
  ...fresh.filter((f) => kept.includes(f) && readFileSync(join('types', f), 'utf8') !== readFileSync(join(out, f), 'utf8')).map((f) => `changed ${f}`),
];
if (stale.length) {
  console.error(`types/ is stale; run \`npm run types\`:\n  ${stale.join('\n  ')}`);
  process.exit(1);
}
console.log(`types/ is fresh (${fresh.length} files)`);
