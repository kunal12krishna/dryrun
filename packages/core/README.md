# @dryrun/core

Shared types and plumbing that every other package depends on. No runtime dependencies.

## Public API

| Export                                                                          | What it is                                                                                                                                    |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`, `APP_TAGLINE`                                                       | The product name. Change it here and nowhere else.                                                                                            |
| `Problem`, `Constraint`, `Example`, `Solution`, `FunctionSignature`, `Language` | The problem and solution model (spec §5.1).                                                                                                   |
| `JsonValue`                                                                     | LeetCode-format JSON, the interchange format for inputs and outputs in both languages.                                                        |
| `LanguageRuntime` and friends                                                   | The contract the Python (M1) and C++ (M2) runtimes implement. Trace and timing types are added in M1 and M3 alongside ADR 002.                |
| `expose`, `createClient`, `MethodSpec`                                          | Typed worker messaging with streamed events and cooperative cancellation. See [ADR 004](../../docs/decisions/004-worker-topology-and-rpc.md). |
| `CAPABILITY_MILESTONE`, `isAvailable`, `comingIn`                               | Which milestone ships what. The UI uses it to say "Coming in M#" instead of showing placeholder data.                                         |

## RPC in 20 lines

```ts
// api.ts (shared)
type PingApi = { ping: MethodSpec<{ n: number }, number, string> }; // params, result, streamed event

// worker.ts
expose<PingApi>(self, {
  ping: ({ n }, ctx) => {
    ctx.emit('working');
    return n + 1;
  },
});

// main thread
const client = createClient<PingApi>(
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
);
await client.call('ping', { n: 1 }, { onEvent: console.log, signal });
```

## Limitations

- Cancellation is cooperative. A handler that never yields (user code stuck in a loop) cannot see the abort; the runtime layer handles that by terminating and respawning the worker.
- Values must be structured-cloneable. Pass `transfer` for large `ArrayBuffer`s.
