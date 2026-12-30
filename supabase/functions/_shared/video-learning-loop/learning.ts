import { immutable, sha256 } from "./hash.ts";
import { citations, figures, trainingCadences } from "./text.ts";
import type { ReasonCode, Snapshot } from "./types.ts";

/**
 * "Learning" is retrieval of reviewer-accepted edits, never fine-tuning. An
 * entry is guidance on wording; it cannot introduce a figure, citation or
 * cadence that the current source snapshot does not already contain.
 */
export interface LearningInput {
  reasonCode: ReasonCode;
  before: string;
  after: string;
  rationale: string;
  lanes: string[];
  claimId?: string;
  evidence: { runId: string; candidateHash: string; acceptedBy: string; acceptedAt: string };
}
export interface LearningEntry extends LearningInput {
  id: string;
  version: number;
  sourceSection: string | null;
  sourceVersionHash: string | null;
}

const PII = [
  /[\w.+-]+@[\w-]+\.[\w.]+/, /\b(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/, /\b\d{3}-\d{2}-\d{4}\b/,
  /\b(?:learner|student|employee|patient)(?:'s)? (?:name|email|phone|id|dob|score)\b/i,
];

export async function addLearning(store: readonly LearningEntry[], input: LearningInput, snapshot: Snapshot): Promise<readonly LearningEntry[]> {
  if (!input.evidence.runId || !input.evidence.candidateHash || !input.evidence.acceptedBy) throw new Error("learning_needs_reviewer_evidence");
  if (PII.some((re) => re.test([input.before, input.after, input.rationale].join("\n")))) throw new Error("learning_contains_personal_data");

  const { claims, canonicalContent } = snapshot.body;
  const claim = input.claimId ? claims.find((c) => c.id === input.claimId && c.status === "current") : undefined;
  if (input.claimId && !claim) throw new Error("learning_claim_not_current");
  const truth = [canonicalContent, ...claims.filter((c) => c.status === "current").map((c) => `${c.statement} ${c.section}`)].join("\n");
  const cadence = new Set(claims.filter((c) => c.status === "current").map((c) => c.cadenceMonths));
  const novel = [
    ...figures(input.after).filter((f) => !figures(truth).includes(f)),
    ...citations(input.after).filter((c) => !citations(truth).includes(c)),
    ...trainingCadences(input.after).filter((h) => !cadence.has(h.months)).map((h) => `${h.months}-month cadence`),
  ];
  if (novel.length) throw new Error(`learning_changes_legal_facts: ${novel.join(", ")}`);

  const prior = store.filter((e) => e.reasonCode === input.reasonCode && e.before === input.before);
  const body = { ...input, version: prior.length + 1, sourceSection: claim?.section ?? null, sourceVersionHash: claim?.sourceVersionHash ?? null };
  return immutable([...store, { ...body, id: await sha256(body) }]);
}

/** Latest version of each lesson, same lane, and only while its cited source version is still current. */
export function retrieveLearning(store: readonly LearningEntry[], snapshot: Snapshot, codes: ReasonCode[], limit = 5): LearningEntry[] {
  const live = new Set(snapshot.body.sources.filter((s) => s.status === "current").map((s) => `${s.section}@${s.versionHash}`));
  const latest = new Map<string, LearningEntry>();
  for (const e of store) latest.set(`${e.reasonCode}|${e.before}`, e);
  return [...latest.values()]
    .filter((e) => codes.includes(e.reasonCode))
    .filter((e) => e.lanes.some((l) => snapshot.body.lanes.includes(l)))
    .filter((e) => !e.sourceSection || live.has(`${e.sourceSection}@${e.sourceVersionHash}`))
    .sort((a, b) => b.version - a.version || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** Error codes seen in at least two separate runs. */
export function recurringErrors(runs: { runId: string; codes: ReasonCode[] }[]): { code: ReasonCode; runs: number }[] {
  const seen = new Map<ReasonCode, Set<string>>();
  for (const r of runs) for (const c of r.codes) seen.set(c, (seen.get(c) ?? new Set()).add(r.runId));
  return [...seen].map(([code, ids]) => ({ code, runs: ids.size })).filter((x) => x.runs >= 2).sort((a, b) => b.runs - a.runs || a.code.localeCompare(b.code));
}
