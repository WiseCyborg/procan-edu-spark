import { evaluateCandidate, evaluateSnapshot } from "./evaluator.ts";
import { hashCandidate, immutable, sha256 } from "./hash.ts";
import { retrieveLearning, type LearningEntry } from "./learning.ts";
import { callBounded, DEFAULT_RETRY, type Attempt, type DependencyBreaker, type RetryPolicy } from "./reliability.ts";
import { verifySnapshot } from "./snapshot.ts";
import { scriptFromSpec, segmentIds, toSegments } from "./text.ts";
import type { ArtifactHashes, Candidate, ClaimMap, Finding, ReasonCode, Scorecard, SlideSpec, Snapshot } from "./types.ts";

export const MAX_DRAFT_ITERATIONS = 3;

/** Off unless the value is exactly "true". */
export const loopEnabled = (value: string | undefined | null): boolean => value === "true";

export interface Proposal { slideSpec: SlideSpec; claimMap: ClaimMap; rationale: string }
export interface ProposalRequest {
  snapshot: Snapshot;
  iteration: number;
  current: Candidate | null;
  failing: Finding[];
  /** Segments the proposer may change. Edits anywhere else are discarded. */
  editable: string[];
  lessons: LearningEntry[];
}
export interface Proposer {
  modelId: string;
  /** The staged loop refuses anything other than false. */
  external: boolean;
  estimateCostUsd(req: ProposalRequest): number;
  propose(req: ProposalRequest): Promise<Proposal>;
}

export interface SegmentChange { segmentId: string; before: string | null; after: string; reasonCodes: ReasonCode[] }
export interface Iteration {
  number: number;
  modelId: string;
  templateVersion: string;
  rationale: string;
  editable: string[];
  changes: SegmentChange[];
  discardedEdits: string[];
  lessonIds: string[];
  retries: Attempt[];
  estimatedCostUsd: number;
  durationMs: number;
  scorecard: Scorecard;
  hashes: ArtifactHashes;
}
export interface RunRecord {
  runId: string;
  mode: "dry_run";
  /** There is deliberately no "approved" status here. */
  status: "candidate_ready_for_human_review" | "escalated" | "paused" | "dead_letter";
  reason: string;
  snapshotHashes: Snapshot["hashes"];
  baseline: Scorecard | null;
  iterations: Iteration[];
  candidate: Candidate | null;
  hashes: ArtifactHashes | null;
  sourceFindings: Finding[];
  estimatedCostUsd: number;
  durationMs: number;
}

/** Append-only. The staged build ships only this in-memory version. */
export class DryRunStore {
  private runs = new Map<string, RunRecord>();
  get(id: string) { return this.runs.get(id) ?? null; }
  put(run: RunRecord) {
    if (this.runs.has(run.runId)) throw new Error("run_record_is_immutable");
    this.runs.set(run.runId, immutable(run));
    return this.runs.get(run.runId)!;
  }
}

export interface LoopDeps {
  enabled: boolean;
  proposer: Proposer;
  store: DryRunStore;
  breaker: DependencyBreaker;
  lessons?: readonly LearningEntry[];
  isPaused?: () => boolean;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  retry?: RetryPolicy;
  maxIterations?: number;
}

function segmentPart(spec: SlideSpec, i: number): unknown {
  if (i === 0) return spec.title;
  return i === spec.slides.length + 1 ? spec.closing : spec.slides[i - 1];
}

/** Applies only editable segments; everything that already passed is carried over untouched. */
function merge(current: Candidate | null, p: Proposal, editable: string[]): { spec: SlideSpec; claimMap: ClaimMap; discarded: string[] } {
  const spec = structuredClone(p.slideSpec);
  if (!current) return { spec, claimMap: structuredClone(p.claimMap), discarded: [] };
  const ids = segmentIds(current.slideSpec);
  if (ids.length !== segmentIds(spec).length) throw new Error("proposal_changed_slide_count");
  const claimMap: ClaimMap = {};
  const discarded: string[] = [];
  ids.forEach((id, i) => {
    if (editable.includes(id)) { claimMap[id] = [...(p.claimMap[id] ?? [])]; return; }
    const old = current.slideSpec;
    if (JSON.stringify([segmentPart(old, i), old.narration[i]]) !== JSON.stringify([segmentPart(spec, i), spec.narration[i]])) discarded.push(id);
    if (i === 0) spec.title = structuredClone(old.title);
    else if (i === ids.length - 1) spec.closing = structuredClone(old.closing);
    else spec.slides[i - 1] = structuredClone(old.slides[i - 1]);
    spec.narration[i] = old.narration[i];
    claimMap[id] = [...(current.claimMap[id] ?? [])];
  });
  return { spec, claimMap, discarded };
}

const errorsOf = (s: Scorecard) => s.findings.filter((f) => f.severity === "error");
const signature = (s: Scorecard) => errorsOf(s).map((f) => `${f.code}:${f.segmentId}:${f.claimId ?? ""}`).sort().join("|");

