/**
 * Validation suite (spec §6.2): run the detector on reference functions of known complexity and
 * enforce an accuracy floor. CI gates on operation-count mode, which is deterministic; timing mode
 * is reported but not gated (shared runners are noisy). See ADR 006.
 *
 *   pnpm exec vitest run packages/complexity/src/validation.test.ts
 *   COMPLEXITY_MODE=time WRITE_VALIDATION=1 pnpm exec vitest run packages/complexity/src/validation.test.ts
 */
import { complexityBudget, parseConstraints } from '@dryrun/approach';
import { createSignatureParser, pickEntryPoint, type SignatureParser } from '@dryrun/lang';
import { planInputs } from '@dryrun/gen';
import { PythonHarness } from '@dryrun/runtime-python/harness';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loadPyodide } from 'pyodide';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeComplexity, type Mode } from './analyze';
import { parseFixture } from './fixtures';

const MODE = (process.env.COMPLEXITY_MODE ?? 'ops') as Mode;
/**
 * Accuracy floors, set from the first honest runs (2026-12-09: ops 97.2% exact; time 86.1% exact,
 * 91.7% within tie) with one fixture of margin, and only ever raised. CI gates ops mode.
 */
const FLOOR: Record<Mode, { exact: number; withinTie: number }> = {
  ops: { exact: 0.94, withinTie: 0.94 },
  time: { exact: 0.8, withinTie: 0.88 },
};

const require = createRequire(import.meta.url);
const dir = join(import.meta.dirname, '../fixtures/python');
let parser: SignatureParser;
let harness: PythonHarness;

beforeAll(async () => {
  parser = await createSignatureParser({
    runtime: () =>
      new Uint8Array(readFileSync(require.resolve('web-tree-sitter/web-tree-sitter.wasm'))),
    grammar: () =>
      new Uint8Array(readFileSync(require.resolve('tree-sitter-python/tree-sitter-python.wasm'))),
  });
  harness = PythonHarness.create(await loadPyodide(), { jspi: false });
}, 60_000);

describe(`complexity validation (python, ${MODE} mode)`, () => {
  it(
    'meets the accuracy floor',
    async () => {
      const rows: {
        name: string;
        expected: string;
        got: string | null;
        exact: boolean;
        withinTie: boolean;
        [k: string]: unknown;
      }[] = [];
      const only = process.env.FIXTURES?.split(',');
      for (const file of readdirSync(dir)
        .filter((f) => f.endsWith('.py') && (!only || only.includes(f.replace(/\.py$/, ''))))
        .sort()) {
        const fx = parseFixture(file.replace(/\.py$/, ''), readFileSync(join(dir, file), 'utf8'));
        const entry = pickEntryPoint(parser.detect('python', fx.code));
        if (!entry) throw new Error(`${fx.name}: no entry point`);
        const parsed = parseConstraints(fx.constraints);
        const budget = complexityBudget(parsed.constraints);
        const plan = planInputs(entry, parsed.constraints, {
          notes: parsed.notes,
          aliases: parsed.aliases,
          ...(budget ? { sizeVariable: budget.sizeVariable } : {}),
        });
        const prepared = await harness.prepare(fx.code, entry);
        if (!prepared.ok) throw new Error(`${fx.name}: ${JSON.stringify(prepared.diagnostics)}`);
        let result;
        try {
          result = await analyzeComplexity(
            { time: (i, o) => harness.time(i, o), countOps: (i) => harness.countOps(i) },
            {
              mode: MODE,
              plan,
              language: 'python',
              recursion: { languageLimit: await harness.recursionLimit(), jspi: false },
              totalSeconds: MODE === 'ops' ? 12 : 20,
            },
          );
        } catch (e) {
          // A runtime crash is a result, not a test-runner failure: record it and start fresh.
          console.log(`✗ ${fx.name.padEnd(26)} CRASHED: ${String(e).slice(0, 120)}`);
          rows.push({
            name: fx.name,
            expected: fx.expected,
            got: null,
            exact: false,
            withinTie: false,
            crashed: true,
          });
          harness = PythonHarness.create(await loadPyodide(), { jspi: false });
          continue;
        }
        const got = result.fit?.best.cls ?? null;
        const ok = (c: string | null) =>
          c !== null && (c === fx.expected || fx.accept.includes(c as never));
        const row = {
          name: fx.name,
          expected: fx.expected,
          got,
          exact: ok(got),
          withinTie: (result.fit?.tieGroup ?? []).some((c) => ok(c)),
          confidence: result.fit ? Math.round(result.fit.confidence * 100) : 0,
          tieGroup: result.fit?.tieGroup ?? [],
          inconclusive: result.fit?.inconclusive ?? true,
          worstShape: result.worstShape,
          stop: result.stop.reason,
          largestN: result.largestMeasuredN,
          points: result.points.length,
          series: result.points.map((p) => [p.n, Number(p.y.toPrecision(4))]),
          seconds: Math.round(result.elapsedMs / 100) / 10,
        };
        rows.push(row);
        console.log(
          `${row.exact ? '✓' : row.withinTie ? '~' : '✗'} ${fx.name.padEnd(26)} expected ${fx.expected.padEnd(10)} got ${String(got).padEnd(10)} ${String(row.confidence).padStart(3)}%  [${row.tieGroup.join(', ')}] stop=${row.stop} n≤${row.largestN} (${row.seconds}s)`,
        );
      }
      const exact = rows.filter((r) => r.exact).length / rows.length;
      const withinTie = rows.filter((r) => r.withinTie).length / rows.length;
      console.log(
        `\n${MODE}: exact ${(exact * 100).toFixed(1)}%, within tie group ${(withinTie * 100).toFixed(1)}% of ${rows.length}`,
      );
      if (process.env.WRITE_VALIDATION) {
        const out = join(import.meta.dirname, '../validation');
        mkdirSync(out, { recursive: true });
        writeFileSync(
          join(out, `python-${MODE}.json`),
          `${JSON.stringify({ mode: MODE, exact, withinTie, rows }, null, 2)}\n`,
        );
      }
      if (!only) expect(rows.length).toBeGreaterThanOrEqual(30);
      expect(exact).toBeGreaterThanOrEqual(FLOOR[MODE].exact);
      expect(withinTie).toBeGreaterThanOrEqual(FLOOR[MODE].withinTie);
    },
    30 * 60_000,
  );
});
