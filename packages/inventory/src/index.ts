// The inventory layer: the engine's analysis with the user's overrides applied
// on top (rename, hide, merge, split), their re-attachment across rescans, and
// the exports. Pure TypeScript with no DOM and no Node APIs, and independent of
// the engine: the engine never sees an override.
export { applyOverrides } from './apply-overrides';
export { ATOM_MATCH_MIN, CLASS_WEIGHT, FINGERPRINT_MATCH_MIN, MAX_NAME_LENGTH, SHAPE_WEIGHT } from './config';
export { InventoryError, type InventoryErrorCode } from './errors';
export {
  buildInventoryExport,
  serializeInventoryJson,
  type ExportOptions,
  type ExportScan,
  type ExportThumbnail,
} from './export/export-json';
export { renderInventoryMarkdown } from './export/export-markdown';
export {
  MATCH_TIERS,
  NO_MARKS,
  isEdited,
  type ComponentMarks,
  type Inventory,
  type InventoryEntry,
  type LoggedOverride,
  type MatchTier,
  type OverrideOutcome,
} from './inventory';
export { LIST_SECTIONS, listSection, type ListSection, type SectionedComponent } from './list-section';
export { toComponentName } from './names';
export {
  componentThumbnail,
  firstThumbnail,
  thumbnailDataUri,
  variantThumbnail,
  type ThumbnailLookup,
} from './thumbnails/thumbnails';
export {
  overridesOn,
  proposeHide,
  proposeMerge,
  proposeRename,
  proposeSplit,
  type Proposal,
  type ProposalRejection,
} from './propose';
