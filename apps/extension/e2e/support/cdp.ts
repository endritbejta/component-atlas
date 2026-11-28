import fs from 'node:fs';
import path from 'node:path';

interface CdpResponse {
  id: number;
  result?: unknown;
  error?: { message: string };
}

const isResponse = (value: unknown): value is CdpResponse =>
  typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'number';

/**
 * A minimal client for the browser-level DevTools endpoint. Playwright's
 * persistent context has no browser CDP session, and the Extensions domain
 * (used to simulate toolbar clicks) is only available there.
 */
export class BrowserCdp {
  #nextId = 0;

  private constructor(private readonly socket: WebSocket) {}

  /** Connects to a Chromium started with --remote-debugging-port=0, via its DevToolsActivePort file. */
  static async connect(userDataDir: string): Promise<BrowserCdp> {
    const [port, wsPath] = fs
      .readFileSync(path.join(userDataDir, 'DevToolsActivePort'), 'utf8')
      .trim()
      .split('\n');
    if (!port || !wsPath) throw new Error('DevToolsActivePort is malformed.');
    const socket = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    return new BrowserCdp(socket);
  }

  send<Result>(method: string, params: object): Promise<Result> {
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      const onMessage = (event: MessageEvent<string>) => {
        const response: unknown = JSON.parse(event.data);
        if (!isResponse(response) || response.id !== id) return;
        this.socket.removeEventListener('message', onMessage);
        if (response.error) reject(new Error(`${method}: ${response.error.message}`));
        else resolve(response.result as Result); // shape is defined by the CDP method called
      };
      this.socket.addEventListener('message', onMessage);
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.socket.close();
  }
}
