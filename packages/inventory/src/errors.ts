export type InventoryErrorCode =
  /** The analysis breaks its own invariants: a component lists an atom the analysis does not have. */
  'invalid_analysis';

/** A failure the inventory layer reports on purpose. Anything else thrown is a bug. */
export class InventoryError extends Error {
  override readonly name = 'InventoryError';

  constructor(
    readonly code: InventoryErrorCode,
    message: string,
  ) {
    super(message);
  }
}
