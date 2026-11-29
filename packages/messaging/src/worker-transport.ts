import type { Transport, Unsubscribe } from './transport';

/**
 * What a `Worker`, a worker's global scope (`self`) and a `MessagePort` have in
 * common: enough to carry operations over postMessage.
 */
export interface MessageEndpoint {
  postMessage(message: unknown): void;
  addEventListener(type: 'message' | 'messageerror', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message' | 'messageerror', listener: (event: MessageEvent) => void): void;
  /** MessagePort only: queued messages are held until the port is started. */
  start?(): void;
}

export interface ClosableTransport extends Transport {
  /**
   * Ends the channel from this side: onClose listeners fire with `reason` and
   * later posts throw. postMessage channels never report the other side going
   * away (a terminated or crashed worker just stops answering), so the owner
   * calls this, e.g. from the Worker's `error` event or before `terminate()`.
   */
  close(reason: string): void;
}

/**
 * Adapts a postMessage endpoint to the messaging layer, so operations run
 * between the panel and a Web Worker (or over any MessagePort) exactly as they
 * do over a chrome.runtime.Port. Messages are structured-cloned by the browser.
 *
 * A `messageerror` (a message that could not be deserialised) closes the
 * transport: the channel has lost a message, so no pending call can be trusted
 * to finish.
 */
export function workerTransport(endpoint: MessageEndpoint): ClosableTransport {
  const closeListeners = new Set<(reason: string) => void>();
  const messageListeners = new Set<(message: unknown) => void>();
  let closed = false;

  const onMessage = (event: MessageEvent) => {
    for (const listener of [...messageListeners]) listener(event.data);
  };
  const onMessageError = () => {
    close('A message could not be deserialised.');
  };
  endpoint.addEventListener('message', onMessage);
  endpoint.addEventListener('messageerror', onMessageError);
  endpoint.start?.();

  function close(reason: string) {
    if (closed) return;
    closed = true;
    endpoint.removeEventListener('message', onMessage);
    endpoint.removeEventListener('messageerror', onMessageError);
    messageListeners.clear();
    for (const listener of [...closeListeners]) listener(reason);
    closeListeners.clear();
  }

  const subscribe =
    <T>(listeners: Set<(value: T) => void>) =>
    (listener: (value: T) => void): Unsubscribe => {
      if (!closed) listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    };

  return {
    post(message) {
      if (closed) throw new Error('Transport is closed.');
      endpoint.postMessage(message);
    },
    onMessage: subscribe(messageListeners),
    onClose: subscribe(closeListeners),
    close,
  };
}
