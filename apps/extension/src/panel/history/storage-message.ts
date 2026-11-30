import { isStorageError } from '@component-atlas/storage';

/** What the panel says when the history fails: the store's own words, or the error's. */
export function storageMessage(error: unknown): string {
  if (isStorageError(error)) {
    switch (error.code) {
      case 'quota_exceeded':
        return `${error.message} Delete old scans or clear a site's data to make room.`;
      case 'corrupt_record':
        return `${error.message} Clearing this site's data removes it.`;
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : String(error);
}
