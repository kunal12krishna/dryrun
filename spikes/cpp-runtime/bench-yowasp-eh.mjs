// YoWASP clang 22 + the official wasi-sdk-34 sysroot's exception-enabled libc++.
import { runClang } from '@yowasp/clang';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FLAGS, loadCorpus, median, runWasi, shimHeader } from './common.mjs';

const SYSROOT = process.env.SYSROOT;
const EH = ['-fwasm-exceptions', '-mllvm', '-wasm-use-legacy-eh=false'];
// YoWASP's driver predates wasi-sdk's eh/noeh split, so point it at the eh variant explicitly.
const LAYOUT = [
  '-nostdinc++',
  '-isystem',
  'sysroot/include/wasm32-wasip1/eh/c++/v1',
  '-isystem',
  'sysroot/include/wasm32-wasip1/eh',
  '-Lsysroot/lib/wasm32-wasip1/eh',
];

/** Load a directory as a YoWASP Tree, skipping parts we would never ship. */
function tree(dir, skip) {
  const out = {};
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (skip(p, name)) continue;
    out[name] = statSync(p).isDirectory() ? tree(p, skip) : new Uint8Array(readFileSync(p));
  }
  return out;
}
const skip = (p, name) =>
  /wasm32-wasip(1-threads|2|3)/.test(p) ||
  name === 'noeh' ||
  name === 'llvm-lto' ||
  name.endsWith('.so') ||
  name === 'share';
const sysroot = tree(SYSROOT, skip);

let bytes = 0;
(function count(t) {
  for (const v of Object.values(t)) v instanceof Uint8Array ? (bytes += v.length) : count(v);
})(sysroot);
console.log('pruned sysroot bytes', bytes);

async function compile(code, extra = []) {
  let stderr = '';
  const t0 = performance.now();
  try {
    const out = await runClang(
      [
        'clang++',
        '--sysroot=sysroot',
        ...FLAGS,
        ...EH,
        ...LAYOUT,
        ...extra,
        'main.cpp',
        '-lunwind',
        '-o',
        'main.wasm',
      ],
      { 'main.cpp': code, shim: { bits: { 'stdc++.h': shimHeader } }, sysroot },
      {
        stdout: null,
        stderr: (b) => {
          if (b) stderr += new TextDecoder().decode(b);
        },
      },
    );
    return { ms: performance.now() - t0, wasm: out['main.wasm'], stderr };
  } catch (e) {
    return { ms: performance.now() - t0, wasm: null, stderr: stderr || String(e) };
  }
}

const results = {
  toolchain: '@yowasp/clang + wasi-sdk-34 eh sysroot',
  sysrootBytes: bytes,
  files: [],
};
const skipNames = (process.env.SKIP ?? '').split(',');
for (const f of loadCorpus().filter((f) => !skipNames.includes(f.name))) {
  const first = await compile(f.code);
  const warm = [];
  for (let i = 0; i < 3; i++) warm.push((await compile(f.code)).ms);
  const entry = {
    name: f.name,
    compiled: !!first.wasm,
    compileMs: Math.round(median(warm)),
    diagnostics: first.stderr.slice(0, 300),
  };
  if (first.wasm) {
    entry.wasmBytes = first.wasm.length;
    const run = await runWasi(first.wasm, f.stdin);
    Object.assign(entry, {
      runMs: Math.round(run.ms),
      exitCode: run.exitCode,
      outputMatches: run.stdout === f.expected,
    });
    if (!entry.outputMatches) entry.got = (run.stdout + run.stderr).slice(0, 200);
  }
  results.files.push(entry);
  console.log(JSON.stringify(entry));
}
writeFileSync('results-yowasp-eh.json', JSON.stringify(results, null, 2));
