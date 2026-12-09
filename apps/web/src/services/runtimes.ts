import { PythonRuntime } from '@dryrun/runtime-python';
import PythonWorker from '@dryrun/runtime-python/worker?worker';

/** The one Python runtime for the session. Nothing downloads until something calls `load`. */
export const python = new PythonRuntime({
  baseUrl: new URL(__PYODIDE_BASE__, self.location.href).href,
  createWorker: () => new PythonWorker({ name: 'python' }),
});

export function createPythonProbeWorker(): Worker {
  return new PythonWorker({ name: 'python-stack-probe' });
}
