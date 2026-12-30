import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { evaluateCandidate, evaluateSnapshot, evaluateSubtitles } from "../../../supabase/functions/_shared/video-learning-loop/evaluator.ts";
import { biennialProposal, fixtureBody, fixtureSnapshot, goodProposal, MockProposer, withSegment } from "../../../supabase/functions/_shared/video-learning-loop/fixtures.ts";
import { checkOutput, checkRenderEligibility, signCandidate, type OutputEvidence } from "../../../supabase/functions/_shared/video-learning-loop/gates.ts";
import { hashCandidate } from "../../../supabase/functions/_shared/video-learning-loop/hash.ts";
import { addLearning, recurringErrors, retrieveLearning, type LearningInput } from "../../../supabase/functions/_shared/video-learning-loop/learning.ts";
import { DryRunStore, loopEnabled, MAX_DRAFT_ITERATIONS, runLoop, type LoopDeps, type Proposal } from "../../../supabase/functions/_shared/video-learning-loop/loop.ts";
import { DependencyBreaker, DependencyError } from "../../../supabase/functions/_shared/video-learning-loop/reliability.ts";
import { createSnapshot, snapshotFromRows } from "../../../supabase/functions/_shared/video-learning-loop/snapshot.ts";
import { citations, figures, scriptFromSpec, trainingCadences } from "../../../supabase/functions/_shared/video-learning-loop/text.ts";
import type { Candidate, Snapshot } from "../../../supabase/functions/_shared/video-learning-loop/types.ts";

const network = vi.fn(() => { throw new Error("no network allowed"); });
beforeEach(() => { network.mockClear(); vi.stubGlobal("fetch", network); });

const deps = (steps: (Proposal | Error)[], extra: Partial<LoopDeps> = {}) => {
  const proposer = new MockProposer(steps);
  return { enabled: true, proposer, store: new DryRunStore(), breaker: new DependencyBreaker(), now: () => 0, wait: async () => {}, ...extra, mock: proposer };
};
const candidateFrom = (s: Snapshot, p: Proposal): Candidate => ({
  snapshotHash: s.hashes.snapshot, templateVersion: s.body.template.version, language: "en", lanes: ["core"], audience: "agent",
  slideSpec: p.slideSpec, script: scriptFromSpec(p.slideSpec), claimMap: p.claimMap,
});
const codes = (s: Snapshot, p: Proposal) => evaluateCandidate(s, candidateFrom(s, p)).findings.map((f) => f.code);
const louis = { id: "reviewer-1", type: "human" as const };
const signed = async () => {
  const run = await runLoop(await fixtureSnapshot(), deps([goodProposal()]));
  const signOff = await signCandidate(run, { actor: louis, designatedReviewers: ["reviewer-1"], decision: "approved", reviewedScriptHash: run.hashes!.script, reviewedSlideSpecHash: run.hashes!.slideSpec, signedAt: "2026-12-30T00:00:00Z" });
  return { run, signOff, candidate: run.candidate! };
};

