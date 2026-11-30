import { StorageError } from '@component-atlas/storage';
import { describe, expect, it } from 'vitest';
import { storageMessage } from './storage-message';

describe('storageMessage', () => {
  it('says how to make room when storage is full', () => {
    expect(
      storageMessage(new StorageError('quota_exceeded', 'Storage is full: could not save the scan.')),
    ).toBe("Storage is full: could not save the scan. Delete old scans or clear a site's data to make room.");
  });

  it('keeps the store’s own words otherwise, and an unknown error’s message', () => {
    expect(storageMessage(new StorageError('not_found', 'That scan is no longer saved.'))).toBe(
      'That scan is no longer saved.',
    );
    expect(storageMessage(new Error('boom'))).toBe('boom');
  });
});
