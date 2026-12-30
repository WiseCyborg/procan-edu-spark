/**
 * Video learning loop: shared types.
 *
 * STAGED, NOT WIRED TO PRODUCTION. Nothing in this folder performs network,
 * database, storage, render or publish work. `SlideSpec` is the exact shape
 * already stored in video_assets.slide_spec and edited in Video Studio.
 */

export interface SlideSpec {
  title: { module: string; lines: string[]; subtitle: string; chip: string };
  slides: { heading: string; bullets: string[]; chip?: string; key?: boolean }[];
  /** title, one per slide, closing: always slides.length + 2 entries. */
  narration: string[];
  closing: { lines: string[]; sub: string; chip: string };
}

/** `unverified` is any status we do not recognise; it is never teachable. */
export type AuthorityStatus = "current" | "proposed" | "superseded" | "unverified";
/** Statute and regulation stay separate authorities even when they cover the same topic. */
export type AuthorityKind = "statute" | "regulation" | "guidance";

export interface AuthoritySource {
  section: string;
  title: string;
  kind: AuthorityKind;
  status: AuthorityStatus;
  statusLabel?: string;
  versionHash: string;
  text: string;
}

export interface CanonicalClaim {
  id: string;
  statement: string;
  section: string;
  sourceVersionHash: string;
  kind: AuthorityKind;
  status: AuthorityStatus;
  topic: string;
  /** Canonical figure tokens, e.g. "90 day". See text.ts. */
  figures: string[];
  cadenceMonths?: number;
  /** For proposed claims: words that tie a figure to this claim. */
  matchTerms?: string[];
  objectiveIds: string[];
  lanes: string[];
  critical: boolean;
}

export interface GlossaryEntry {
  term: string;
  /** language -> accepted renderings. Use the term itself for do-not-translate. */
  renderings: Record<string, string[]>;
}

export interface SnapshotBody {
  schemaVersion: 1;
  moduleId: string;
  moduleNumber: number;
  moduleVersion: number;
  moduleTitle: string;
  canonicalContent: string;
  objectives: { id: string; text: string }[];
  lanes: string[];
  audience: "agent" | "manager" | "consumer";
  language: "en";
  sources: AuthoritySource[];
  claims: CanonicalClaim[];
  /** Machine-derived claim maps must be confirmed by a person before a candidate can be ready. */
  claimMapStatus: "confirmed" | "needs_confirmation";
  template: { id: string; version: string; approvedSpec: SlideSpec };
  previous: { script: string | null; slideSpec: SlideSpec | null };
  glossary: GlossaryEntry[];
}

export interface Snapshot {
  body: SnapshotBody;
  hashes: { snapshot: string; content: string; sources: string; template: string; previousScript: string | null; previousSlideSpec: string | null };
}

/** segment id ("title", "slide-1", …, "closing") -> claim ids */
export type ClaimMap = Record<string, string[]>;

export interface Candidate {
  snapshotHash: string;
  templateVersion: string;
  language: "en";
  lanes: string[];
  audience: SnapshotBody["audience"];
  slideSpec: SlideSpec;
  /** Always derived from slideSpec.narration by the loop. */
  script: string;
  claimMap: ClaimMap;
}

export interface ArtifactHashes {
  candidate: string;
  script: string;
  slideSpec: string;
  snapshot: string;
}

export type ReasonCode =
  | "SOURCE_VERSION_MISMATCH" | "SOURCE_CONFLICT" | "AUTHORITY_CONFLICT" | "CLAIM_MAP_UNCONFIRMED"
  | "NARRATION_COUNT_MISMATCH" | "EMPTY_SEGMENT" | "SCRIPT_SLIDE_DRIFT" | "ONSCREEN_NARRATION_DRIFT" | "SLIDE_TEXT_TRUNCATED" | "INTERNAL_NOTE"
  | "UNKNOWN_CLAIM" | "CLAIM_OMITTED" | "CLAIM_FACT_MISSING" | "CITATION_MISSING" | "UNSUPPORTED_CITATION" | "UNSUPPORTED_FIGURE"
  | "OBJECTIVE_MISSING" | "CADENCE_CONTRADICTION" | "OBLIGATION_NEGATED"
  | "PROPOSED_AS_CURRENT" | "PROPOSED_MENTION" | "NON_CURRENT_AUTHORITY"
  | "LANE_MISMATCH" | "AUDIENCE_MISMATCH" | "TERMINOLOGY" | "PROVIDER_STATUS_CLAIM"
  | "ACCESSIBILITY_DENSITY" | "ACCESSIBILITY_LENGTH"
  | "TRANSLATION_CUE_MISMATCH" | "TRANSLATION_CITATION_CHANGED" | "TRANSLATION_FIGURE_CHANGED" | "GLOSSARY_TERM_MISSING";

export type Dimension =
  | "source_alignment" | "claims_and_citations" | "objectives" | "contradictions"
  | "authority_status" | "audience_and_terms" | "accessibility" | "multilingual";

export interface Finding {
  code: ReasonCode;
  dimension: Dimension;
  severity: "error" | "warning";
  /** Segment to repair. null means no draft edit can fix it. */
  segmentId: string | null;
  message: string;
  claimId?: string;
}

export interface Scorecard {
  passed: boolean;
  /** Share of dimensions with no error, 0-100. Reported only; never an approval. */
  score: number;
  dimensions: Record<Dimension, { errors: number; warnings: number }>;
  segments: Record<string, "pass" | "fail">;
  findings: Finding[];
  evaluator: string;
}
