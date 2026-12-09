// Experiment: strip flags and a precompiled bits/stdc++.h, on YoWASP + eh sysroot.
import { runClang } from '@yowasp/clang';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FLAGS, loadCorpus, median, runWasi, shimHeader } from './common.mjs';

function tree(dir, skip) {
  const out = {};
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (skip(p, name)) continue;
    out[name] = statSync(p).isDirectory() ? tree(p, skip) : new Uint8Array(readFileSync(p));
  }
  return out;
}
const sysroot = tree(
  process.env.SYSROOT,
  (p, n) =>
    /wasm32-wasip(1-threads|2|3)/.test(p) ||
    n === 'noeh' ||
    n === 'llvm-lto' ||
    n.endsWith('.so') ||
    n === 'share',
);
const CXX = [
  '-std=gnu++17',
  '-O2',
  '-Ishim',
  '-fwasm-exceptions',
  '-mllvm',
  '-wasm-use-legacy-eh=false',
  '-nostdinc++',
  '-isystem',
  'sysroot/include/wasm32-wasip1/eh/c++/v1',
  '-isystem',
  'sysroot/include/wasm32-wasip1/eh',
];
const LINK = [
  '-Lsysroot/lib/wasm32-wasip1/eh',
  '-lunwind',
  '-Wl,-z,stack-size=67108864',
  '-Wl,--gc-sections',
  '-Wl,--strip-all',
];
const files = (extra) => ({ shim: { bits: { 'stdc++.h': shimHeader } }, sysroot, ...extra });
const err = { stdout: null, stderr: null };

async function timed(args, tree) {
  const t0 = performance.now();
  try {
    return {
      ms: performance.now() - t0,
      out: await runClang(['clang++', '--sysroot=sysroot', ...args], tree, err),
      t0,
    };
  } catch (e) {
    return { ms: performance.now() - t0, out: null, error: String(e) };
  }
}

// 1. Build the PCH once.
let t0 = performance.now();
const pchOut = await runClang(
  [
    'clang++',
    '--sysroot=sysroot',
    ...CXX,
    '-x',
    'c++-header',
    'shim/bits/stdc++.h',
    '-o',
    'stdcxx.pch',
  ],
  files({}),
  err,
);
const pch = pchOut['stdcxx.pch'];
console.log('pch build ms', Math.round(performance.now() - t0), 'pch bytes', pch.length);

// 2. Measure each corpus file: compile-only (-c) with and without PCH, and full link with strip.
const rows = [];
for (const f of loadCorpus().filter((f) => f.name !== '08_deep_recursion')) {
  const measure = async (args, extraFiles) => {
    const xs = [];
    let last;
    for (let i = 0; i < 3; i++) {
      const s = performance.now();
      last = await runClang(
        ['clang++', '--sysroot=sysroot', ...args],
        files({ 'main.cpp': f.code, ...extraFiles }),
        err,
      ).catch((e) => ({ error: String(e) }));
      xs.push(performance.now() - s);
    }
    return { ms: Math.round(median(xs)), last };
  };
  const plainObj = await measure([...CXX, '-c', 'main.cpp', '-o', 'main.o'], {});
  const pchObj = await measure(
    [...CXX, '-include-pch', 'stdcxx.pch', '-c', 'main.cpp', '-o', 'main.o'],
    { 'stdcxx.pch': pch },
  );
  const linked = await measure(
    [...CXX, '-include-pch', 'stdcxx.pch', 'main.cpp', ...LINK, '-o', 'main.wasm'],
    { 'stdcxx.pch': pch },
  );
  const wasm = linked.last?.['main.wasm'];
  const run = wasm ? await runWasi(wasm, f.stdin) : null;
  const row = {
    name: f.name,
    compileOnlyMs: plainObj.ms,
    compileOnlyWithPchMs: pchObj.ms,
    fullBuildWithPchMs: linked.ms,
    wasmBytes: wasm?.length,
    outputMatches: run?.stdout === f.expected,
    error: linked.last?.error?.slice(0, 200),
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
// 3. Baseline: an empty TU, to see fixed per-call overhead (sysroot copy into the VFS, driver).
const empty = [];
for (let i = 0; i < 3; i++) {
  const s = performance.now();
  await runClang(
    ['clang++', '--sysroot=sysroot', '-c', 'e.cpp', '-o', 'e.o'],
    files({ 'e.cpp': 'int x;' }),
    err,
  );
  empty.push(performance.now() - s);
}
console.log('empty TU compile ms', Math.round(median(empty)));
