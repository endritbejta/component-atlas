import type { AnyOperation } from '@component-atlas/schema';
import type { z } from 'zod';
import type { ProtocolErrorReporter, Transport } from './transport';

/**
 * A validated wire message, seen without its operation-specific types.
 * Generic code can't narrow a union that depends on the operation type, so
 * after Zod has validated a message we read it through this view instead.
 */
export type Envelope =
  | { kind: 'start' | 'progress' | 'done'; requestId: string; payload: unknown }
  | { kind: 'cancel'; requestId: string }
  | { kind: 'error'; requestId: string; code: string; message: string };

type Kind = Envelope['kind'];

/** Builds the wire message for `envelope`; the caller validates it against the operation's schema. */
export function toWire(operation: AnyOperation, { kind, ...rest }: Envelope): unknown {
  return { type: `${operation.name}.${kind}`, ...rest };
}

/**
 * Whether `message` is addressed to `operation`: its type is `<name>.<kind>` with
 * exactly this name. Comparing the whole name, not a prefix, lets dotted names
 * share a transport: `highlight.clear.start` is not a `highlight` message.
 */
function belongsTo(operation: AnyOperation, message: unknown): message is { type: string } {
  if (typeof message !== 'object' || message === null || !('type' in message)) return false;
  const { type } = message;
  return typeof type === 'string' && type.slice(0, type.lastIndexOf('.')) === operation.name;
}

/** Validates and posts a message, so a bug on our side fails here rather than on the other end. */
export function post(transport: Transport, schema: z.ZodType, operation: AnyOperation, envelope: Envelope) {
  transport.post(schema.parse(toWire(operation, envelope)));
}

/**
 * Subscribes to one operation's messages in one direction. Messages for other
 * operations are left to their own listeners; malformed ones go to `onProtocolError`.
 */
export function onEnvelope(
  transport: Transport,
  operation: AnyOperation,
  schema: z.ZodType,
  onProtocolError: ProtocolErrorReporter,
  listener: (envelope: Envelope) => void,
) {
  return transport.onMessage((raw) => {
    if (!belongsTo(operation, raw)) return;
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      onProtocolError(parsed.error, raw);
      return;
    }
    const { type, ...rest } = parsed.data as { type: string };
    // Safe: the schema only admits `<name>.<kind>` types with the matching fields.
    listener({ kind: type.slice(operation.name.length + 1) as Kind, ...rest } as Envelope);
  });
}
