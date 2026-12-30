import { citations, figures, isFramedAsProposed, normalizeNumbers, normalizeText, scriptFromSpec, sentences, toSegments, trainingCadences } from "./text.ts";
import type { Candidate, Dimension, Finding, GlossaryEntry, ReasonCode, Scorecard, Snapshot } from "./types.ts";

export const EVALUATOR_VERSION = "deterministic-rules/1.0.0";
const MAX_WORDS = 850; // same ceiling as generate-video-script
const MAX_BULLETS = 5;
const MAX_BULLET_WORDS = 18;

const DIMENSIONS: Dimension[] = ["source_alignment", "claims_and_citations", "objectives", "contradictions", "authority_status", "audience_and_terms", "accessibility", "multilingual"];

/** Term -> preferred wording. */
const BANNED_TERMS: [RegExp, string][] = [
  [/\bmarijuana\b/i, "cannabis"],
  [/\bbudtender licen[cs]e\b/i, "agent registration"],
  [/\bMMCC\b/, "Maryland Cannabis Administration (MCA)"],
];
const PROVIDER_CLAIM = /\b(?:this (?:course|program|rvt|training|module)|procann(?:\s?edu)?)\b[^.!?]{0,80}\b(?:mca[- ]approved|approved by the (?:mca|administration)|satisf(?:y|ies)|fulfil(?:l|ls)|meets? the)\b|(?:responsible vendor training(?: program)?|\brvt\b)[,\s]+this (?:course|program)\b|\bcomplete this (?:rvt|responsible vendor)/i;
/** Pipeline notes and source labels that must never be read to a learner. */
const INTERNAL_NOTE = /informal web draft|\bLMS, verified against\b|scripts? derived from|\bdraft script\b|slide_spec|\bTODO\b/i;
/** Wording that cannot end a slide line, or a second sentence that was started and not finished. */
const CUT_OFF = /,$|\b(?:a|an|the|this|that|these|those|and|or|but|so|if|when|what|why|of|in|on|at|to|for|with|by|is|are|was|does|not|your|his|her|their|its|you|shall|must|used)$|[.!?] [A-Z][^.!?]*$/;
const NEGATION = /\b(?:optional|not required|need not|do(?:es)? not (?:need|have) to|don't (?:need|have) to|no longer (?:required|need))\b/i;

function card(findings: Finding[], ids: string[]): Scorecard {
  const errors = findings.filter((f) => f.severity === "error");
  const dimensions = Object.fromEntries(DIMENSIONS.map((d) => [d, {
    errors: errors.filter((f) => f.dimension === d).length,
    warnings: findings.filter((f) => f.dimension === d && f.severity === "warning").length,
  }])) as Scorecard["dimensions"];
  const clean = DIMENSIONS.filter((d) => dimensions[d].errors === 0).length;
  return {
    passed: errors.length === 0,
    score: Math.round((clean / DIMENSIONS.length) * 100),
    dimensions,
    segments: Object.fromEntries(ids.map((id) => [id, errors.some((f) => f.segmentId === id) ? "fail" : "pass"])),
    findings,
    evaluator: EVALUATOR_VERSION,
  };
}

/** Problems in the source itself. No draft edit can fix these, so the loop escalates. */
export function evaluateSnapshot(s: Snapshot): Finding[] {
  const out: Finding[] = [];
  const add = (code: ReasonCode, message: string, claimId?: string) =>
    out.push({ code, dimension: "authority_status", severity: "error", segmentId: null, message, ...(claimId ? { claimId } : {}) });
  const { claims, canonicalContent, claimMapStatus } = s.body;
  if (claimMapStatus !== "confirmed") add("CLAIM_MAP_UNCONFIRMED", "The claim map was machine-derived. A person must confirm it first.");
  for (const c of claims) {
    if (c.critical && c.status !== "current") add("NON_CURRENT_AUTHORITY", `Required claim ${c.id} rests on ${c.status} authority.`, c.id);
  }
  const current = claims.filter((c) => c.status === "current" && c.cadenceMonths !== undefined);
  for (const topic of new Set(current.map((c) => c.topic))) {
    const group = current.filter((c) => c.topic === topic);
    if (new Set(group.map((c) => c.cadenceMonths)).size > 1) {
      add("AUTHORITY_CONFLICT", `Current authorities disagree on ${topic}: ${group.map((c) => `${c.kind} ${c.section} = ${c.cadenceMonths} months`).join("; ")}. Reviewer decision needed.`);
    }
  }
  const allowed = new Set(current.filter((c) => c.topic === "training_cadence").map((c) => c.cadenceMonths));
  if (allowed.size) {
    for (const hit of trainingCadences(canonicalContent)) {
      if (!allowed.has(hit.months) && !isFramedAsProposed(hit.sentence)) add("SOURCE_CONFLICT", `Module text conflicts with current authority: "${hit.sentence}"`);
    }
  }
  return out;
}

export interface EvaluateOptions {
  /** "audit" scores stored drafts that have no claim map yet; it can never yield a ready candidate. */
  mode?: "candidate" | "audit";
}

export function evaluateCandidate(s: Snapshot, c: Candidate, { mode = "candidate" }: EvaluateOptions = {}): Scorecard {
  const findings: Finding[] = [];
  const add = (code: ReasonCode, dimension: Dimension, segmentId: string | null, message: string, claimId?: string, severity: Finding["severity"] = "error") =>
    findings.push({ code, dimension, severity, segmentId, message, ...(claimId ? { claimId } : {}) });

  const { body } = s;
  const segments = toSegments(c.slideSpec);
  const ids = segments.map((x) => x.id);
  const claims = new Map(body.claims.map((x) => [x.id, x]));
  const current = body.claims.filter((x) => x.status === "current");
  const proposed = body.claims.filter((x) => x.status !== "current");

  // --- Same version, same script -------------------------------------------
  if (c.snapshotHash !== s.hashes.snapshot || c.templateVersion !== body.template.version) {
    add("SOURCE_VERSION_MISMATCH", "source_alignment", null, "Draft was built from a different source or template version.");
  }
  if (c.slideSpec.narration.length !== ids.length) {
    ids.forEach((id) => add("NARRATION_COUNT_MISMATCH", "source_alignment", id, `Expected ${ids.length} narration entries, found ${c.slideSpec.narration.length}.`));
  }
  if (normalizeText(c.script) !== normalizeText(scriptFromSpec(c.slideSpec))) {
    const script = normalizeText(c.script);
    const drifted = segments.filter((x) => !script.includes(normalizeText(x.narration)));
    (drifted.length ? drifted.map((x) => x.id) : [ids[0]]).forEach((id) =>
      add("SCRIPT_SLIDE_DRIFT", "source_alignment", id, "Reviewed script and slide narration are not the same text."));
  }

  // --- Audience and lane ---------------------------------------------------
  if (c.audience !== body.audience) add("AUDIENCE_MISMATCH", "audience_and_terms", null, `Draft targets ${c.audience}; module is for ${body.audience}.`);
  if (c.lanes.some((l) => !body.lanes.includes(l)) || c.lanes.length !== body.lanes.length) {
    add("LANE_MISMATCH", "audience_and_terms", null, "Draft lanes differ from the module's lanes.");
  }

  const supportedFigures = new Set([body.canonicalContent, ...current.map((x) => x.statement)].flatMap(figures));
  const supportedCites = new Set([...citations(body.canonicalContent), ...body.sources.filter((x) => x.status === "current").map((x) => x.section)]);
  const citeOk = (cite: string) => supportedCites.has(cite) || [...supportedCites].some((x) => x.startsWith(`${cite}.`));
  const allowedCadence = new Set(current.filter((x) => x.topic === "training_cadence" && x.cadenceMonths).map((x) => x.cadenceMonths));
  const proposedCadence = new Set(proposed.map((x) => x.cadenceMonths).filter(Boolean));
  const satisfied = new Set<string>();
  const mapped = new Set<string>();

  for (const seg of segments) {
    const screen = seg.onScreen.join(". ");
    const all = `${seg.narration}\n${screen}`;
    if (!seg.narration.trim()) add("EMPTY_SEGMENT", "source_alignment", seg.id, "No narration.");

    // Claims assigned to this segment
    for (const claimId of c.claimMap[seg.id] ?? []) {
      const claim = claims.get(claimId);
      if (!claim) { add("UNKNOWN_CLAIM", "claims_and_citations", seg.id, `Claim ${claimId} is not in the source.`); continue; }
      mapped.add(claimId);
      const before = findings.length;
      if (claim.status !== "current") add("NON_CURRENT_AUTHORITY", "authority_status", seg.id, `Claim ${claimId} is ${claim.status}, not current law.`, claimId);
      if (claim.lanes.length && !claim.lanes.some((l) => body.lanes.includes(l))) add("LANE_MISMATCH", "audience_and_terms", seg.id, `Claim ${claimId} belongs to another lane.`, claimId);
      const spoken = figures(seg.narration);
      const missing = claim.figures.filter((f) => !spoken.includes(f));
      if (claim.cadenceMonths && !trainingCadences(seg.narration).some((h) => h.months === claim.cadenceMonths)) missing.push(`every ${claim.cadenceMonths} months`);
      if (missing.length) add("CLAIM_FACT_MISSING", "claims_and_citations", seg.id, `Narration omits ${missing.join(", ")}.`, claimId);
      if (!citations(all).includes(claim.section)) add("CITATION_MISSING", "claims_and_citations", seg.id, `Cite ${claim.section}.`, claimId);
      if (claim.critical && sentences(all).some((x) => NEGATION.test(x))) add("OBLIGATION_NEGATED", "contradictions", seg.id, "Wording makes a required duty sound optional.", claimId);
      if (findings.length === before) satisfied.add(claimId);
    }

    for (const cite of citations(all)) if (!citeOk(cite)) add("UNSUPPORTED_CITATION", "claims_and_citations", seg.id, `${cite} is not in the module text or its current sources.`);

    // Authority status, sentence by sentence
    const proposedFigures = new Set<string>();
    for (const sentence of [...sentences(seg.narration), ...seg.onScreen]) {
      const figs = figures(sentence);
      const text = normalizeText(sentence);
      const hits = proposed.filter((p) => p.figures.length > 0 && p.figures.every((f) => figs.includes(f)) &&
        (p.matchTerms ?? []).some((t) => text.includes(t.toLowerCase())));
      const cadence = trainingCadences(sentence).map((h) => h.months);
      const cadenceHit = cadence.some((m) => !allowedCadence.has(m) && proposedCadence.has(m));
      hits.flatMap((h) => h.figures).forEach((f) => proposedFigures.add(f));
      if (INTERNAL_NOTE.test(sentence)) add("INTERNAL_NOTE", "authority_status", seg.id, `Internal note or source label in learner text: "${sentence}"`);
      if (!hits.length && !cadenceHit) {
        if (/\bproposed\b/i.test(sentence) && isFramedAsProposed(sentence)) add("PROPOSED_MENTION", "authority_status", seg.id, `Mentions a proposed rule. Reviewer must confirm it belongs here: "${sentence}"`, undefined, "warning");
        continue;
      }
      const ref = hits[0]?.id ?? proposed.find((p) => cadence.includes(p.cadenceMonths ?? -1))?.id;
      if (isFramedAsProposed(sentence)) add("PROPOSED_MENTION", "authority_status", seg.id, `Mentions a non-current rule. Reviewer must confirm it belongs here: "${sentence}"`, ref, "warning");
      else add("PROPOSED_AS_CURRENT", "authority_status", seg.id, `Teaches a non-current rule as if it applied: "${sentence}"`, ref);
    }
    if (allowedCadence.size) {
      for (const hit of [...trainingCadences(seg.narration), ...seg.onScreen.flatMap(trainingCadences)]) {
        if (!allowedCadence.has(hit.months) && !isFramedAsProposed(hit.sentence)) {
          add("CADENCE_CONTRADICTION", "contradictions", seg.id, `Says every ${hit.months} months; current authority says every ${[...allowedCadence].join("/")} months.`);
        }
      }
    }
    for (const f of figures(all)) if (!supportedFigures.has(f) && !proposedFigures.has(f)) add("UNSUPPORTED_FIGURE", "source_alignment", seg.id, `"${f}" is not in the module text or a current claim.`);

    // On-screen text against what is spoken
    const spokenFigures = figures(seg.narration);
    const unspoken = figures(screen).filter((f) => !spokenFigures.includes(f));
    if (unspoken.length) add("ONSCREEN_NARRATION_DRIFT", "source_alignment", seg.id, `On screen but not spoken: ${unspoken.join(", ")}.`);
    const spokenText = normalizeText(seg.narration);
    for (const line of seg.onScreen) {
      const t = normalizeText(line);
      const at = t.split(" ").length >= 5 ? spokenText.indexOf(t) : -1;
      if (at >= 0 && !/[.!?]"?$/.test(t) && /^\s+[a-z0-9]|^,|^[a-z]/.test(spokenText.slice(at + t.length))) {
        const certain = CUT_OFF.test(line.trim());
        add("SLIDE_TEXT_TRUNCATED", "source_alignment", seg.id, `Slide text ${certain ? "is cut off" : "may be cut off"} mid-sentence: "${line}"`, undefined, certain ? "error" : "warning");
      }
    }

    for (const [re, preferred] of BANNED_TERMS) if (re.test(all)) add("TERMINOLOGY", "audience_and_terms", seg.id, `Use "${preferred}".`);
    if ([...sentences(seg.narration), ...seg.onScreen].some((x) => PROVIDER_CLAIM.test(x))) {
      add("PROVIDER_STATUS_CLAIM", "audience_and_terms", seg.id, "Implies this course is MCA-approved or satisfies the annual duty.");
    }
  }

  c.slideSpec.slides.forEach((slide, i) => {
    if (slide.bullets.length > MAX_BULLETS || slide.bullets.some((b) => b.split(/\s+/).length > MAX_BULLET_WORDS)) {
      add("ACCESSIBILITY_DENSITY", "accessibility", `slide-${i + 1}`, `Keep to ${MAX_BULLETS} bullets of ${MAX_BULLET_WORDS} words.`);
    }
  });
  const words = normalizeNumbers(c.script).split(/\s+/).filter(Boolean).length;
  if (words > MAX_WORDS) {
    const longest = [...segments].sort((a, b) => b.narration.length - a.narration.length)[0];
    add("ACCESSIBILITY_LENGTH", "accessibility", longest.id, `${words} words; the limit is ${MAX_WORDS}.`);
  }

  if (mode === "candidate") {
    const spare = segments.find((x) => x.id.startsWith("slide-") && !(c.claimMap[x.id]?.length))?.id ?? ids[ids.length - 2];
    for (const claim of current) if (claim.critical && !mapped.has(claim.id)) add("CLAIM_OMITTED", "claims_and_citations", spare, `Required claim left out: ${claim.statement}`, claim.id);
    for (const o of body.objectives) {
      const related = current.filter((x) => x.objectiveIds.includes(o.id));
      if (!related.length) add("OBJECTIVE_MISSING", "objectives", null, `No source claim supports objective: ${o.text}`);
      else if (!related.some((x) => satisfied.has(x.id))) {
        const at = ids.find((id) => c.claimMap[id]?.some((x) => related.some((r) => r.id === x))) ?? spare;
        add("OBJECTIVE_MISSING", "objectives", at, `Not taught: ${o.text}`);
      }
    }
  }
  return card(findings, ids);
}

export interface SubtitleCue { segmentId: string; text: string }

const numerals = (t: string) => [...new Set(normalizeNumbers(t).match(/\d[\d,.]*\d|\d/g) ?? [])].map((n) => n.replace(/[.,]$/, "")).sort();

/** Numbers in translations must stay as digits, so a changed figure is always visible. */
export function evaluateSubtitles(source: SubtitleCue[], target: SubtitleCue[], language: string, glossary: GlossaryEntry[]): Scorecard {
  const findings: Finding[] = [];
  const add = (code: ReasonCode, segmentId: string | null, message: string) => findings.push({ code, dimension: "multilingual", severity: "error", segmentId, message });
  if (source.length !== target.length || source.some((c, i) => c.segmentId !== target[i]?.segmentId)) {
    add("TRANSLATION_CUE_MISMATCH", null, "Translated cues do not line up with the approved cues.");
  } else {
    source.forEach((cue, i) => {
      const translated = target[i].text;
      if (citations(cue.text).join() !== citations(translated).join()) add("TRANSLATION_CITATION_CHANGED", cue.segmentId, "A citation was dropped, added or altered.");
      else if (numerals(cue.text).join() !== numerals(translated).join()) add("TRANSLATION_FIGURE_CHANGED", cue.segmentId, "A number was dropped, added or altered.");
      for (const g of glossary) {
        const accepted = g.renderings[language];
        if (!normalizeText(cue.text).includes(normalizeText(g.term))) continue;
        if (!accepted?.some((r) => normalizeText(translated).includes(normalizeText(r)))) {
          add("GLOSSARY_TERM_MISSING", cue.segmentId, accepted ? `"${g.term}" must be rendered as ${accepted.join(" or ")}.` : `No approved ${language} rendering for "${g.term}".`);
        }
      }
    });
  }
  return card(findings, [...new Set(source.map((c) => c.segmentId))]);
}
