import {
  compareComplexity,
  formatComplexity,
  type ComplexityClass,
  type JsonValue,
  type LanguageRuntime,
  type RecursionLimit,
  type RunOutcome,
} from '@dryrun/core';
import { generateInput, SHAPE_LABEL, type InputPlan, type Shape } from '@dryrun/gen';
import { DEFAULT_FIT, fitComplexity, predict, TIME_FIT, type FitResult } from './fit';

export type Mode = 'time' | 'ops';

export type StopReason =
  'max-size' | 'time-cap' | 'budget' | 'recursion-limit' | 'error' | 'cancelled';

export interface ComplexityPoint {
  n: number;
  /** Seconds per call (time mode) or operations (ops mode), slowest shape at this size. */
  y: number;
  shape: Shape;
}

export interface Budget {
  allowed: ComplexityClass;
  maxSize: number;
  label: string;
}

export interface ComplexityResult {
  mode: Mode;
  sizeParam: string;
  points: ComplexityPoint[];
  /** The slowest input shape found, and what each shape measured at the probe size. */
  worstShape: Shape;
  shapeProbe: { n: number; results: { shape: Shape; y: number }[] };
  fit: FitResult | null;
  stop: {
    reason: StopReason;
    /** The size that triggered the stop, if a size did. */
    atN?: number;
    detail: string;
    /** For recursion stops: whose limit and what it was (ADR 009). */
    recursion?: { source: 'language-limit' | 'browser-stack'; limit?: number };
  };
  /** True when the ladder stopped before the constraint maximum because of a limit. */
  extrapolated: boolean;
  largestMeasuredN: number;
  /** Time mode only: the fitted model's prediction at the constraint maximum. */
  estimateAtMax?: { n: number; seconds: number; tooSlow: boolean };
  budget?: Budget & { verdict: 'fits' | 'too-slow' | 'borderline' | 'unknown' };
  elapsedMs: number;
}

export type Measurer = Pick<LanguageRuntime, 'time' | 'countOps'>;

export interface AnalyzeOptions {
  mode: Mode;
  plan: InputPlan;
  budget?: Budget;
  recursion: RecursionLimit;
  /** Language of the solution, to pick which recursion limit applies before a crash. */
  language: 'python' | 'cpp';
  /** Wall-clock budget for the whole analysis. */
  totalSeconds?: number;
  /** Stop climbing once a single call takes longer than this (spec: 2 s). */
  perCallCapSeconds?: number;
  seed?: number;
  signal?: AbortSignal;
  onProgress?: (p: {
    phase: 'shapes' | 'ladder' | 'fitting';
    n?: number;
    done: number;
    total: number;
  }) => void;
}

/** Geometric sizes from the minimum up to the constraint maximum, at least 8 when possible. */
export function sizeLadder(minN: number, maxN: number): number[] {
  const lo = Math.max(1, minN);
  if (maxN <= lo) return [lo];
  if (maxN <= 64) {
    // Small ranges (exponential solutions): evenly spaced integers.
    const count = Math.min(10, maxN - lo + 1);
    const step = (maxN - lo) / (count - 1);
    return [...new Set(Array.from({ length: count }, (_, i) => Math.round(lo + i * step)))];
  }
  const start = Math.max(lo, 16);
  const ratio = (maxN / start) ** (1 / 7) < 2 ? Math.max(1.25, (maxN / start) ** (1 / 7)) : 2;
  const out: number[] = [];
  for (let n = start; n < maxN; n = Math.max(n + 1, Math.round(n * ratio))) out.push(n);
  out.push(maxN);
  return out;
}

const RECURSION_MARGIN = 0.85;

