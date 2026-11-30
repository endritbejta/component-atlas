export type StorageErrorCode =
  /** The browser refused the write: the extension's storage quota is used up. */
  | 'quota_exceeded'
  /** One scan is larger than the whole size cap, so keeping it would evict everything else. */
  | 'too_large'
  | 'not_found'
  /** A stored record no longer fits its schema. */
  | 'corrupt_record'
  /** The database is at a newer version than this build knows: an older build is running. */
  | 'version_too_new'
  /** Another tab or panel holds the database open at an older version and would not let go. */
  | 'blocked'
  /** IndexedDB failed for another reason (private mode restrictions, disk errors). */
  | 'unavailable';

/** A failure the store reports on purpose, with a code the panel can explain. */
export class StorageError extends Error {
  override readonly name = 'StorageError';

  constructor(
    readonly code: StorageErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

export const isStorageError = (error: unknown): error is StorageError => error instanceof StorageError;

const isQuotaError = (error: unknown) => error instanceof DOMException && error.name === 'QuotaExceededError';

/** An IndexedDB failure as a StorageError; StorageErrors pass through. */
export function toStorageError(error: unknown, doing: string): StorageError {
  if (isStorageError(error)) return error;
  if (isQuotaError(error))
    return new StorageError('quota_exceeded', `Storage is full: could not ${doing}.`, { cause: error });
  if (error instanceof DOMException && error.name === 'VersionError')
    return new StorageError('version_too_new', 'The history was saved by a newer version of the extension.', {
      cause: error,
    });
  const detail = error instanceof Error ? error.message : String(error);
  return new StorageError('unavailable', `Could not ${doing}: ${detail}`, { cause: error });
}
