import { analyzeComplexity } from '@dryrun/complexity';
import {
  LANGUAGE_LABEL,
  type DetectedFunction,
  type JsonValue,
  type Problem,
  type RuntimeInfo,
} from '@dryrun/core';
import { planInputs } from '@dryrun/gen';
import { useApp } from '../state/store';
import { selectEntry, useSession, type ExampleResult } from '../state/session';
import { compareOutput } from './compare';
import { createPythonProbeWorker, python } from './runtimes';
import { ensureSignatures } from './signatures';

const RUN_TIMEOUT_MS = 5000;

let loading: Promise<RuntimeInfo> | null = null;

/** Load Python (once), reporting real download progress to the session store. */
export function ensurePython(): Promise<RuntimeInfo> {
  if (python.loaded && python.runtimeInfo) return Promise.resolve(python.runtimeInfo);
  loading ??= (async () => {
    const setRuntime = (patch: Partial<ReturnType<typeof useSession.getState>['runtime']>) =>
      useSession.setState((s) => ({ runtime: { ...s.runtime, ...patch } }));
    setRuntime({ status: 'loading', error: null });
    try {
      const info = await python.load((progress) => setRuntime({ progress }));
      setRuntime({ status: 'ready', info, progress: null });
      scheduleStackProbe();
      return info;
    } catch (e) {
      setRuntime({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      throw e;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

let probeScheduled = false;
/** ADR 009: measure the browser's stack once per browser version, in the background. */
function scheduleStackProbe(): void {
  if (probeScheduled) return;
  probeScheduled = true;
  const start = () =>
    void python.probeBrowserStack(createPythonProbeWorker).then((depth) =>
      useSession.setState((s) => ({
        runtime: s.runtime.info
          ? {
              ...s.runtime,
              info: {
                ...s.runtime.info,
                recursion: { ...s.runtime.info.recursion, browserStackDepth: depth },
              },
            }
          : s.runtime,
      })),
    );
  if ('requestIdleCallback' in globalThis) requestIdleCallback(start, { timeout: 10_000 });
  else setTimeout(start, 3000);
}

function currentCode() {
  const { language, code } = useApp.getState();
  return { language, code: code[language] };
}

function requirePython(action: string): boolean {
  const { language } = useApp.getState();
  if (language === 'python') return true;
  useApp
    .getState()
    .notify(
      `${action} in ${LANGUAGE_LABEL[language]} arrives in M2. Switch to Python to try it now.`,
    );
  return false;
}

async function prepareCurrent(entry: DetectedFunction): Promise<boolean> {
  const { code } = currentCode();
  const prepared = await python.prepare({ code, entry });
  if (!prepared.ok) {
    useSession.setState((s) => ({
      run: {
        ...s.run,
        status: 'done',
        results: [],
        diagnostics: prepared.diagnostics,
        message: null,
      },
    }));
    return false;
  }
  useSession.setState((s) => ({ run: { ...s.run, diagnostics: [] } }));
  return true;
}

/** Arguments for an example in signature order: by name, falling back to position. */
export function exampleArgs(
  problem: Problem,
  index: number,
  entry: DetectedFunction,
): JsonValue[] | null {
  const example = problem.examples[index];
  if (!example) return null;
  const byName = new Map(example.inputs.map((i) => [i.name, i.value]));
  if (entry.params.every((p) => byName.has(p.name)))
    return entry.params.map((p) => byName.get(p.name) as JsonValue);
  if (example.inputs.length === entry.params.length) return example.inputs.map((i) => i.value);
  return null;
}

export async function runExamples(): Promise<void> {
  if (!requirePython('Running code')) return;
  await ensureSignatures('python', currentCode().code);
  const session = useSession.getState();
  const entry = selectEntry(session);
  const setRun = (patch: Partial<typeof session.run>) =>
    useSession.setState((s) => ({ run: { ...s.run, ...patch } }));

  if (!entry) {
    setRun({
      status: 'done',
      results: [],
      message: 'Write a function first. A LeetCode-style class Solution works.',
    });
    return;
  }
  const problem = session.problem;
  if (!problem || problem.examples.length === 0) {
    setRun({
      status: 'done',
      results: [],
      message: problem
        ? "This problem's examples couldn't be read, so there's nothing to run. Complexity analysis still works."
        : 'Paste a problem to run its examples. Complexity analysis works without one.',
    });
    return;
  }

  setRun({ status: 'running', message: null });
  await ensurePython();
  if (!(await prepareCurrent(entry))) return;

  const results: ExampleResult[] = [];
  for (let i = 0; i < problem.examples.length; i++) {
    const args = exampleArgs(problem, i, entry);
    if (!args) {
      results.push({
        index: i,
        args: [],
        outcome: {
          kind: 'runtime-error',
          message: `Example ${i + 1} names its inputs ${problem.examples[i]?.inputs.map((x) => x.name).join(', ')}, which don't match ${entry.name}(${entry.params.map((p) => p.name).join(', ')}).`,
        },
        verdict: 'error',
        stdout: '',
        wallMs: 0,
      });
      continue;
    }
    const r = await python.run(args, { timeoutMs: RUN_TIMEOUT_MS });
    results.push({
      index: i,
      args,
      outcome: r.outcome,
      verdict:
        r.outcome.kind === 'ok'
          ? compareOutput(problem.examples[i]?.expected, r.outcome.value)
          : 'error',
      stdout: r.stdout,
      wallMs: r.wallMs,
    });
    setRun({ results: [...results] });
  }
  setRun({ status: 'done', results });
}

let complexityAbort: AbortController | null = null;

export function cancelComplexity(): void {
  complexityAbort?.abort();
}

export async function analyseComplexity(): Promise<void> {
  if (!requirePython('Complexity analysis')) return;
  await ensureSignatures('python', currentCode().code);
  const session = useSession.getState();
  const entry = selectEntry(session);
  const setC = (patch: Partial<typeof session.complexity>) =>
    useSession.setState((s) => ({ complexity: { ...s.complexity, ...patch } }));
  useApp.getState().setActiveTab('complexity');

  if (!entry) {
    setC({
      status: 'error',
      error: 'Write a function first. A LeetCode-style class Solution works.',
      result: null,
    });
    return;
  }
  const constraints = session.problem?.constraints ?? [];
  const plan = planInputs(entry, constraints, {
    notes: session.parsed?.notes ?? [],
    aliases: session.parsed?.aliases ?? [],
    ...(session.budget ? { sizeVariable: session.budget.sizeVariable } : {}),
    ...(session.complexity.sizeParamOverride
      ? { sizeParam: session.complexity.sizeParamOverride }
      : {}),
  });
  if (plan.unsupported.length > 0) {
    setC({
      status: 'error',
      result: null,
      error: `Inputs can't be generated for ${plan.unsupported.join('; ')}. Add type hints like List[int] or str to the signature.`,
    });
    return;
  }
  if (!plan.sizeParam) {
    setC({
      status: 'error',
      result: null,
      error: `Nothing in ${entry.name}(…) can grow with n: it needs a list, string, tree, linked list or int parameter.`,
    });
    return;
  }

  complexityAbort?.abort();
  complexityAbort = new AbortController();
  const signal = complexityAbort.signal;
  setC({
    status: 'running',
    error: null,
    result: null,
    progress: { phase: 'loading', done: 0, total: 1 },
  });
  try {
    const info = await ensurePython();
    if (!(await prepareCurrent(entry))) {
      setC({
        status: 'error',
        error: 'The code has errors; fix them and analyse again.',
        progress: null,
      });
      return;
    }
    const recursion = useSession.getState().runtime.info?.recursion ?? info.recursion;
    const budget = session.budget;
    const result = await analyzeComplexity(python, {
      mode: session.complexity.mode,
      plan,
      language: 'python',
      recursion,
      ...(budget
        ? { budget: { allowed: budget.allowed, maxSize: budget.maxSize, label: budget.label } }
        : {}),
      signal,
      onProgress: (p) => setC({ progress: p }),
    });
    setC({ status: 'done', result, progress: null });
  } catch (e) {
    setC({ status: 'error', error: e instanceof Error ? e.message : String(e), progress: null });
  }
}