export async function analyzeComplexity(
  runtime: Measurer,
  options: AnalyzeOptions,
): Promise<ComplexityResult> {
  const started = performance.now();
  const { plan, mode, signal } = options;
  const totalSeconds = options.totalSeconds ?? 30;
  const capSeconds = options.perCallCapSeconds ?? 2;
  const seed = options.seed ?? 20261209;
  if (!plan.sizeParam) throw new Error('Nothing in the signature can grow with n.');
  const remaining = () => totalSeconds - (performance.now() - started) / 1000;

  const ladder = sizeLadder(plan.minN, plan.maxN);
  const inputsFor = (n: number, shape: Shape, k = 0): JsonValue[] =>
    generateInput(plan, n, shape, seed + n * 31 + k);

  /** One measurement: median seconds (time) or ops (ops) for a size and shape. */
  const measure = async (
    n: number,
    shape: Shape,
  ): Promise<{ y: number; depth?: number } | { error: RunOutcome; depth?: number }> => {
    const input = [inputsFor(n, shape)];
    if (mode === 'ops') {
      const [r] = await runtime.countOps(input, { timeoutMs: Math.max(5000, remaining() * 1000) });
      if (!r) return { error: { kind: 'crashed', message: 'No result' } };
      return r.ok ? { y: r.ops, depth: r.maxDepth } : { error: r.error, depth: r.maxDepth };
    }
    const [r] = await runtime.time(input, {
      reps: 5,
      minBlockSeconds: 0.005,
      budgetSeconds: Math.max(1, remaining()),
      timeoutMs: Math.max(5000, (capSeconds * 7 + 2) * 1000),
    });
    if (!r) return { error: { kind: 'crashed', message: 'No result' } };
    return r.ok ? { y: r.seconds } : { error: r.error };
  };

  // 1. Which shape is slowest? Probe at a mid-ladder size.
  const probeN =
    ladder[Math.min(ladder.length - 1, Math.floor(ladder.length / 2))] ?? ladder[0] ?? 1;
  const shapeResults: { shape: Shape; y: number }[] = [];
  let probeError: RunOutcome | undefined;
  for (const [i, shape] of plan.shapes.entries()) {
    options.onProgress?.({ phase: 'shapes', n: probeN, done: i, total: plan.shapes.length });
    const r = await measure(probeN, shape);
    if ('error' in r) {
      probeError ??= r.error;
      continue;
    }
    shapeResults.push({ shape, y: r.y });
  }
  shapeResults.sort((a, b) => b.y - a.y);
  const worst = shapeResults[0]?.shape ?? plan.shapes[0] ?? 'random';
  const keep = shapeResults
    .filter((s) => s.y >= 0.67 * (shapeResults[0]?.y ?? 0))
    .slice(0, 2)
    .map((s) => s.shape);
  const shapes = keep.length > 0 ? keep : [worst];

  // 2. Recursion depth trend (time mode measures it with two cheap counted runs).
  let depthTrend: { n: number; d: number }[] = [];
  if (mode === 'time' && ladder.length >= 2) {
    const sizes = ladder.slice(0, 2);
    const counted = await runtime.countOps(
      sizes.map((n) => inputsFor(n, worst)),
      { timeoutMs: 15000 },
    );
    depthTrend = counted.map((c, i) => ({ n: sizes[i] ?? 0, d: c.maxDepth }));
  }
  const languageLimit = options.recursion.languageLimit;
  const stackLimit = options.language === 'cpp' ? options.recursion.browserStackDepth : undefined;
  const activeLimit = stackLimit ?? languageLimit;
  const predictDepth = (n: number): number | null => {
    const [a, b] = depthTrend.slice(-2);
    if (!a || !b || b.d <= 2 || b.n === a.n) return null;
    const e = Math.log(Math.max(b.d, 1) / Math.max(a.d, 1)) / Math.log(b.n / a.n);
    return b.d * (n / b.n) ** Math.max(0, e);
  };

  // 3. Climb the ladder.
  const points: ComplexityPoint[] = [];
  let lastStepWall = 0;
  let stop: ComplexityResult['stop'] = {
    reason: 'max-size',
    detail: 'Reached the largest size the constraints allow.',
  };

  for (const [i, n] of ladder.entries()) {
    if (signal?.aborted) {
      stop = { reason: 'cancelled', detail: 'Cancelled.' };
      break;
    }
    options.onProgress?.({ phase: 'ladder', n, done: i, total: ladder.length });

    const predicted = predictDepth(n);
    if (predicted !== null && predicted > RECURSION_MARGIN * activeLimit) {
      stop = recursionStop(
        n,
        options.language,
        stackLimit !== undefined ? 'browser-stack' : 'language-limit',
        activeLimit,
      );
      break;
    }
    if (points.length >= 3) {
      const quick = fitComplexity(points.map((p) => ({ n: p.n, y: p.y })));
      const prev = points[points.length - 1] as ComplexityPoint;
      const expectedWall =
        lastStepWall * (predict(quick.best, n) / Math.max(predict(quick.best, prev.n), 1e-12));
      if (expectedWall > remaining()) {
        stop = {
          reason: 'budget',
          atN: n,
          detail: `Measuring n = ${n.toLocaleString('en-US')} would take about ${expectedWall.toFixed(0)} s, more than the ${totalSeconds} s analysis budget has left.`,
        };
        break;
      }
    }
    if (mode === 'time' && points.length >= 3) {
      const quick = fitComplexity(points.map((p) => ({ n: p.n, y: p.y })));
      const expected = predict(quick.best, n);
      if (expected > capSeconds) {
        stop = {
          reason: 'time-cap',
          atN: n,
          detail: `A single call at n = ${n.toLocaleString('en-US')} would take about ${expected.toFixed(1)} s, over the ${capSeconds} s cap.`,
        };
        break;
      }
      if (expected * shapes.length * 7 > remaining()) {
        stop = {
          reason: 'budget',
          atN: n,
          detail: `The ${totalSeconds} s analysis budget ran out before n = ${n.toLocaleString('en-US')}.`,
        };
        break;
      }
    }

    const stepStarted = performance.now();
    let slowest: ComplexityPoint | null = null;
    let failure: { error: RunOutcome; depth?: number } | null = null;
    for (const shape of shapes) {
      const r = await measure(n, shape);
      if ('error' in r) {
        failure = r;
        break;
      }
      if (r.depth !== undefined) depthTrend.push({ n, d: r.depth });
      if (!slowest || r.y > slowest.y) slowest = { n, y: r.y, shape };
    }
    if (failure) {
      stop = stopForError(
        failure.error,
        n,
        options.language,
        languageLimit,
        options.recursion.browserStackDepth,
      );
      break;
    }
    if (slowest) points.push(slowest);
    lastStepWall = (performance.now() - stepStarted) / 1000;
    if (mode === 'time' && slowest && slowest.y > capSeconds) {
      stop = {
        reason: 'time-cap',
        atN: n,
        detail: `One call at n = ${n.toLocaleString('en-US')} took ${slowest.y.toFixed(2)} s.`,
      };
      break;
    }
    if (remaining() <= 0) {
      stop = { reason: 'budget', atN: n, detail: `The ${totalSeconds} s analysis budget ran out.` };
      break;
    }
  }
  if (points.length === 0 && probeError && stop.reason === 'max-size') {
    stop = stopForError(
      probeError,
      probeN,
      options.language,
      languageLimit,
      options.recursion.browserStackDepth,
    );
  }

  options.onProgress?.({ phase: 'fitting', done: ladder.length, total: ladder.length });
  const fit =
    points.length >= 2
      ? fitComplexity(
          points.map((p) => ({ n: p.n, y: p.y })),
          undefined,
          mode === 'time' ? TIME_FIT : DEFAULT_FIT,
        )
      : null;
  const largestMeasuredN = points[points.length - 1]?.n ?? 0;
  const extrapolated =
    stop.reason !== 'max-size' && stop.reason !== 'cancelled' && largestMeasuredN < plan.maxN;

  const result: ComplexityResult = {
    mode,
    sizeParam: plan.sizeParam,
    points,
    worstShape: worst,
    shapeProbe: { n: probeN, results: shapeResults },
    fit,
    stop,
    extrapolated,
    largestMeasuredN,
    elapsedMs: performance.now() - started,
  };

  if (fit && mode === 'time' && plan.maxN > 0) {
    const seconds = predict(fit.best, plan.maxN);
    result.estimateAtMax = { n: plan.maxN, seconds, tooSlow: seconds > capSeconds };
  }
  if (options.budget) {
    let verdict: 'fits' | 'too-slow' | 'borderline' | 'unknown' = 'unknown';
    if (fit && !fit.inconclusive) {
      const over = fit.tieGroup.map((c) => compareComplexity(c, options.budget?.allowed ?? c) > 0);
      verdict = over.every(Boolean) ? 'too-slow' : over.some(Boolean) ? 'borderline' : 'fits';
    }
    result.budget = { ...options.budget, verdict };
  }
  return result;
}