describe("legal content rules", () => {
  it("accepts the current annual rule", async () => {
    const s = await fixtureSnapshot();
    expect(evaluateCandidate(s, candidateFrom(s, goodProposal())).findings).toEqual([]);
  });

  it.each([
    "every two years after that", "every 2 years after that", "biennially", "every other year", "every 24 months",
  ])("flags annual vs biennial: %s", async (wording) => {
    const found = codes(await fixtureSnapshot(), withSegment(1, `Under COMAR 14.17.15.05, complete Responsible Vendor Training within ninety days and ${wording}.`));
    expect(found).toContain("CADENCE_CONTRADICTION");
    expect(found).toContain("PROPOSED_AS_CURRENT");
  });

  it("flags a biennial interval carried into the next sentence", async () => {
    expect(codes(await fixtureSnapshot(), withSegment(3, "Complete your training on time. You repeat it every two years."))).toContain("CADENCE_CONTRADICTION");
  });

  it("does not confuse the two-year ID card with training", async () => {
    expect(codes(await fixtureSnapshot(), withSegment(3, "Your training is annual, and your ID card renews every two years."))).toEqual([]);
  });

  it.each([
    "Training providers must update modules within ten days of written notification.",
    "The proposed rule means training providers must update modules within 10 days.",
  ])("does not let the proposed 10-day rule be taught as law: %s", async (line) => {
    expect(codes(await fixtureSnapshot(), withSegment(3, line))).toContain("PROPOSED_AS_CURRENT");
  });

  it("only warns when a proposal is clearly labelled as not law", async () => {
    const s = await fixtureSnapshot();
    const card = evaluateCandidate(s, candidateFrom(s, withSegment(3, "A proposed draft, which is not final law, would give training providers 10 days to update modules.")));
    expect(card.findings.map((f) => [f.code, f.severity])).toEqual([["PROPOSED_MENTION", "warning"]]);
  });

  it("blocks source labels and pipeline notes from learner narration", async () => {
    const s = await fixtureSnapshot();
    expect(codes(s, withSegment(3, "Programs shall cover licensing, PROPOSED informal web draft 9/16/26, not final law."))).toEqual(["INTERNAL_NOTE", "PROPOSED_MENTION"]);
    expect(codes(s, withSegment(3, "Scripts derived from the module content live in the production LMS."))).toEqual(["INTERNAL_NOTE"]);
  });

  it("escalates when current statute and regulation disagree, without choosing one", async () => {
    const body = fixtureBody();
    body.sources.push({ section: "36-1001", title: "Fixture statute", kind: "statute", status: "current", versionHash: "h", text: "fixture" });
    body.claims.push({ ...body.claims[0], id: "statute", kind: "statute", section: "36-1001", sourceVersionHash: "h", cadenceMonths: 24, critical: false });
    const d = deps([goodProposal()]);
    const run = await runLoop(await createSnapshot(body), d);
    expect(run.status).toBe("escalated");
    expect(run.reason).toContain("AUTHORITY_CONFLICT");
    expect(d.mock.calls).toBe(0);
  });

  it("catches omissions, missing objectives, invented facts and provider-status claims", async () => {
    const s = await fixtureSnapshot();
    const omitted = goodProposal();
    omitted.claimMap["slide-2"] = [];
    expect(codes(s, omitted)).toEqual(expect.arrayContaining(["CLAIM_OMITTED", "OBJECTIVE_MISSING"]));
    expect(codes(s, withSegment(3, "Report it within 48 hours under COMAR 14.17.99.01."))).toEqual(expect.arrayContaining(["UNSUPPORTED_FIGURE", "UNSUPPORTED_CITATION"]));
    expect(codes(s, withSegment(3, "Complete a Responsible Vendor Training program, this course, on time."))).toContain("PROVIDER_STATUS_CLAIM");
    expect(codes(s, withSegment(1, "Complete Responsible Vendor Training within 90 days and annually.", ["Within 90 days"]))).not.toContain("CITATION_MISSING"); // cited on screen
    expect(codes(s, withSegment(2, "Employer training is optional under COMAR 14.17.15.05."))).toContain("OBLIGATION_NEGATED");
  });

  it("rejects the wrong lane and audience", async () => {
    const s = await fixtureSnapshot();
    const found = evaluateCandidate(s, { ...candidateFrom(s, goodProposal()), lanes: ["grower"], audience: "manager" }).findings.map((f) => f.code);
    expect(found).toEqual(expect.arrayContaining(["LANE_MISMATCH", "AUDIENCE_MISMATCH"]));
  });
});

describe("script and slide alignment", () => {
  it("detects script/slide drift, screen-only figures and cut-off slide text", async () => {
    const s = await fixtureSnapshot();
    const c = candidateFrom(s, goodProposal());
    const drift = evaluateCandidate(s, { ...c, script: c.script.replace("ninety", "sixty") }).findings;
    expect(drift.map((f) => [f.code, f.segmentId])).toEqual([["SCRIPT_SLIDE_DRIFT", "slide-1"]]);
    expect(codes(s, withSegment(2, goodProposal().slideSpec.narration[2], ["Done in 90 days"]))).toContain("ONSCREEN_NARRATION_DRIFT");
    expect(codes(s, withSegment(2, goodProposal().slideSpec.narration[2], ["your employer also trains you on standard operating"]))).toContain("SLIDE_TEXT_TRUNCATED");
  });

  it("reads spoken numbers and citations", () => {
    expect(citations("COMAR fourteen point seventeen point twelve point ten")).toEqual(["14.17.12.10"]);
    expect(figures("up to ten thousand dollars within twenty-four hours")).toEqual(["10000 usd", "24 hour"]);
    expect(["one half of one percent", "half a percent", "point five percent", "0.5%"].map((t) => figures(t))).toEqual(Array(4).fill(["0.5 percent"]));
    expect(trainingCadences("Complete training within 90 days and annually thereafter.").map((h) => h.months)).toEqual([12]);
  });
});

