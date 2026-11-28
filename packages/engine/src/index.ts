// Detection engine. Pure TypeScript that runs in a Web Worker and in Node, so
// it must never touch the DOM or Node APIs: tsconfig gives it the WebWorker
// lib only. `analyzeSnapshot` is the entry point; the stages are exported so
// the eval harness and approximate clustering can compose them.
export { analyzeSnapshot, type AnalyzeOptions } from './analyze';
export { buildExactAtoms, type ExactAtom, type ExactAtomResult } from './atoms/exact-atoms';
export {
  REJECTION_RULES,
  isInteractive,
  isLandmark,
  rejectionReason,
  type NodeFacts,
} from './candidates/rules';
export { nodeFacts, selectCandidates, type CandidateSelection } from './candidates/select';
export { DEFAULT_SETTINGS, ENGINE_VERSION, resolveSettings, type EngineSettings } from './config';
export { EngineError, type EngineErrorCode } from './errors';
export { describeStructure } from './fingerprint/descriptor';
export { fingerprintCandidates, type Candidate } from './fingerprint/fingerprint';
export { computeShapeHashes, runsOf, type Run, type ShapeHashes } from './fingerprint/shape-hash';
export { pathShingles } from './fingerprint/shingles';
export { UNSTYLED_SIGNATURE, styleSignature } from './fingerprint/style-signature';
export { hash64 } from './hash';
export {
  CLASS_RULES,
  classifyClass,
  normaliseClasses,
  type ClassFacet,
  type ClassKind,
  type NormalisedClasses,
} from './normalise/classes/normalise-classes';
export { isGeneratedHash } from './normalise/classes/generated-hash';
export { isUtilityClass } from './normalise/classes/utility';
export { parseColour, type Rgba } from './normalise/colour';
export { coarseColour, hasBoxStyle } from './normalise/style-facts';
export { nodeLabel, nodeToken } from './normalise/token';
export { buildLogicalTree, isTransparentWrapper, type LogicalTree } from './tree/logical-tree';
export { buildSnapshotTree, type SnapshotTree } from './tree/snapshot-tree';
