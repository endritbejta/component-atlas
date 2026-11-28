import { describe, expect, expectTypeOf, it } from 'vitest';
import type { ProgressOf, RequestOf } from './operation';
import { scanOperation, type ScanErrorCode, type ScanResult } from './scan';

describe('scanOperation wire format', () => {
  it('accepts the messages a caller sends', () => {
    const start = { type: 'scan.start', requestId: 'r1', payload: {} };
    const cancel = { type: 'scan.cancel', requestId: 'r1' };
    expect(scanOperation.toHandler.parse(start)).toEqual(start);
    expect(scanOperation.toHandler.parse(cancel)).toEqual(cancel);
  });

  it('accepts the messages a handler sends back', () => {
    const messages = [
      { type: 'scan.progress', requestId: 'r1', payload: { elementsSoFar: 2000 } },
      {
        type: 'scan.done',
        requestId: 'r1',
        payload: { elementCount: 3412, shadowRootCount: 2, durationMs: 18.4, url: 'https://example.com/' },
      },
      { type: 'scan.error', requestId: 'r1', code: 'restricted_page', message: 'chrome://extensions/' },
    ];
    for (const message of messages) expect(scanOperation.toCaller.parse(message)).toEqual(message);
  });

  it('offers the base error codes plus the scan-specific ones', () => {
    expect(scanOperation.errorCode.options).toEqual([
      'cancelled',
      'internal',
      'restricted_page',
      'no_access',
    ]);
  });

  it('rejects messages from another operation, without a request id, or with an unknown error code', () => {
    expect(
      scanOperation.toHandler.safeParse({ type: 'snapshot.start', requestId: 'r1', payload: {} }).success,
    ).toBe(false);
    expect(scanOperation.toHandler.safeParse({ type: 'scan.start', payload: {} }).success).toBe(false);
    expect(
      scanOperation.toCaller.safeParse({ type: 'scan.error', requestId: 'r1', code: 'oops', message: '' })
        .success,
    ).toBe(false);
  });

  it('rejects impossible results', () => {
    const done = {
      type: 'scan.done',
      requestId: 'r1',
      payload: { elementCount: -1, shadowRootCount: 0, durationMs: 1, url: '' },
    };
    expect(scanOperation.toCaller.safeParse(done).success).toBe(false);
  });
});

describe('scanOperation types', () => {
  it('derives concrete request, progress, result and error-code types', () => {
    expectTypeOf<RequestOf<typeof scanOperation>>().toEqualTypeOf<Record<string, never>>();
    expectTypeOf<ProgressOf<typeof scanOperation>>().toEqualTypeOf<{ elementsSoFar: number }>();
    expectTypeOf<ScanResult>().toEqualTypeOf<{
      elementCount: number;
      shadowRootCount: number;
      durationMs: number;
      url: string;
    }>();
    expectTypeOf<ScanErrorCode>().toEqualTypeOf<'cancelled' | 'internal' | 'restricted_page' | 'no_access'>();
  });
});
