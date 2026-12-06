import { z } from 'zod';
import { COMPONENT_CATEGORIES } from './labels';

/**
 * The engine's result for one snapshot. It crosses package boundaries (engine
 * → CLI and eval today, Web Worker → side panel in task 5), so it is defined
 * here with a schema, like the snapshot itself.
 */

const count = z.number().int().nonnegative();
const nodeId = count;
const durationMs = z.number().nonnegative();
const ratio = z.number().min(0).max(1);
/** 64-bit hash, 16 lower-case hex digits: atom, component and variant ids, shape hashes. */
export const hash64Schema = z.string().regex(/^[0-9a-f]{16}$/);
const hash = hash64Schema;

/** Why a logical node did not become a candidate (plan §6.4). */
export const REJECTION_REASONS = [
  /** Inside a closed dialog, menu or popover: nothing on screen to point at. */
  'hidden',
  /** Under the minimum area. */
  'too_small',
  /** Subtree over the size cap and not a landmark. */
  'too_large',
  /** A text-only element with no box styling: typography, not a component. */
  'plain_text',
  /** No box styling, not interactive or semantic, fewer than two children, not a custom element. */
  'not_meaningful',
] as const;

/**
 * Exact atom: candidates with the same shape hash and coarse style signature.
 * Approximate clustering merges atoms into components; it never splits one.
 */
export const atomSchema = z.object({
  /** Stable: derived from the grouping key, so the same component keeps its id across scans. */
  id: hash,
  shapeHash: hash,
  /** Readable coarse style of the root, e.g. `bg:fff fg:333 bd:box r:5-12 sh:1 fs:m fw:4 op:1`. */
  styleSignature: z.string().min(1),
  /** Human-readable structure of the first instance, e.g. `article(img, div(h3, span[price]), button)`. */
  descriptor: z.string().min(1),
  tag: z.string().min(1),
  role: z.string().nullable(),
  landmark: z.boolean(),
  /** Instances recorded in the snapshot plus run tails the extractor counted but omitted. */
  instanceCount: count,
  /** Node ids of the recorded instances (the innermost node of each collapsed wrapper chain), ascending. */
  instances: z.array(nodeId).min(1),
  /** Normalised class tokens every instance carries, sorted. */
  classTokens: z.array(z.string()),
  /** Style-scope ids every instance carries, sorted. */
  scopeIds: z.array(z.string()),
  /** The top-level component the atom belongs to, directly or through one of its parts. */
  component: hash,
});

/**
 * The naming rules (plan §6.9), in the order they run; the first that answers
 * names the component. Source names (Phase 3) will be a rule before these.
 */
export const NAME_RULES = [
  /** `<product-card>`. */
  'custom-element',
  /** `data-testid="product-card"`. */
  'test-id',
  /** Words the instances agree on: a control's label ("Add to cart"), a landmark's ("Related"). */
  'text',
  /** A landmark or widget role: navigation, banner, dialog, tablist, button. */
  'aria',
  /** A content signature or atomic kind: image + heading + price, a row of stars, a badge. */
  'content',
  /** A class token holding a component word: `nav-item`, `btn`. */
  'class',
  /** A link or list item inside a landmark: `FooterLink`. */
  'context',
  /** Any other author-written class token. */
  'class-name',
  /** Position and size: full width at the top, small and pill-round. */
  'geometry',
  /** The root tag, when nothing else says more. */
  'structure',
] as const;

/** How much a name can be trusted: the plan's `semantic` confidence input is 1, 0.5 and 0. */
export const NAME_STRENGTHS = ['strong', 'weak', 'fallback'] as const;

/** Why a component has its name: the "why this name" line. */
export const nameEvidenceSchema = z.object({
  rule: z.enum(NAME_RULES),
  strength: z.enum(NAME_STRENGTHS),
  /** The evidence in a few words: `class "nav-item"`, `role navigation`, `price + image + heading`. */
  signal: z.string().min(1),
  /** What told this component apart from a more frequent one with the same base name, or null. */
  qualifier: z.string().min(1).nullable(),
});

/** A PascalCase identifier, so a name can stand as a code component's name. */
export const componentNameSchema = z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'PascalCase identifier');
const componentName = componentNameSchema;

/**
 * A group of a component's member atoms that look alike (plan §6.7), labelled
 * by how it differs from the most common look.
 */
export const variantSchema = z.object({
  /** Its most frequent atom's id: stable across scans. */
  id: hash,
  /** `default` for the most common look, else its differences joined: `danger`, `+ icon, red`. */
  label: z.string().min(1),
  /** What sets it apart from the default, most telling first; empty for the default. */
  differences: z.array(z.string().min(1)),
  /** Member atom ids, the most frequent first; every member atom is in exactly one variant. */
  atoms: z.array(hash).min(1),
  instanceCount: count,
  /** Node ids of the recorded instances, ascending. */
  instances: z.array(nodeId).min(1),
});

/** UI bands (plan §6.8): high ≥ 0.80, medium ≥ 0.60, low below. */
export const CONFIDENCE_BANDS = ['high', 'medium', 'low'] as const;

