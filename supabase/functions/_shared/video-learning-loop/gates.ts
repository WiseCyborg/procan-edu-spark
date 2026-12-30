import { hashCandidate, immutable, sha256 } from "./hash.ts";
import type { RunRecord } from "./loop.ts";
import { citations, figures, normalizeNumbers, normalizeText } from "./text.ts";
import type { ArtifactHashes, Candidate } from "./types.ts";

/**
 * Human sign-off, render eligibility and post-render QA. These functions only
 * answer "is this allowed?". None of them approves, renders or publishes.
 *
 * `actor` is trusted input here. In production it must come from a verified
 * session on the server, never from a request body.
 */
export interface Actor { id: string; type: "human" | "agent" }
export interface SignOff extends ArtifactHashes {
  id: string;
  runId: string;
  reviewerId: string;
  decision: "approved" | "changes_requested";
  signedAt: string;
}

export async function signCandidate(
  run: RunRecord,
  input: { actor: Actor; designatedReviewers: string[]; decision: SignOff["decision"]; reviewedScriptHash: string; reviewedSlideSpecHash: string; signedAt: string },
): Promise<SignOff> {
  if (input.actor.type !== "human") throw new Error("only_a_person_can_sign");
  if (!input.designatedReviewers.includes(input.actor.id)) throw new Error("not_a_designated_reviewer");
  if (run.status !== "candidate_ready_for_human_review" || !run.candidate) throw new Error("candidate_not_ready");
  const hashes = await hashCandidate(run.candidate);
  if (hashes.script !== input.reviewedScriptHash) throw new Error("reviewed_script_is_not_this_candidate");
  if (hashes.slideSpec !== input.reviewedSlideSpecHash) throw new Error("reviewed_slides_are_not_this_candidate");
  const body = { ...hashes, runId: run.runId, reviewerId: input.actor.id, decision: input.decision, signedAt: input.signedAt };
  return immutable({ ...body, id: await sha256(body) });
}

export interface GateResult { allowed: boolean; reasons: string[] }
const gate = (reasons: string[]): GateResult => ({ allowed: reasons.length === 0, reasons });

/** Any edit to script, slides or source after sign-off makes the sign-off invalid. */
export async function checkRenderEligibility(
  signOff: SignOff | null, candidate: Candidate, ctx: { currentSnapshotHash: string; paused: boolean },
): Promise<GateResult> {
  if (!signOff) return gate(["no_sign_off"]);
  const h = await hashCandidate(candidate);
  return gate([
    signOff.decision !== "approved" && "changes_requested",
    signOff.script !== h.script && "script_changed_after_sign_off",
    signOff.slideSpec !== h.slideSpec && "slides_changed_after_sign_off",
    signOff.candidate !== h.candidate && "candidate_changed_after_sign_off",
    signOff.snapshot !== ctx.currentSnapshotHash && "source_changed_after_sign_off",
    ctx.paused && "kill_switch",
  ].filter((r): r is string => !!r));
}

export interface OutputEvidence {
  signOffId: string;
  renderedScriptHash: string;
  renderedSlideSpecHash: string;
  collectedBy: string;
  transcript: string;
  captions: string;
  playback: { httpStatus: number; contentType: string; durationSeconds: number; expectedDurationSeconds: number };
  audio: { hasTrack: boolean; longestSilenceSeconds: number };
  storage: { key: string; expectedBytes: number; storedBytes: number; expectedSha256: string; storedSha256: string };
}
export interface Rollback { previousPublicUrl: string | null; previousStorageKey: string | null; previousSlideSpecHash: string | null; firstPublication: boolean }

const words = (t: string) => normalizeText(normalizeNumbers(t)).replace(/[^\p{L}\p{N}.\s]/gu, " ").split(/\s+/).map((w) => w.replace(/\.$/, "")).filter(Boolean);

/** Word error rate (edit distance / reference words). */
export function wordErrorRate(reference: string, actual: string): number {
  const a = words(reference);
  const b = words(actual);
  if (!a.length) return b.length ? 1 : 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] / a.length;
}

/** Evidence check after a render. Passing means "a person may now decide", not "publish". */
export async function checkOutput(signOff: SignOff, candidate: Candidate, e: OutputEvidence, rollback: Rollback): Promise<GateResult & { next: "existing_human_publish_gate" | "hold" }> {
  const h = await hashCandidate(candidate);
  const exact = (t: string) => [...citations(t), ...figures(t)].join("|");
  const p = e.playback;
  const s = e.storage;
  const result = gate([
    signOff.decision !== "approved" && "not_approved",
    (signOff.script !== h.script || signOff.slideSpec !== h.slideSpec || signOff.candidate !== h.candidate) && "sign_off_no_longer_valid",
    (e.signOffId !== signOff.id || e.renderedScriptHash !== signOff.script || e.renderedSlideSpecHash !== signOff.slideSpec) && "rendered_from_a_different_artifact",
    e.collectedBy === signOff.reviewerId && "evidence_must_be_independent_of_reviewer",
    wordErrorRate(candidate.script, e.transcript) > 0.03 && "transcript_differs",
    exact(candidate.script) !== exact(e.transcript) && "transcript_changes_a_figure_or_citation",
    wordErrorRate(candidate.script, e.captions) > 0 && "captions_differ_from_script",
    !(p.httpStatus === 200 || p.httpStatus === 206) && "playback_failed",
    !p.contentType.startsWith("video/") && "not_a_video",
    !(p.durationSeconds > 0 && Math.abs(p.durationSeconds - p.expectedDurationSeconds) <= 2) && "duration_mismatch",
    (!e.audio.hasTrack || e.audio.longestSilenceSeconds > 5) && "audio_problem",
    (s.storedBytes <= 0 || s.storedBytes !== s.expectedBytes || !s.storedSha256 || s.storedSha256 !== s.expectedSha256) && "stored_file_mismatch",
    !rollback.firstPublication && !rollback.previousPublicUrl && !rollback.previousStorageKey && "no_rollback_link",
    !!rollback.previousStorageKey && rollback.previousStorageKey === s.key && "would_overwrite_published_file",
  ].filter((r): r is string => !!r));
  return { ...result, next: result.allowed ? "existing_human_publish_gate" : "hold" };
}
