import { createCompiler } from '@live-codes/clang-wasm';
import { createToolchain } from '@live-codes/clang-wasm/toolchain';
import { writeFileSync } from 'node:fs';
import { loadCorpus, median, shimHeader } from './common.mjs';

const WARM_REPS = 3;
const exceptions = process.argv.includes('--exceptions');
const results = { toolchain: '@live-codes/clang-wasm', exceptions, files: [] };

const tLoad = performance.now();
const toolchain = await createToolchain();
const compiler = await createCompiler('cpp', {
  std: 'gnu++17',
  compileArgs: ['-O2', '-Ishim'],
});
await compiler.run('int main(){}', '');
await toolchain.lock(async () => toolchain.addFile('shim/bits/stdc++.h', shimHeader));
results.loadAndFirstCompileMs = Math.round(performance.now() - tLoad);

const skip = (process.env.SKIP ?? '').split(',');
for (const f of loadCorpus().filter((f) => !skip.includes(f.name))) {
  const runs = [];
  for (let i = 0; i < WARM_REPS + 1; i++)
    runs.push(await compiler.run(`${f.code}\n// rep ${i} ${Math.random()}\n`, f.stdin)); // defeat the byte-identical cache
  const first = runs[0];
  const entry = {
    name: f.name,
    compiled: first.errors.length === 0,
    compileMs: Math.round(median(runs.slice(1).map((r) => r.compileMs))),
    firstCompileMs: first.compileMs,
    diagnostics: first.errors.join('\n').slice(0, 400),
  };
  if (entry.compiled) {
    entry.runMs = first.runMs;
    entry.exitCode = first.exitCode;
    entry.outputMatches = first.stdout === f.expected;
    if (!entry.outputMatches) entry.got = first.output.slice(0, 300);
  }
  results.files.push(entry);
  console.log(JSON.stringify(entry));
}
writeFileSync(`results-livecodes${exceptions ? '-eh' : ''}.json`, JSON.stringify(results, null, 2));
console.log('load + first compile ms', results.loadAndFirstCompileMs);
compiler.dispose();
toolchain.dispose();
