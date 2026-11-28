import { OperationError } from '@component-atlas/messaging';
import type { NodeRecord, ScanResult, Snapshot } from '@component-atlas/schema';

/**
 * Rebuilds a snapshot from the `scan` operation's chunk messages. Chunks must
 * arrive in `seq` order (a port preserves order), and the finished snapshot
 * must hold exactly as many nodes as its metadata says: anything else is a
 * protocol bug, reported as `internal` rather than silently shown.
 */
export class SnapshotAssembler {
  #nodes: NodeRecord[] = [];
  #nextSeq = 0;

  get nodeCount(): number {
    return this.#nodes.length;
  }

  addChunk(seq: number, nodes: readonly NodeRecord[]): void {
    if (seq !== this.#nextSeq) {
      throw new OperationError('internal', `Snapshot chunk ${seq} arrived, expected ${this.#nextSeq}.`);
    }
    this.#nextSeq++;
    for (const node of nodes) this.#nodes.push(node);
  }

  finish({ meta, chunkCount }: ScanResult): Snapshot {
    if (chunkCount !== this.#nextSeq || meta.counts.nodes !== this.#nodes.length) {
      throw new OperationError(
        'internal',
        `Incomplete snapshot: ${this.#nextSeq}/${chunkCount} chunks, ${this.#nodes.length}/${meta.counts.nodes} nodes.`,
      );
    }
    return { meta, nodes: this.#nodes };
  }
}
