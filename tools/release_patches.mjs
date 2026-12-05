import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBps } from '../site/patcher.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rom = resolve(process.argv[2] ?? join(root, 'Zoids Legacy (USA).gba'));
const PATCHES = [
  ['patch.bps', ['DECOMP, ENG SCRIPT \u00a9 J. MACATO \u00b7 AGPL-3.0']],
  ['patch-es.bps', ['ESP SCRIPT \u00a9 ELAWDK \u00b7 AGPL-3.0', 'DECOMP \u00a9 J. MACATO \u00b7 AGPL-3.0']],
];
const run = (command, args) => execFileSync(command, args, { cwd: root, stdio: 'inherit' });

run('python3', ['tools/build_site_patch.py', '--rom', rom]);
const source = new Uint8Array(readFileSync(rom));
const work = mkdtempSync(join(tmpdir(), 'legacy-release-'));
try {
  for (const [name, lines] of PATCHES) {
    const patch = join(root, 'site', name);
    const built = join(work, 'built.gba');
    const credited = join(work, 'credited.gba');
    writeFileSync(built, applyBps(source, new Uint8Array(readFileSync(patch))));
    run('node', ['tools/title_credit.mjs', built, credited, ...lines]);
    run('node', ['tools/make_bps.mjs', rom, credited, patch]);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