describe("bounded repair loop", () => {
  it("is off unless explicitly enabled, and refuses external models", async () => {
    expect([undefined, "", "1", "TRUE", "true"].map(loopEnabled)).toEqual([false, false, false, false, true]);
    const s = await fixtureSnapshot();
    await expect(runLoop(s, deps([goodProposal()], { enabled: false }))).rejects.toThrow("disabled");
    const paid = Object.assign(new MockProposer([goodProposal()]), { external: true });
    await expect(runLoop(s, deps([], { proposer: paid }))).rejects.toThrow("external_proposer_not_allowed");
    expect(paid.calls).toBe(0);
  });

  it("repairs only the failing segment and discards edits elsewhere", async () => {
    const second = goodProposal();
    second.slideSpec.narration[3] = "Unrequested change.";
    const run = await runLoop(await fixtureSnapshot(), deps([biennialProposal(), second]));
    expect(run.status).toBe("candidate_ready_for_human_review");
    expect(run.iterations).toHaveLength(2);
    expect(run.iterations[1]).toMatchObject({ editable: ["slide-1"], discardedEdits: ["closing"] });
    expect(run.iterations[1].changes.map((c) => c.segmentId)).toEqual(["slide-1"]);
    expect(run.candidate!.slideSpec.narration[3]).toBe(goodProposal().slideSpec.narration[3]);
  });

  it("escalates when a repair makes no progress", async () => {
    const d = deps([biennialProposal()]);
    expect(await runLoop(await fixtureSnapshot(), d)).toMatchObject({ status: "escalated", reason: "no_progress" });
    expect(d.mock.calls).toBe(2);
  });

  it("never exceeds three drafts, even if asked to", async () => {
    const step = (n: number) => {
      const p = biennialProposal();
      p.slideSpec.narration[2] = goodProposal().slideSpec.narration[2] + " Report within 41 hours.".repeat(n > 1 ? 1 : 0);
      p.slideSpec.narration[3] = n > 2 ? "Report within 42 hours." : goodProposal().slideSpec.narration[3];
      return p;
    };
    const d = deps([step(3), step(2), step(1), goodProposal()], { maxIterations: 99 });
    const run = await runLoop(await fixtureSnapshot(), d);
    expect(run).toMatchObject({ status: "escalated", reason: "iteration_limit_reached" });
    expect(d.mock.calls).toBe(MAX_DRAFT_ITERATIONS);
  });

  it("is idempotent and keeps records immutable", async () => {
    const s = await fixtureSnapshot();
    const d = deps([goodProposal()]);
    const first = await runLoop(s, d);
    expect(await runLoop(s, d)).toBe(first);
    expect(d.mock.calls).toBe(1);
    expect(() => { first.candidate!.slideSpec.narration[0] = "x"; }).toThrow();
    expect(() => { (s.body as { canonicalContent: string }).canonicalContent = "x"; }).toThrow();
  });

  it("requires a person to confirm a machine-derived claim map", async () => {
    const b = fixtureBody();
    const s = await snapshotFromRows({
      module: { id: "m", module_number: 1, version: 1, title: "t", content: b.canonicalContent, comar_section_ref: "14.17.15.05", learning_objectives: ["x"], license_lanes: ["core"], is_manager_only: false },
      regulatory: b.sources.map((x) => ({ section_number: x.section, section_title: x.title, content_text: x.text, version_hash: x.versionHash, authority_status: x.status, authority_label: x.statusLabel ?? null })),
      asset: { draft_script: null, slide_spec: null },
    }, { template: b.template });
    expect(s.body.sources.map((x) => x.status)).toEqual(["current", "proposed"]);
    expect(s.body.claims.every((c) => c.status === "current")).toBe(true);
    expect(evaluateSnapshot(s).map((f) => f.code)).toEqual(["CLAIM_MAP_UNCONFIRMED"]);
  });
});

describe("dependency failures", () => {
  it("bounds retries with backoff, then dead-letters and stops calling", async () => {
    const waits: number[] = [];
    const d = deps([new DependencyError("timeout", "transient")], { wait: async (ms) => { waits.push(ms); } });
    const s = await fixtureSnapshot();
    expect(await runLoop(s, d)).toMatchObject({ status: "dead_letter", reason: "retries_exhausted: timeout" });
    expect(d.mock.calls).toBe(3);
    expect(waits).toEqual([2000, 4000]);
    // same run: replayed; a different run: held by the open breaker
    await runLoop(s, d);
    expect(await runLoop(s, { ...d, maxIterations: 2 })).toMatchObject({ status: "paused" });
    expect(d.mock.calls).toBe(3);
  });

  it("does not retry a permanent failure", async () => {
    const d = deps([new DependencyError("credit balance too low", "permanent")]);
    expect((await runLoop(await fixtureSnapshot(), d)).status).toBe("dead_letter");
    expect(d.mock.calls).toBe(1);
  });

  it("honours the kill switch and can resume afterwards", async () => {
    let paused = true;
    const d = deps([goodProposal()], { isPaused: () => paused });
    const s = await fixtureSnapshot();
    expect(await runLoop(s, d)).toMatchObject({ status: "paused", reason: "kill_switch" });
    expect(d.mock.calls).toBe(0);
    paused = false;
    expect((await runLoop(s, d)).status).toBe("candidate_ready_for_human_review");
  });
});