/**
 * snapshot -> draft -> deterministic score -> repair failing segments -> repeat (max 3).
 * Ends in human review or escalation. It has no approve, render or publish step.
 */
export async function runLoop(snapshot: Snapshot, deps: LoopDeps, seed: Candidate | null = null): Promise<RunRecord> {
  if (!deps.enabled) throw new Error("video_learning_loop_disabled");
  if (deps.proposer.external) throw new Error("external_proposer_not_allowed_in_dry_run");
  if (!(await verifySnapshot(snapshot))) throw new Error("snapshot_hash_mismatch");

  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const isPaused = deps.isPaused ?? (() => false);
  const lessons = deps.lessons ?? [];
  const limit = Math.max(1, Math.min(MAX_DRAFT_ITERATIONS, Math.floor(deps.maxIterations ?? MAX_DRAFT_ITERATIONS) || 1));
  const runId = await sha256({
    snapshot: snapshot.hashes.snapshot, model: deps.proposer.modelId, limit, retry: deps.retry ?? DEFAULT_RETRY,
    lessons: lessons.map((l) => l.id), seed: seed ? (await hashCandidate(seed)).candidate : null,
  });
  const existing = deps.store.get(runId);
  if (existing) return existing;

  const started = now();
  const iterations: Iteration[] = [];
  const sourceFindings = evaluateSnapshot(snapshot);
  let current = seed;
  let scorecard = seed ? evaluateCandidate(snapshot, seed) : null;
  const baseline = scorecard;

  const finish = async (status: RunRecord["status"], reason: string): Promise<RunRecord> => {
    const record: RunRecord = {
      runId, mode: "dry_run", status, reason, snapshotHashes: snapshot.hashes, baseline, iterations, candidate: current,
      hashes: current ? await hashCandidate(current) : null, sourceFindings,
      estimatedCostUsd: iterations.reduce((n, i) => n + i.estimatedCostUsd, 0), durationMs: now() - started,
    };
    // A pause is temporary: it is returned but not recorded, so the same run can resume later.
    return status === "paused" ? immutable(record) : deps.store.put(record);
  };

  if (sourceFindings.length) return finish("escalated", `source_needs_review: ${[...new Set(sourceFindings.map((f) => f.code))].join(", ")}`);
  if (scorecard?.passed) return finish("candidate_ready_for_human_review", "all_checks_passed");

  for (let number = 1; number <= limit; number++) {
    const failing = scorecard ? errorsOf(scorecard) : [];
    if (failing.some((f) => f.segmentId === null) && current) return finish("escalated", `not_repairable_by_draft: ${failing.find((f) => f.segmentId === null)!.code}`);
    const editable = current ? [...new Set(failing.map((f) => f.segmentId!))] : ["all"];
    const picked = retrieveLearning(lessons, snapshot, failing.map((f) => f.code));
    const request: ProposalRequest = immutable({ snapshot, iteration: number, current, failing, editable, lessons: picked });
    const estimatedCostUsd = deps.proposer.estimateCostUsd(request);

    const t0 = now();
    const call = await callBounded(() => deps.proposer.propose(request), { breaker: deps.breaker, isPaused, wait, policy: deps.retry });
    if (call.ok === false) return finish(call.outcome, call.reason);

    let merged: ReturnType<typeof merge>;
    try { merged = merge(current, call.value, editable); } catch (e) { return finish("escalated", (e as Error).message); }
    const next: Candidate = {
      snapshotHash: snapshot.hashes.snapshot, templateVersion: snapshot.body.template.version, language: "en",
      lanes: [...snapshot.body.lanes], audience: snapshot.body.audience, slideSpec: merged.spec,
      script: scriptFromSpec(merged.spec), claimMap: merged.claimMap,
    };
    const nextCard = evaluateCandidate(snapshot, next);
    const old = current ? toSegments(current.slideSpec) : [];
    const changes: SegmentChange[] = toSegments(next.slideSpec).flatMap((seg, i) => {
      const render = (s: typeof seg) => [s.narration, ...s.onScreen].join("\n");
      const before = old[i] ? render(old[i]) : null;
      return before === render(seg) ? [] : [{ segmentId: seg.id, before, after: render(seg), reasonCodes: [...new Set(failing.filter((f) => f.segmentId === seg.id).map((f) => f.code))] }];
    });
    iterations.push({
      number, modelId: deps.proposer.modelId, templateVersion: next.templateVersion, rationale: call.value.rationale, editable, changes,
      discardedEdits: merged.discarded, lessonIds: picked.map((l) => l.id), retries: call.attempts, estimatedCostUsd,
      durationMs: now() - t0, scorecard: nextCard, hashes: await hashCandidate(next),
    });

    const previous = scorecard;
    current = next;
    scorecard = nextCard;
    if (nextCard.passed) return finish("candidate_ready_for_human_review", "all_checks_passed");
    if (previous && (signature(previous) === signature(nextCard) || errorsOf(nextCard).length >= errorsOf(previous).length)) return finish("escalated", "no_progress");
  }
  return finish("escalated", "iteration_limit_reached");
}
