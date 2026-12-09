import { runClang } from '@yowasp/clang';
import { writeFileSync } from 'node:fs';
import { FLAGS, loadCorpus, median, runWasi, shimHeader } from './common.mjs';

const WARM_REPS = 3;
const results = { toolchain: '@yowasp/clang', files: [] };
const quiet = { stdout: null, stderr: null };

async function compile(code, extraFlags = []) {
  let stderr = '';
  const t0 = performance.now();
  try {
    const out = await runClang(
      ['clang++', ...FLAGS, '-fno-exceptions', ...extraFlags, 'main.cpp', '-o', 'main.wasm'],
      { 'main.cpp': code, shim: { bits: { 'stdc++.h': shimHeader } } },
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

// Load: the first compile includes fetching/instantiating clang.
const tLoad = performance.now();
await compile('int main(){}');
results.firstCompileIncludingLoadMs = Math.round(performance.now() - tLoad);

for (const f of loadCorpus()) {
  const first = await compile(f.code);
  const warm = [];
  for (let i = 0; i < WARM_REPS; i++) warm.push((await compile(f.code)).ms);
  const entry = {
    name: f.name,
    compiled: !!first.wasm,
    compileMs: Math.round(median(warm)),
    diagnostics: first.stderr.slice(0, 400),
  };
  if (first.wasm) {
    entry.wasmBytes = first.wasm.length;
    const run = await runWasi(first.wasm, f.stdin);
    entry.runMs = Math.round(run.ms);
    entry.exitCode = run.exitCode;
    entry.outputMatches = run.stdout === f.expected;
    if (!entry.outputMatches) entry.got = (run.stdout + run.stderr).slice(0, 300);
  }
  results.files.push(entry);
  console.log(JSON.stringify(entry));
}
writeFileSync('results-yowasp.json', JSON.stringify(results, null, 2));
console.log('first compile incl. load ms', results.firstCompileIncludingLoadMs);