describe("human sign-off", () => {
  it("cannot be given by an agent, an undesignated person or for unread hashes", async () => {
    const { run } = await signed();
    const base = { actor: louis, designatedReviewers: ["reviewer-1"], decision: "approved" as const, reviewedScriptHash: run.hashes!.script, reviewedSlideSpecHash: run.hashes!.slideSpec, signedAt: "t" };
    await expect(signCandidate(run, { ...base, actor: { id: "reviewer-1", type: "agent" } })).rejects.toThrow("only_a_person");
    await expect(signCandidate(run, { ...base, actor: { id: "other", type: "human" } })).rejects.toThrow("designated");
    await expect(signCandidate(run, { ...base, reviewedSlideSpecHash: "old" })).rejects.toThrow("slides");
    await expect(signCandidate({ ...run, status: "escalated" }, base)).rejects.toThrow("not_ready");
    expect((await checkRenderEligibility(null, run.candidate!, { currentSnapshotHash: run.hashes!.snapshot, paused: false })).allowed).toBe(false);
  });

  it("is invalidated by any script, slide or source change", async () => {
    const { signOff, candidate } = await signed();
    const ctx = { currentSnapshotHash: candidate.snapshotHash, paused: false };
    expect(await checkRenderEligibility(signOff, candidate, ctx)).toEqual({ allowed: true, reasons: [] });
    expect((await checkRenderEligibility(signOff, { ...candidate, script: candidate.script + " " }, ctx)).reasons).toContain("script_changed_after_sign_off");
    const slides = structuredClone(candidate);
    slides.slideSpec.slides[0].bullets[0] = "Within 91 days";
    expect((await checkRenderEligibility(signOff, slides, ctx)).reasons).toContain("slides_changed_after_sign_off");
    expect((await checkRenderEligibility(signOff, candidate, { ...ctx, currentSnapshotHash: "new" })).reasons).toEqual(["source_changed_after_sign_off"]);
  });
});

describe("rendered output checks", () => {
  const evidence = async () => {
    const s = await signed();
    const h = await hashCandidate(s.candidate);
    const e: OutputEvidence = {
      signOffId: s.signOff.id, renderedScriptHash: h.script, renderedSlideSpecHash: h.slideSpec, collectedBy: "qa-worker", transcript: s.candidate.script, captions: s.candidate.script,
      playback: { httpStatus: 206, contentType: "video/mp4", durationSeconds: 30, expectedDurationSeconds: 30.5 }, audio: { hasTrack: true, longestSilenceSeconds: 1 },
      storage: { key: "candidates/new.mp4", expectedBytes: 9, storedBytes: 9, expectedSha256: "a", storedSha256: "a" },
    };
    return { ...s, e, rollback: { previousPublicUrl: "https://example.test/old.mp4", previousStorageKey: "live/old.mp4", previousSlideSpecHash: "h", firstPublication: false } };
  };

  it("hands good output to the existing human publish step", async () => {
    const x = await evidence();
    expect(await checkOutput(x.signOff, x.candidate, x.e, x.rollback)).toEqual({ allowed: true, reasons: [], next: "existing_human_publish_gate" });
  });

  it("holds output with a changed fact, reviewer-supplied evidence, bad storage or no rollback", async () => {
    const x = await evidence();
    const reasons = async (e: Partial<OutputEvidence>, r = x.rollback) => (await checkOutput(x.signOff, x.candidate, { ...x.e, ...e }, r)).reasons;
    expect(await reasons({ transcript: x.candidate.script.replace("ninety", "sixty") })).toContain("transcript_changes_a_figure_or_citation");
    expect(await reasons({ captions: x.candidate.script.replace("annually", "yearly") })).toEqual(["captions_differ_from_script"]);
    expect(await reasons({ collectedBy: "reviewer-1" })).toEqual(["evidence_must_be_independent_of_reviewer"]);
    expect(await reasons({ storage: { ...x.e.storage, storedSha256: "b" } })).toEqual(["stored_file_mismatch"]);
    expect(await reasons({ storage: { ...x.e.storage, key: "live/old.mp4" } })).toEqual(["would_overwrite_published_file"]);
    expect(await reasons({}, { ...x.rollback, previousPublicUrl: null as unknown as string, previousStorageKey: null as unknown as string })).toEqual(["no_rollback_link"]);
  });
});

