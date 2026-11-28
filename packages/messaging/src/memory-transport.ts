import type { Transport, Unsubscribe } from './transport';

class Listeners<T> {
  readonly #listeners = new Set<(value: T) => void>();

  add(listener: (value: T) => void): Unsubscribe {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  emit(value: T) {
    for (const listener of [...this.#listeners]) listener(value);
  }
}

interface Endpoint {
  messages: Listeners<unknown>;
  closes: Listeners<string>;
}

export interface MemoryTransportPair {
  readonly a: Transport;
  readonly b: Transport;
  /** Closes both ends, firing onClose on each with `reason`. */
  close(reason?: string): void;
}

/**
 * Two connected in-memory transports. Like a real port, delivery is async and
 * messages are structured-cloned. Used by tests; also usable to run a handler
 * in the same context as its caller.
 */
export function createMemoryTransportPair(): MemoryTransportPair {
  const endpointA: Endpoint = { messages: new Listeners(), closes: new Listeners() };
  const endpointB: Endpoint = { messages: new Listeners(), closes: new Listeners() };
  let open = true;

  const transport = (self: Endpoint, peer: Endpoint): Transport => ({
    post(message) {
      if (!open) throw new Error('Transport is closed.');
      const copy = structuredClone(message);
      queueMicrotask(() => {
        if (open) peer.messages.emit(copy);
      });
    },
    onMessage: (listener) => self.messages.add(listener),
    onClose: (listener) => self.closes.add(listener),
  });

  return {
    a: transport(endpointA, endpointB),
    b: transport(endpointB, endpointA),
    close(reason = 'Closed.') {
      if (!open) return;
      open = false;
      endpointA.closes.emit(reason);
      endpointB.closes.emit(reason);
    },
  };
}
