import type { Transport } from '@component-atlas/messaging';

/**
 * Adapts a chrome.runtime.Port to the messaging layer.
 * Chrome fires onDisconnect only for the *remote* side going away, which is
 * exactly the "other side is gone" signal Transport.onClose promises.
 */
export function chromePortTransport(port: chrome.runtime.Port): Transport {
  return {
    post: (message) => {
      port.postMessage(message);
    },
    onMessage(listener) {
      const onMessage = (message: unknown) => {
        listener(message);
      };
      port.onMessage.addListener(onMessage);
      return () => {
        port.onMessage.removeListener(onMessage);
      };
    },
    onClose(listener) {
      const onDisconnect = () => {
        listener(chrome.runtime.lastError?.message ?? 'The page closed the connection.');
      };
      port.onDisconnect.addListener(onDisconnect);
      return () => {
        port.onDisconnect.removeListener(onDisconnect);
      };
    },
  };
}
