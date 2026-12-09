// Runs the whole spike inside a module Web Worker: load clang, build the PCH, compile the corpus,
// run each program with a WASI shim, and probe recursion depth.
import { runClang } from '../node_modules/@yowasp/clang/gen/bundle.js';
import {
  WASI,
  File,
  OpenFile,
  ConsoleStdout,
} from '../node_modules/@bjorn3/browser_wasi_shim/dist/index.js';

const post = (m) => self.postMessage(m);
const NAMES = [
  '01_two_sum_hash',
  '02_dijkstra_pq',
  '03_recursive_lambda',
  '04_dp_grid_mod',
  '05_sliding_window',
  '06_segment_tree_100_lines',
  '07_sort_sets_maps',
  '08_deep_recursion',
  '09_exceptions',
  '10_stdin_bits_misc',
];

/** Minimal ustar reader -> YoWASP Tree. */
function untar(buf) {
  const bytes = new Uint8Array(buf);
  const root = {};
  const dec = new TextDecoder();
  const str = (o, n) => dec.decode(bytes.subarray(o, o + n)).replace(/\0.*$/s, '');
  for (let off = 0; off + 512 <= bytes.length;) {
    const name = str(off, 100);
    if (!name) break;
    const prefix = str(off + 345, 155);
    const size = parseInt(str(off + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(bytes[off + 156]);
    const full = (prefix ? `${prefix}/` : '') + name;
    if (type === '0' || type === '\0') {
      const parts = full.split('/').filter(Boolean);
      let dir = root;
      for (const p of parts.slice(0, -1)) dir = dir[p] ??= {};
      dir[parts.at(-1)] = bytes.slice(off + 512, off + 512 + size);
    }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return root;
}

const text = (url) => fetch(url).then((r) => (r.ok ? r.text() : null));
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
const quiet = { stdout: null, stderr: null };

async function runProgram(wasm, stdin) {
  let out = '';
  const dec = new TextDecoder();
  const fds = [
    new OpenFile(new File(new TextEncoder().encode(stdin))),
    ConsoleStdout.lineBuffered((l) => (out += `${l}\n`)),
    ConsoleStdout.lineBuffered((l) => (out += `${l}\n`)),
  ];
  const wasi = new WASI(['main'], [], fds, { debug: false });
  const module = await WebAssembly.compile(wasm);
  const instance = await WebAssembly.instantiate(module, {
    wasi_snapshot_preview1: wasi.wasiImport,
  });
  const t0 = performance.now();
  let exit;
  try {
    exit = wasi.start(instance);
  } catch (e) {
    exit = `trap: ${e.message}`;
  }
  void dec;
  return { out, exit, ms: performance.now() - t0 };
}

try {
  const t0 = performance.now();
  const shim = await text('../shim/bits/stdc++.h');
  const sysroot = untar(await (await fetch('../assets/eh-sysroot.tar')).arrayBuffer());
  const base = { shim: { bits: { 'stdc++.h': shim } }, sysroot };
  // First call downloads + instantiates clang.
  await runClang(['clang++', '--version'], {}, quiet);
  post({ stage: 'clang loaded', ms: Math.round(performance.now() - t0) });

  let s = performance.now();
  const pch = (
    await runClang(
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
      base,
      quiet,
    )
  )['stdcxx.pch'];
  post({ stage: 'pch built', ms: Math.round(performance.now() - s), bytes: pch.length });

  const rows = [];
  for (const name of NAMES) {
    const [code, stdin, expected] = await Promise.all([
      text(`../corpus/${name}.cpp`),
      text(`../corpus/${name}.stdin`),
      text(`../expected/${name}.out`),
    ]);
    const times = [];
    let wasm;
    for (let i = 0; i < 3; i++) {
      s = performance.now();
      try {
        wasm = (
          await runClang(
            [
              'clang++',
              '--sysroot=sysroot',
              ...CXX,
              '-include-pch',
              'stdcxx.pch',
              'main.cpp',
              ...LINK,
              '-o',
              'main.wasm',
            ],
            { ...base, 'stdcxx.pch': pch, 'main.cpp': code },
            quiet,
          )
        )['main.wasm'];
      } catch (e) {
        wasm = null;
      }
      times.push(performance.now() - s);
    }
    const row = {
      name,
      compileMs: Math.round(times.sort((a, b) => a - b)[1]),
      firstCompileMs: Math.round(times[0]),
    };
    if (wasm) {
      const r = await runProgram(wasm, stdin ?? '');
      Object.assign(row, {
        runMs: Math.round(r.ms),
        exit: r.exit,
        outputMatches: r.out === expected,
      });
      if (!row.outputMatches) row.got = r.out.slice(0, 120);
    } else row.compiled = false;
    rows.push(row);
    post(row);
  }

  // Recursion depth probe: the corpus-08 style DFS (work after the recursive call), at -O2 and -O0,
  // run normally and under JSPI (WebAssembly.promising runs wasm on a separate, growable stack).
  const probe = `#include <cstdio>\n#include <cstdlib>\n#include <vector>\nstd::vector<std::vector<int>> adj;\nlong long dfs(int u, int p){ long long s = u; for (int v : adj[u]) if (v != p) s += dfs(v, u); return s; }\nint main(int c, char** v){ int n = atoi(v[1]); adj.assign(n, {}); for (int i = 0; i + 1 < n; i++) { adj[i].push_back(i + 1); adj[i + 1].push_back(i); } printf("%lld\\n", dfs(0, -1)); }`;
  const depthFor = async (opt, jspi) => {
    const w = (
      await runClang(
        ['clang++', '--sysroot=sysroot', ...CXX, opt, 'p.cpp', ...LINK, '-o', 'p.wasm'],
        { ...base, 'p.cpp': probe },
        quiet,
      )
    )['p.wasm'];
    const mod = await WebAssembly.compile(w);
    const fits = async (n) => {
      const wasi = new WASI(
        ['p', String(n)],
        [],
        [
          new OpenFile(new File(new Uint8Array())),
          ConsoleStdout.lineBuffered(() => {}),
          ConsoleStdout.lineBuffered(() => {}),
        ],
      );
      const inst = await WebAssembly.instantiate(mod, { wasi_snapshot_preview1: wasi.wasiImport });
      try {
        if (jspi) {
          wasi.inst = inst;
          await WebAssembly.promising(inst.exports._start)();
        } else wasi.start(inst);
        return true;
      } catch (e) {
        return e && e.constructor && e.constructor.name === 'WASIProcExit' && e.code === 0;
      }
    };
    let lo = 100,
      hi = 4_000_000;
    if (!(await fits(lo))) return 0;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      if (await fits(mid)) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const depth = {
    O2: await depthFor('-O2', false),
    O0: await depthFor('-O0', false),
    jspiAvailable: typeof WebAssembly.promising === 'function',
  };
  if (depth.jspiAvailable) {
    depth.O2_jspi = await depthFor('-O2', true);
    depth.O0_jspi = await depthFor('-O0', true);
  }
  post({ stage: 'depth', ...depth });
  post({
    done: true,
    rows,
    depth,
    totalMs: Math.round(performance.now() - t0),
    userAgent: navigator.userAgent,
  });
} catch (e) {
  post({ done: true, fatal: String((e && e.stack) || e) });
}
