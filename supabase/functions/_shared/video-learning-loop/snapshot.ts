import { immutable, sha256 } from "./hash.ts";
import { citations, figures, sentences, trainingCadences } from "./text.ts";
import type { AuthorityKind, AuthoritySource, AuthorityStatus, CanonicalClaim, GlossaryEntry, SlideSpec, Snapshot, SnapshotBody } from "./types.ts";

export async function createSnapshot(body: SnapshotBody): Promise<Snapshot> {
  const frozen = immutable(body);
  for (const claim of frozen.claims) {
    const source = frozen.sources.find((s) => s.section === claim.section && s.versionHash === claim.sourceVersionHash);
    if (!source) throw new Error(`claim ${claim.id}: no source with that exact section and version`);
    if (source.status !== claim.status || source.kind !== claim.kind) {
      throw new Error(`claim ${claim.id}: authority status or kind differs from its source`);
    }
  }
  const { script, slideSpec } = frozen.previous;
  const [snapshot, content, sources, template, previousScript, previousSlideSpec] = await Promise.all([
    sha256(frozen), sha256(frozen.canonicalContent), sha256(frozen.sources), sha256(frozen.template),
    script === null ? null : sha256(script), slideSpec === null ? null : sha256(slideSpec),
  ]);
  return immutable({ body: frozen, hashes: { snapshot, content, sources, template, previousScript, previousSlideSpec } });
}

/** Fails when the snapshot was altered after creation. */
export async function verifySnapshot(s: Snapshot): Promise<boolean> {
  return (await sha256(s.body)) === s.hashes.snapshot;
}

/** Rows as they exist today in course_modules, regulatory_content and video_assets. */
export interface PipelineRows {
  module: {
    id: string; module_number: number; version: number | null; title: string; content: string;
    comar_section_ref: string | null; learning_objectives: unknown; license_lanes: string[] | null; is_manager_only: boolean | null;
  };
  regulatory: { section_number: string; section_title: string | null; content_text: string; version_hash: string | null; authority_status: string | null; authority_label: string | null }[];
  asset: { draft_script: string | null; slide_spec: SlideSpec | null };
}

const toStatus = (raw: string | null): AuthorityStatus =>
  raw === "current" || raw === "proposed" || raw === "superseded" ? raw : "unverified";
const toKind = (section: string): AuthorityKind =>
  /^36[-–]/.test(section) ? "statute" : /^\d{2}\./.test(section) ? "regulation" : "guidance";

/**
 * Read-only adapter. Claims are machine-derived from figures in the module text,
 * so the claim map is always "needs_confirmation" until a person confirms it.
 */
export async function snapshotFromRows(
  rows: PipelineRows,
  opts: { template: SnapshotBody["template"]; glossary?: GlossaryEntry[] },
): Promise<Snapshot> {
  const { module: m, asset } = rows;
  const wanted = new Set([...citations(m.content), ...(m.comar_section_ref ? citations(m.comar_section_ref) : [])]);
  const sources: AuthoritySource[] = await Promise.all(rows.regulatory
    .filter((r) => [...wanted].some((w) => r.section_number === w || r.section_number.startsWith(`${w}.`)))
    .map(async (r) => ({
      section: r.section_number, title: r.section_title ?? "", kind: toKind(r.section_number), status: toStatus(r.authority_status),
      ...(r.authority_label ? { statusLabel: r.authority_label } : {}),
      versionHash: r.version_hash ?? await sha256(r.content_text), text: r.content_text,
    })));
  const lanes = m.license_lanes ?? [];
  const objectives = (Array.isArray(m.learning_objectives) ? m.learning_objectives : []).map((text, i) => ({ id: `obj-${i + 1}`, text: String(text) }));

  const claims: CanonicalClaim[] = [];
  const units = m.content.split(/\n+/).flatMap(sentences);
  let section: string | null = m.comar_section_ref;
  for (const statement of units) {
    section = citations(statement).find((c) => sources.some((s) => s.section === c)) ?? section;
    const figs = figures(statement);
    const source = sources.find((s) => s.section === section && s.status === "current");
    if (!figs.length || !source) continue;
    const cadence = trainingCadences(statement)[0]?.months;
    claims.push({
      id: `derived-${claims.length + 1}`, statement, section: source.section, sourceVersionHash: source.versionHash,
      kind: source.kind, status: source.status, topic: cadence ? "training_cadence" : "figure", figures: figs,
      ...(cadence ? { cadenceMonths: cadence } : {}), objectiveIds: [], lanes, critical: false,
    });
  }
  return createSnapshot({
    schemaVersion: 1, moduleId: m.id, moduleNumber: m.module_number, moduleVersion: m.version ?? 0, moduleTitle: m.title,
    canonicalContent: m.content, objectives, lanes, audience: m.is_manager_only ? "manager" : "agent", language: "en",
    sources, claims, claimMapStatus: "needs_confirmation", template: opts.template,
    previous: { script: asset.draft_script, slideSpec: asset.slide_spec }, glossary: opts.glossary ?? [],
  });
}
