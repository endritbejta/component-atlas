/**
 * Re-attachment thresholds (plan §7, "matching components across scans").
 * An override first re-attaches by id: on an unchanged page that is all it
 * needs. When the engine's grouping moved, it falls back to its member atoms,
 * then to the structural fingerprint, one component per override target.
 */

/** Jaccard of member atom ids at or above which a component is the override's target. */
export const ATOM_MATCH_MIN = 0.5;

/**
 * Fingerprint score at or above which a component of the same root (tag and
 * role) is the target. The score is the weighted mean of the Jaccard of the
 * atoms' shape hashes and of the shared class tokens; tokens are left out
 * when either side has none, as the engine's similarity does.
 */
export const FINGERPRINT_MATCH_MIN = 0.75;
export const SHAPE_WEIGHT = 0.7;
export const CLASS_WEIGHT = 0.3;

/** Longest name a rename accepts. */
export const MAX_NAME_LENGTH = 64;