function recursionStop(
  n: number,
  language: 'python' | 'cpp',
  source: 'language-limit' | 'browser-stack',
  limit: number | undefined,
): ComplexityResult['stop'] {
  const limitText =
    limit !== undefined ? ` (about ${Math.round(limit).toLocaleString('en-US')} calls)` : '';
  const detail =
    source === 'language-limit' && language === 'python'
      ? `Stopped before n = ${n.toLocaleString('en-US')}: the recursion would pass Python's recursion limit${limitText}. Raise it with sys.setrecursionlimit to measure further.`
      : `Stopped before n = ${n.toLocaleString('en-US')}: the recursion would go deeper than this browser allows${limitText}.`;
  return {
    reason: 'recursion-limit',
    atN: n,
    detail,
    recursion: { source, ...(limit !== undefined ? { limit } : {}) },
  };
}

function stopForError(
  error: RunOutcome,
  n: number,
  language: 'python' | 'cpp',
  languageLimit: number,
  browserStackDepth: number | undefined,
): ComplexityResult['stop'] {
  if (error.kind === 'recursion') {
    const limit = error.source === 'language-limit' ? languageLimit : browserStackDepth;
    return recursionStop(n, language, error.source, error.limit ?? limit);
  }
  if (error.kind === 'timeout')
    return {
      reason: 'time-cap',
      atN: n,
      detail: `A call at n = ${n.toLocaleString('en-US')} didn't finish in time.`,
    };
  if (error.kind === 'crashed')
    return recursionStop(n, language, 'browser-stack', browserStackDepth);
  const message = error.kind === 'runtime-error' ? error.message : 'unexpected result';
  return {
    reason: 'error',
    atN: n,
    detail: `Your solution raised ${message} on a generated input of size ${n.toLocaleString('en-US')}. If the problem promises something the constraints don't say (sorted, distinct, connected), the generator may have broken it.`,
  };
}

/** One-line verdict for the chip: "O(n log n) · 94% confident". */
export function verdictLabel(result: ComplexityResult): string {
  if (!result.fit) return 'Not enough measurements';
  if (result.fit.inconclusive) return 'Inconclusive';
  const pct = Math.round(result.fit.confidence * 100);
  return `${formatComplexity(result.fit.best.cls)} · ${pct}% confident`;
}

export { SHAPE_LABEL };
