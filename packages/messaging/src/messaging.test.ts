import { defineOperation } from '@component-atlas/schema';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  callOperation,
  createMemoryTransportPair,
  handleOperation,
  OperationError,
  type OperationHandler,
} from './index';

const countTo = defineOperation('countTo', {
  request: z.object({ target: z.number().int() }),
  progress: z.object({ reached: z.number().int() }),
  result: z.object({ total: z.number().int().nonnegative() }),
  errorCodes: ['too_big'],
});

/** Connects a caller to `handler` over an in-memory transport pair. */
function connect(handler: OperationHandler<typeof countTo>) {
  const pair = createMemoryTransportPair();
  const onProtocolError = vi.fn();
  handleOperation(pair.b, countTo, handler, { onProtocolError });
  return { pair, caller: pair.a, onProtocolError };
}

/** A handler that never finishes on its own and exposes the signal it was given. */
function pendingHandler() {
  const seen: { signal?: AbortSignal } = {};
  const handler: OperationHandler<typeof countTo> = (_request, { signal }) => {
    seen.signal = signal;
    return new Promise(() => undefined);
  };
  return { handler, seen };
}

async function failureOf(promise: Promise<unknown>): Promise<OperationError> {
  const error: unknown = await promise.then(
    () => new Error('Expected the call to fail.'),
    (rejection: unknown) => rejection,
  );
  if (!(error instanceof OperationError)) throw error;
  return error;
}

describe('callOperation + handleOperation', () => {
  it('resolves with the handler result and delivers progress in order', async () => {
    const { caller } = connect(({ target }, { reportProgress }) => {
      for (let reached = 1; reached <= target; reached++) reportProgress({ reached });
      return Promise.resolve({ total: target });
    });
    const progress: number[] = [];

    const result = await callOperation(
      caller,
      countTo,
      { target: 3 },
      {
        onProgress: ({ reached }) => progress.push(reached),
      },
    );

    expect(result).toEqual({ total: 3 });
    expect(progress).toEqual([1, 2, 3]);
  });

  it('rejects with the typed code when the handler throws an OperationError', async () => {
    const { caller } = connect(() => Promise.reject(new OperationError('too_big', 'Target over the limit.')));

    const error = await failureOf(callOperation(caller, countTo, { target: 1e9 }));

    expect(error).toMatchObject({ code: 'too_big', message: 'Target over the limit.' });
  });

  it('reports any other exception as `internal`, keeping its message', async () => {
    const { caller } = connect(() => Promise.reject(new TypeError('boom')));

    const error = await failureOf(callOperation(caller, countTo, { target: 1 }));

    expect(error).toMatchObject({ code: 'internal', message: 'boom' });
  });

  it('accepts a synchronous handler, and reports its synchronous throw like a rejection', async () => {
    const { caller } = connect(({ target }) => {
      if (target < 0) throw new OperationError('too_big', 'Negative.');
      return { total: target };
    });

    await expect(callOperation(caller, countTo, { target: 2 })).resolves.toEqual({ total: 2 });
    expect((await failureOf(callOperation(caller, countTo, { target: -1 }))).code).toBe('too_big');
  });

  it('reports a handler result that breaks the schema as `internal` instead of sending it', async () => {
    const { caller } = connect(() => Promise.resolve({ total: -1 }));

    const error = await failureOf(callOperation(caller, countTo, { target: 1 }));

    expect(error.code).toBe('internal');
  });

  it('aborts the handler and rejects with `cancelled` when the caller cancels', async () => {
    const { handler, seen } = pendingHandler();
    const { caller } = connect(handler);
    const controller = new AbortController();

    const call = callOperation(caller, countTo, { target: 5 }, { signal: controller.signal });
    await vi.waitFor(() => {
      expect(seen.signal).toBeDefined();
    });
    controller.abort();

    expect((await failureOf(call)).code).toBe('cancelled');
    await vi.waitFor(() => {
      expect(seen.signal?.aborted).toBe(true);
    });
  });

  it('rejects with `internal` and aborts the handler when the connection closes', async () => {
    const { handler, seen } = pendingHandler();
    const { pair, caller } = connect(handler);

    const call = callOperation(caller, countTo, { target: 5 });
    await vi.waitFor(() => {
      expect(seen.signal).toBeDefined();
    });
    pair.close('Tab navigated away.');

    expect(await failureOf(call)).toMatchObject({ code: 'internal', message: 'Tab navigated away.' });
    expect(seen.signal?.aborted).toBe(true);
  });

  it('keeps concurrent requests apart', async () => {
    const { caller } = connect(({ target }) => Promise.resolve({ total: target }));

    const results = await Promise.all([1, 2, 3].map((target) => callOperation(caller, countTo, { target })));

    expect(results).toEqual([{ total: 1 }, { total: 2 }, { total: 3 }]);
  });

  it('reports malformed messages for the operation and ignores other operations', async () => {
    const handler = vi.fn<OperationHandler<typeof countTo>>();
    const { caller, onProtocolError } = connect(handler);

    caller.post({ type: 'countTo.start', requestId: 'r1', payload: { target: 'three' } });
    caller.post({ type: 'otherOp.start', requestId: 'r2', payload: {} });

    await vi.waitFor(() => {
      expect(onProtocolError).toHaveBeenCalledTimes(1);
    });
    expect(onProtocolError.mock.calls[0]?.[1]).toMatchObject({ requestId: 'r1' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('rejects at once, without contacting the handler, when the signal is already aborted', async () => {
    const handler = vi.fn<OperationHandler<typeof countTo>>();
    const { caller } = connect(handler);

    const error = await failureOf(
      callOperation(caller, countTo, { target: 1 }, { signal: AbortSignal.abort() }),
    );

    expect(error.code).toBe('cancelled');
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('routing on a shared transport', () => {
  const ping = defineOperation('ping', {
    request: z.object({}),
    progress: z.never(),
    result: z.object({ from: z.string() }),
    errorCodes: [],
  });
  const pingClear = defineOperation('ping.clear', {
    request: z.object({}),
    progress: z.never(),
    result: z.object({ from: z.string() }),
    errorCodes: [],
  });

  it('keeps an operation apart from another whose name extends it with a dot', async () => {
    const pair = createMemoryTransportPair();
    const onProtocolError = vi.fn();
    handleOperation(pair.b, ping, () => Promise.resolve({ from: 'ping' }), { onProtocolError });
    handleOperation(pair.b, pingClear, () => Promise.resolve({ from: 'ping.clear' }), { onProtocolError });

    const results = await Promise.all([
      callOperation(pair.a, ping, {}, { onProtocolError }),
      callOperation(pair.a, pingClear, {}, { onProtocolError }),
    ]);

    expect(results).toEqual([{ from: 'ping' }, { from: 'ping.clear' }]);
    expect(onProtocolError).not.toHaveBeenCalled();
  });
});

describe('callOperation input checks', () => {
  it('rejects with `internal`, without sending anything, when the request breaks the schema', async () => {
    const handler = vi.fn<OperationHandler<typeof countTo>>();
    const { caller } = connect(handler);

    // @ts-expect-error -- deliberately invalid at runtime, as an untyped caller might send it
    const error = await failureOf(callOperation(caller, countTo, { target: 'three' }));

    expect(error.code).toBe('internal');
    expect(handler).not.toHaveBeenCalled();
  });
});
