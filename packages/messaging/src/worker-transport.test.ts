import { defineOperation } from '@component-atlas/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  callOperation,
  handleOperation,
  OperationError,
  workerTransport,
  type MessageEndpoint,
} from './index';

const echo = defineOperation('echo', {
  request: z.object({ text: z.string() }),
  progress: z.object({ received: z.number().int() }),
  result: z.object({ text: z.string() }),
  errorCodes: [],
});

const channels: MessageChannel[] = [];

/** Both ends of a real MessageChannel: the same postMessage semantics as a Worker. */
function connectedTransports() {
  const channel = new MessageChannel();
  channels.push(channel);
  return { caller: workerTransport(channel.port1), handler: workerTransport(channel.port2) };
}

afterEach(() => {
  // Open ports keep the test process alive.
  for (const { port1, port2 } of channels.splice(0)) {
    port1.close();
    port2.close();
  }
});

async function failureOf(promise: Promise<unknown>): Promise<OperationError> {
  const error: unknown = await promise.then(
    () => new Error('Expected the call to fail.'),
    (rejection: unknown) => rejection,
  );
  if (!(error instanceof OperationError)) throw error;
  return error;
}

describe('workerTransport', () => {
  it('carries an operation, with its progress, across a MessageChannel', async () => {
    const { caller, handler } = connectedTransports();
    handleOperation(handler, echo, ({ text }, { reportProgress }) => {
      reportProgress({ received: text.length });
      return Promise.resolve({ text: text.toUpperCase() });
    });
    const onProgress = vi.fn();

    const result = await callOperation(caller, echo, { text: 'hello' }, { onProgress });

    expect(result).toEqual({ text: 'HELLO' });
    expect(onProgress).toHaveBeenCalledWith({ received: 5 });
  });

  it('rejects pending calls with `internal` and the reason when closed from this side', async () => {
    const { caller, handler } = connectedTransports();
    handleOperation(handler, echo, () => new Promise(() => undefined));

    const call = callOperation(caller, echo, { text: 'x' });
    caller.close('Worker terminated.');

    expect(await failureOf(call)).toMatchObject({ code: 'internal', message: 'Worker terminated.' });
    expect(() => {
      caller.post({});
    }).toThrow(/closed/);
  });

  it('fires onClose once, however often it is closed', () => {
    const { caller } = connectedTransports();
    const onClose = vi.fn();
    caller.onClose(onClose);

    caller.close('first');
    caller.close('second');

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledWith('first');
  });

  it('closes when a message cannot be deserialised, since a message was lost', () => {
    const target = new EventTarget();
    const endpoint: MessageEndpoint = {
      postMessage: vi.fn(),
      addEventListener: (type, listener) => {
        target.addEventListener(type, listener as EventListener);
      },
      removeEventListener: (type, listener) => {
        target.removeEventListener(type, listener as EventListener);
      },
    };
    const transport = workerTransport(endpoint);
    const onClose = vi.fn();
    const onMessage = vi.fn();
    transport.onClose(onClose);
    transport.onMessage(onMessage);

    target.dispatchEvent(new Event('messageerror'));
    target.dispatchEvent(new MessageEvent('message', { data: 'late' }));

    expect(onClose).toHaveBeenCalledWith('A message could not be deserialised.');
    expect(onMessage).not.toHaveBeenCalled();
  });
});