describe("subtitle translation", () => {
  const source = [{ segmentId: "slide-1", text: "Under COMAR 14.17.15.05, complete Responsible Vendor Training within 90 days and annually." }];
  const es = "Según COMAR 14.17.15.05, complete la Capacitación de Vendedor Responsable dentro de 90 días y anualmente.";
  const check = (text: string) => evaluateSubtitles(source, [{ segmentId: "slide-1", text }], "es", fixtureBody().glossary).findings.map((f) => f.code);
  it("preserves citations, figures and glossary terms", () => {
    expect(check(es)).toEqual([]);
    expect(check(es.replace("14.17.15.05", "14.17.15.03"))).toEqual(["TRANSLATION_CITATION_CHANGED"]);
    expect(check(es.replace("90", "60"))).toEqual(["TRANSLATION_FIGURE_CHANGED"]);
    expect(check(es.replace("anualmente", "cada dos años"))).toEqual(["GLOSSARY_TERM_MISSING"]);
  });
});

describe("learning from accepted edits", () => {
  const input = (extra: Partial<LearningInput> = {}): LearningInput => ({
    reasonCode: "CADENCE_CONTRADICTION", before: "every two years after that", after: "and annually thereafter", rationale: "Matches the current rule.", lanes: ["core"], claimId: "rvt-deadline",
    evidence: { runId: "r", candidateHash: "c", acceptedBy: "reviewer-1", acceptedAt: "t" }, ...extra,
  });

  it("feeds a relevant lesson into the next repair, and drops it when the source changes", async () => {
    const s = await fixtureSnapshot();
    const lessons = await addLearning([], input(), s);
    const run = await runLoop(s, deps([biennialProposal(), goodProposal()], { lessons }));
    expect(run.iterations[1].lessonIds).toEqual([lessons[0].id]);
    const body = fixtureBody();
    body.sources[0].versionHash = "newer";
    body.claims.slice(0, 2).forEach((c) => { c.sourceVersionHash = "newer"; });
    expect(retrieveLearning(lessons, await createSnapshot(body), ["CADENCE_CONTRADICTION"])).toEqual([]);
  });

  it("refuses new legal facts, personal data and unsigned lessons", async () => {
    const s = await fixtureSnapshot();
    await expect(addLearning([], input({ after: "training every 2 years" }), s)).rejects.toThrow("legal_facts");
    await expect(addLearning([], input({ after: "within 45 days" }), s)).rejects.toThrow("legal_facts");
    await expect(addLearning([], input({ rationale: "Asked by jo@example.com" }), s)).rejects.toThrow("personal_data");
    await expect(addLearning([], input({ evidence: { runId: "r", candidateHash: "c", acceptedBy: "", acceptedAt: "t" } }), s)).rejects.toThrow("evidence");
  });

  it("versions repeated lessons and counts recurring errors across runs", async () => {
    const s = await fixtureSnapshot();
    const store = await addLearning(await addLearning([], input(), s), input({ after: "annually" }), s);
    expect(retrieveLearning(store, s, ["CADENCE_CONTRADICTION"]).map((e) => e.version)).toEqual([2]);
    expect(recurringErrors([{ runId: "a", codes: ["TERMINOLOGY", "TERMINOLOGY"] }, { runId: "b", codes: ["CLAIM_OMITTED"] }, { runId: "c", codes: ["CLAIM_OMITTED"] }])).toEqual([{ code: "CLAIM_OMITTED", runs: 2 }]);
  });
});

describe("isolation", () => {
  it("makes no network call and contains no database, render or publish access", async () => {
    await runLoop(await fixtureSnapshot(), deps([biennialProposal(), goodProposal()]));
    expect(network).not.toHaveBeenCalled();
    const dir = "supabase/functions/_shared/video-learning-loop";
    const source = readdirSync(dir).map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("\n");
    expect(source).not.toMatch(/\bfetch\(|createClient|supabase-js|Deno\.|functions\.invoke|r2Put|https?:\/\//);
  });
});
