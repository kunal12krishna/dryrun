import {
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  closeSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WASI } from 'node:wasi';

export const FLAGS = ['-std=gnu++17', '-O2', '-Ishim', '-Wl,-z,stack-size=67108864'];

export function loadCorpus() {
  return readdirSync('corpus')
    .filter((f) => f.endsWith('.cpp'))
    .sort()
    .map((f) => {
      const name = f.replace(/\.cpp$/, '');
      const stdinPath = join('corpus', `${name}.stdin`);
      return {
        name,
        code: readFileSync(join('corpus', f), 'utf8'),
        stdin: existsSync(stdinPath) ? readFileSync(stdinPath, 'utf8') : '',
        expected: readFileSync(join('expected', `${name}.out`), 'utf8'),
      };
    });
}

export const shimHeader = readFileSync('shim/bits/stdc++.h', 'utf8');

/** Run a wasi preview1 command module in Node, return { stdout, stderr, exitCode, ms }. */
export async function runWasi(bytes, stdin = '') {
  const dir = mkdtempSync(join(tmpdir(), 'dryrun-spike-'));
  writeFileSync(join(dir, 'in'), stdin);
  const fds = [
    openSync(join(dir, 'in'), 'r'),
    openSync(join(dir, 'out'), 'w'),
    openSync(join(dir, 'err'), 'w'),
  ];
  const wasi = new WASI({
    version: 'preview1',
    args: ['main'],
    stdin: fds[0],
    stdout: fds[1],
    stderr: fds[2],
    returnOnExit: true,
  });
  const module = await WebAssembly.compile(bytes);
  const instance = await WebAssembly.instantiate(module, {
    wasi_snapshot_preview1: wasi.wasiImport,
  });
  const t0 = performance.now();
  let exitCode;
  try {
    exitCode = wasi.start(instance);
  } catch (e) {
    exitCode = `trap: ${e.message}`;
  }
  const ms = performance.now() - t0;
  fds.forEach(closeSync);
  return {
    stdout: readFileSync(join(dir, 'out'), 'utf8'),
    stderr: readFileSync(join(dir, 'err'), 'utf8'),
    exitCode,
    ms,
  };
}

export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
