import { afterEach, describe, expect, it } from 'vitest';
import { createClient, expose, RpcAbortError, RpcError, type MethodSpec } from './rpc';

type TestApi = {
  add: MethodSpec<{ a: number; b: number }, number>;
  fail: MethodSpec<{ message: string }, never>;
  count: MethodSpec<{ to: number }, string, number>;
  waitForCancel: MethodSpec<null, 'cancelled', 'started'>;
};

const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
});

function setup() {
  const { port1, port2 } = new MessageChannel();
  let sawCancel = false;
  const stop = expose<TestApi>(port2, {
    add: ({ a, b }) => a + b,
    fail: ({ message }) => {
      throw new TypeError(message);
    },
    count: ({ to }, ctx) => {
      for (let i = 1; i <= to; i++) ctx.emit(i);
      return `counted to ${to}`;
    },
    waitForCancel: (_params, ctx) =>
      new Promise((resolve) => {
        ctx.emit('started');
        ctx.signal.addEventListener('abort', () => {
          sawCancel = true;
          resolve('cancelled');
        });
      }),
  });
  port1.start();
  port2.start();
  const client = createClient<TestApi>(port1);
  cleanups.push(() => {
    client.dispose();
    stop();
    port1.close();
    port2.close();
  });
  return { client, sawCancel: () => sawCancel };
}

describe('rpc', () => {
  it('round-trips a call', async () => {
    const { client } = setup();
    await expect(client.call('add', { a: 2, b: 40 })).resolves.toBe(42);
    expect(client.pending).toBe(0);
  });

  it('handles concurrent calls independently', async () => {
    const { client } = setup();
    const results = await Promise.all([1, 2, 3].map((a) => client.call('add', { a, b: 10 })));
    expect(results).toEqual([11, 12, 13]);
  });

  it('re-throws worker errors with the original name and message', async () => {
    const { client } = setup();
    const err = await client.call('fail', { message: 'bad input' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RpcError);
    expect((err as RpcError).remoteName).toBe('TypeError');
    expect((err as RpcError).message).toBe('bad input');
  });

  it('streams events before the result, in order', async () => {
    const { client } = setup();
    const seen: number[] = [];
    const result = await client.call('count', { to: 4 }, { onEvent: (n) => seen.push(n) });
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(result).toBe('counted to 4');
  });

  it('cancels a call: the caller rejects and the handler sees the abort', async () => {
    const { client, sawCancel } = setup();
    const controller = new AbortController();
    const call = client.call('waitForCancel', null, {
      signal: controller.signal,
      onEvent: () => controller.abort(),
    });
    await expect(call).rejects.toBeInstanceOf(RpcAbortError);
    await expect.poll(sawCancel).toBe(true);
    expect(client.pending).toBe(0);
  });

  it('rejects immediately when the signal is already aborted', async () => {
    const { client } = setup();
    const controller = new AbortController();
    controller.abort();
    await expect(
      client.call('add', { a: 1, b: 1 }, { signal: controller.signal }),
    ).rejects.toBeInstanceOf(RpcAbortError);
  });

  it('reports an unknown method as an error, not a hang', async () => {
    const { client } = setup();
    // Bypass the types on purpose: a stale main-thread bundle could call a removed method.
    const untyped = client as unknown as { call: (m: string, p: unknown) => Promise<unknown> };
    const err = await untyped.call('nope', {}).catch((e: unknown) => e);
    expect((err as RpcError).remoteName).toBe('RpcMethodNotFound');
  });

  it('dispose rejects pending calls', async () => {
    const { client } = setup();
    const call = client.call('waitForCancel', null);
    client.dispose('worker restarted');
    await expect(call).rejects.toThrow('worker restarted');
    await expect(client.call('add', { a: 1, b: 1 })).rejects.toBeInstanceOf(RpcAbortError);
  });
});