export const confidenceSchema = z.object({
  score: ratio,
  band: z.enum(CONFIDENCE_BANDS),
  /** The plan's weighted inputs; the source-evidence override waits for Phase 3. */
  inputs: z.object({
    cohesion: ratio,
    support: ratio,
    separation: ratio,
    /**
     * 1 for a strong naming rule, 0.5 for a weak one, 0 for the structural fallback; since engine
     * 0.6 halved for a name told apart from a more trusted component's by evidence, 0 by a number.
     */
    semantic: ratio,
    consistency: ratio,
    /** Share of instances that are not a lone piece of another component. Absent before engine 0.6. */
    standalone: ratio.optional(),
  }),
});

/** Fields a component and a part share: a cluster of atoms and its instances. */
const clusterFields = {
  /** The medoid atom's id: stable across scans, the key user overrides will use. */
  id: hash,
  /** Member atom ids, the medoid first. */
  atoms: z.array(hash).min(1),
  /** The medoid's structure, e.g. `article(img, div(h3, span[price]), button)`. */
  descriptor: z.string().min(1),
  tag: z.string().min(1),
  role: z.string().nullable(),
  /** Instances recorded in the snapshot plus run tails the extractor counted but omitted. */
  instanceCount: count,
  /** Node ids of the recorded instances, ascending. */
  instances: z.array(nodeId).min(1),
};

/**
 * A cluster folded into a component by the parts rule (plan §6.7): nearly all
 * of its instances sit inside the component's instances, one per instance.
 */
export const partSchema = z.object({
  ...clusterFields,
  /** The part's own name by the same rules, not made unique: `Price`, `Rating`. */
  name: componentName,
  category: z.enum(COMPONENT_CATEGORIES),
  /** Share of the component's instances that contain this part: below 1 for an optional part. */
  coverage: ratio,
  /** Instances outside every instance of the component: counted here, listed nowhere. */
  outside: count,
});

/** A reusable unit for the inventory: a cluster of near-duplicate atoms with its parts. */
export const componentSchema = z.object({
  ...clusterFields,
  /** Unique among the page's components (plan §6.9). The descriptor stays as the structural fallback. */
  name: componentName,
  nameEvidence: nameEvidenceSchema,
  category: z.enum(COMPONENT_CATEGORIES),
  /** The default look first, then by instance count. */
  variants: z.array(variantSchema).min(1),
  /** The medoid's coarse style signature. */
  styleSignature: z.string().min(1),
  landmark: z.boolean(),
  /** Normalised class tokens every member atom shares, sorted. */
  classTokens: z.array(z.string()),
  /** Style-scope ids every member atom shares, sorted. */
  scopeIds: z.array(z.string()),
  confidence: confidenceSchema,
  /** By instance count (descending), then id. */
  parts: z.array(partSchema),
});

export const pageAnalysisSchema = z.object({
  engineVersion: z.string().min(1),
  counts: z.object({
    /** Records in the snapshot. */
    nodes: count,
    /** Nodes left after wrapper collapsing. */
    logicalNodes: count,
    candidates: count,
    /** Distinct (shape hash, style signature) groups among the candidates: every exact atom. */
    groups: count,
    /** Atoms listed: members of a kept component or of one of its parts. */
    atoms: count,
    /** Clusters of atoms before the keep rule. */
    clusters: count,
    /** Top-level components: clusters with two or more instances, or a landmark, that are not parts and score at least `minConfidence`. */
    components: count,
    /** Clusters folded into a component as parts. */
    parts: count,
    /** Clusters dropped as mere frames around another component's instances (a grid cell around a card). */
    frames: count,
  }),
  /** Logical nodes rejected as candidates, by reason. */
  rejected: z.record(z.enum(REJECTION_REASONS), count),
  /** Wall-clock time per phase, in ms. The only non-deterministic part of the result. */
  timings: z.object({
    tree: durationMs,
    candidates: durationMs,
    fingerprints: durationMs,
    atoms: durationMs,
    /** Blocking, similarity and linkage. */
    clustering: durationMs,
    /** Keep rule, parts and confidence. */
    refine: durationMs,
    total: durationMs,
  }),
  /** Top-level components, by instance count (descending), then id. */
  components: z.array(componentSchema),
  /** Member atoms of the components and their parts, by instance count (descending), then grouping key. */
  atoms: z.array(atomSchema),
});

export type RejectionReason = (typeof REJECTION_REASONS)[number];
export type NameRule = (typeof NAME_RULES)[number];
export type NameStrength = (typeof NAME_STRENGTHS)[number];
export type NameEvidence = z.infer<typeof nameEvidenceSchema>;
export type Variant = z.infer<typeof variantSchema>;
export type Atom = z.infer<typeof atomSchema>;
export type ConfidenceBand = (typeof CONFIDENCE_BANDS)[number];
export type Confidence = z.infer<typeof confidenceSchema>;
export type Part = z.infer<typeof partSchema>;
export type Component = z.infer<typeof componentSchema>;
export type PageAnalysis = z.infer<typeof pageAnalysisSchema>;
