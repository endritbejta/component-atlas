import { StorageError, toStorageError } from '../errors';
import type { Migration } from './migrations';

/**
 * Opens (and creates or upgrades) the database. Every connection closes when
 * another wants to upgrade it, so a panel left open on an old build never
 * blocks a new one.
 */
export function openDatabase(
  factory: IDBFactory,
  name: string,
  migrations: readonly Migration[],
): Promise<IDBDatabase> {
  const version = checkedVersion(migrations);
  return new Promise((resolve, reject) => {
    let settled = false;
    const request = factory.open(name, version);
    request.onupgradeneeded = (event) => {
      const transaction = request.transaction;
      if (!transaction) return; // never null during upgradeneeded
      for (const migration of migrations) {
        if (migration.version > event.oldVersion) migration.upgrade(request.result, transaction);
      }
    };
    request.onblocked = () => {
      settled = true;
      reject(new StorageError('blocked', 'Close other Component Atlas panels to upgrade the saved history.'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => {
      reject(toStorageError(request.error, 'open the saved history'));
    };
  });
}

/** Migrations must number 1, 2, 3, … with no gap: a gap would skip a schema step. */
function checkedVersion(migrations: readonly Migration[]): number {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1)
      throw new RangeError(`Migration ${index} has version ${migration.version}; expected ${index + 1}`);
  });
  const latest = migrations.at(-1);
  if (!latest) throw new RangeError('At least one migration is needed');
  return latest.version;
}
