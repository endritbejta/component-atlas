// The engine's Web Worker, spawned by the side panel (see engine-client.ts).
import { workerTransport } from '@component-atlas/messaging';
import { serveEngine } from './serve-engine';

// The extension's tsconfig types `self` as a Window; in this file it is the
// worker's global scope, which has the same postMessage/addEventListener shape.
serveEngine(workerTransport(self));
