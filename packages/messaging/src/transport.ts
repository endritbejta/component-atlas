export type Unsubscribe = () => void;

/**
 * The minimum the messaging layer needs from a channel. Adapters wrap a
 * chrome.runtime.Port, a Worker, or an in-memory pair, so callers and handlers
 * never touch the underlying API.
 */
export interface Transport {
  post(message: unknown): void;
  onMessage(listener: (message: unknown) => void): Unsubscribe;
  /** Fires once, when the other side goes away. `reason` explains why, when known. */
  onClose(listener: (reason: string) => void): Unsubscribe;
}

/** Called when a message claims to belong to an operation but fails its schema. Never swallowed. */
export type ProtocolErrorReporter = (error: Error, message: unknown) => void;

export const reportToConsole: ProtocolErrorReporter = (error, message) => {
  console.error('[component-atlas] protocol error:', error, message);
};
