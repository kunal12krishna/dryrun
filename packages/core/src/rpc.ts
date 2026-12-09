/**
 * Typed request/response messaging between the main thread and Web Workers.
 *
 * - `expose(endpoint, handlers)` runs inside the worker.
 * - `createClient(endpoint)` runs on the main thread.
 *
 * A method may stream events (progress, partial results) before it resolves, and the
 * caller may cancel it. Cancellation here is cooperative: the handler sees
 * `ctx.signal.aborted`. Code that may never yield (user code in an infinite loop) is
 * stopped by the runtime layer, which terminates the worker. See ADR 004.
 */

/** Describes one method: what it takes, what it returns, what it streams meanwhile. */
export interface MethodSpec<Params, Result, Event = never> {
  params: Params;
  result: Result;
  event: Event;
}

/** An API is a map from method name to MethodSpec. Declare it as a `type`, not an `interface`. */
export type ApiSpec<S> = { [K in keyof S]: MethodSpec<unknown, unknown, unknown> };

export interface HandlerContext<Event> {
  emit(event: Event): void;
  signal: AbortSignal;
}

export type Handlers<S extends ApiSpec<S>> = {
  [K in keyof S]: (
    params: S[K]['params'],
    ctx: HandlerContext<S[K]['event']>,
  ) => S[K]['result'] | Promise<S[K]['result']>;
};

/** The subset of Worker / MessagePort / worker global scope that RPC needs. */
export interface RpcEndpoint {
  postMessage(message: unknown, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

interface SerializedError {
  name: string;
  message: string;
  stack?: string;
}

type ClientMessage =
  { rpc: 'call'; id: number; method: string; params: unknown } | { rpc: 'cancel'; id: number };

type WorkerMessage =
  | { rpc: 'result'; id: number; value: unknown }
  | { rpc: 'error'; id: number; error: SerializedError }
  | { rpc: 'event'; id: number; event: unknown };

/** An error thrown inside the worker, re-thrown on the calling side. */
export class RpcError extends Error {
  readonly remoteName: string;
  readonly remoteStack: string | undefined;

  constructor(error: SerializedError) {
    super(error.message);
    this.name = 'RpcError';
    this.remoteName = error.name;
    this.remoteStack = error.stack;
  }
}

/** Raised on the calling side when a call is cancelled or the client is disposed. */
export class RpcAbortError extends Error {
  constructor(message = 'The call was cancelled.') {
    super(message);
    this.name = 'RpcAbortError';
  }
}

function serializeError(err: unknown): SerializedError {
  if (err instanceof Error) {
    return err.stack === undefined
      ? { name: err.name, message: err.message }
      : { name: err.name, message: err.message, stack: err.stack };
  }
  return { name: 'Error', message: String(err) };
}

function isClientMessage(data: unknown): data is ClientMessage {
  return typeof data === 'object' && data !== null && 'rpc' in data;
}

function isWorkerMessage(data: unknown): data is WorkerMessage {
  return typeof data === 'object' && data !== null && 'rpc' in data && 'id' in data;
}

/** Serve `handlers` on `endpoint`. Returns a function that stops serving. */
export function expose<S extends ApiSpec<S>>(endpoint: RpcEndpoint, handlers: Handlers<S>) {
  const inflight = new Map<number, AbortController>();

  const onMessage = (event: MessageEvent) => {
    const msg: unknown = event.data;
    if (!isClientMessage(msg)) return;

    if (msg.rpc === 'cancel') {
      inflight.get(msg.id)?.abort();
      return;
    }

    const { id, method, params } = msg;
    const reply = (m: WorkerMessage) => endpoint.postMessage(m, []);

    if (!Object.hasOwn(handlers, method)) {
      reply({
        rpc: 'error',
        id,
        error: { name: 'RpcMethodNotFound', message: `No handler for "${method}".` },
      });
      return;
    }

    const controller = new AbortController();
    inflight.set(id, controller);
    const ctx: HandlerContext<unknown> = {
      emit: (e) => {
        if (!controller.signal.aborted) reply({ rpc: 'event', id, event: e });
      },
      signal: controller.signal,
    };

    // The handler map is indexed by a runtime string, so its precise per-method type is
    // not recoverable here. Params were produced by the typed client for this method.
    const handler = handlers[method as keyof S];

    Promise.resolve()
      .then(() => handler(params, ctx))
      .then(
        (value) => reply({ rpc: 'result', id, value }),
        (err: unknown) => reply({ rpc: 'error', id, error: serializeError(err) }),
      )
      .finally(() => inflight.delete(id));
  };

  endpoint.addEventListener('message', onMessage);
  return () => {
    endpoint.removeEventListener('message', onMessage);
    for (const c of inflight.values()) c.abort();
    inflight.clear();
  };
}

export interface CallOptions<Event> {
  onEvent?: (event: Event) => void;
  signal?: AbortSignal;
  transfer?: Transferable[];
}

export interface RpcClient<S extends ApiSpec<S>> {
  call<K extends keyof S & string>(
    method: K,
    params: S[K]['params'],
    options?: CallOptions<S[K]['event']>,
  ): Promise<S[K]['result']>;
  /** Number of calls still waiting for a reply. */
  readonly pending: number;
  /** Rejects every pending call and stops listening. Does not terminate the worker. */
  dispose(reason?: string): void;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onEvent: ((event: unknown) => void) | undefined;
  cleanup: () => void;
}

export function createClient<S extends ApiSpec<S>>(endpoint: RpcEndpoint): RpcClient<S> {
  let nextId = 1;
  let disposed = false;
  const pending = new Map<number, Pending>();

  const onMessage = (event: MessageEvent) => {
    const msg: unknown = event.data;
    if (!isWorkerMessage(msg)) return;
    const entry = pending.get(msg.id);
    if (!entry) return;

    if (msg.rpc === 'event') {
      entry.onEvent?.(msg.event);
      return;
    }
    pending.delete(msg.id);
    entry.cleanup();
    if (msg.rpc === 'result') entry.resolve(msg.value);
    else entry.reject(new RpcError(msg.error));
  };
  endpoint.addEventListener('message', onMessage);

  return {
    call(method, params, options = {}) {
      if (disposed) return Promise.reject(new RpcAbortError('The client was disposed.'));
      const { signal, onEvent, transfer = [] } = options;
      if (signal?.aborted) return Promise.reject(new RpcAbortError());

      const id = nextId++;
      return new Promise((resolve, reject) => {
        const onAbort = () => {
          if (!pending.delete(id)) return;
          endpoint.postMessage({ rpc: 'cancel', id } satisfies ClientMessage, []);
          reject(new RpcAbortError());
        };
        signal?.addEventListener('abort', onAbort, { once: true });

        pending.set(id, {
          resolve: resolve,
          reject,
          onEvent: onEvent,
          cleanup: () => signal?.removeEventListener('abort', onAbort),
        });
        endpoint.postMessage({ rpc: 'call', id, method, params } satisfies ClientMessage, transfer);
      });
    },
    get pending() {
      return pending.size;
    },
    dispose(reason = 'The client was disposed.') {
      disposed = true;
      endpoint.removeEventListener('message', onMessage);
      for (const entry of pending.values()) {
        entry.cleanup();
        entry.reject(new RpcAbortError(reason));
      }
      pending.clear();
    },
  };
}
