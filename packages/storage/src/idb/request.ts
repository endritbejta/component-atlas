/**
 * Promises over IndexedDB's events. A transaction commits as soon as no
 * request is pending, so a transaction body may await only requests made on
 * that transaction, never anything else.
 */

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new DOMException('Request failed', 'UnknownError'));
    };
  });
}

/**
 * Runs `body` in one transaction and resolves with its result once the
 * transaction has committed. A throw in `body` aborts the transaction; an
 * abort (a quota error lands here, at commit) rejects with its error.
 */
export async function runTransaction<T>(
  db: IDBDatabase,
  stores: readonly string[],
  mode: IDBTransactionMode,
  body: (transaction: IDBTransaction) => Promise<T>,
): Promise<T> {
  const transaction = db.transaction([...stores], mode);
  const committed = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new DOMException('Transaction aborted', 'AbortError'));
    };
  });
  let result: T;
  try {
    result = await body(transaction);
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // Finished already: the abort below reports the failure.
    }
    await committed.catch(() => undefined);
    throw error;
  }
  await committed;
  return result;
}
