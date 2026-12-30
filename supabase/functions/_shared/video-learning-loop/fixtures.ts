/**
 * DRY-RUN FIXTURES. Not curriculum; never copy into course_modules or video_assets.
 * Authority text is condensed from the regulatory_content rows for 14.17.15.05
 * (one current, one marked "PROPOSED informal web draft 9/16/26, not final law").
 */
import type { Proposal, Proposer } from "./loop.ts";
import { createSnapshot } from "./snapshot.ts";
import type { SlideSpec, SnapshotBody } from "./types.ts";

const CURRENT_HASH = "8c1a66f729864b2bd3d7edc4aaa765994c69fd060f9103a93df3d2b193d9b265";
const PROPOSED_HASH = "fixture-proposed-2026-09-16";

export const fixtureSpec = (): SlideSpec => ({
  title: { module: "Fixture", lines: ["Agent training duties"], subtitle: "What current Maryland rules say", chip: "Dry run" },
  slides: [
    { heading: "Your training deadline", bullets: ["Within 90 days of your start date", "Then annually"], chip: "COMAR 14.17.15.05" },
    { heading: "Employer training", bullets: ["Standard operating procedures", "Diversion prevention and security"], chip: "COMAR 14.17.15.05" },
  ],
  narration: [
    "This fixture covers the training duties of a registered agent in Maryland.",
    "Under COMAR 14.17.15.05, complete a registered Responsible Vendor Training program within ninety days of your employment start date and annually thereafter.",
    "Under COMAR 14.17.15.05, your employer also trains you on standard operating procedures, diversion prevention, security, and safety.",
    "Ask your supervisor which registered program your workplace uses.",
  ],
  closing: { lines: ["Know your training dates"], sub: "Check with your supervisor", chip: "Dry run" },
});

export const fixtureClaims = { title: [], "slide-1": ["rvt-deadline"], "slide-2": ["employer-training"], closing: [] };

export const fixtureBody = (): SnapshotBody => ({
  schemaVersion: 1, moduleId: "fixture-module", moduleNumber: 0, moduleVersion: 1, moduleTitle: "Fixture: agent training duties",
  canonicalContent:
    "Within 90 days of employment start date and annually thereafter, a registered agent shall complete a responsible vendor training program (14.17.15.05). " +
    "The licensee also trains agents on standard operating procedures, diversion prevention, security, and safety (14.17.15.05). " +
    "Separately, the agent identification card is renewed every 2 years (14.17.15.03).",
  objectives: [
    { id: "o1", text: "State when Responsible Vendor Training is due." },
    { id: "o2", text: "Name the topics the employer must train." },
  ],
  lanes: ["core"], audience: "agent", language: "en",
  sources: [
    { section: "14.17.15.05", title: "Training", kind: "regulation", status: "current", versionHash: CURRENT_HASH, text: "Within 90 days of employment start date and annually thereafter, a registered agent … shall complete a responsible vendor training program." },
    { section: "14.17.15.05", title: "Training", kind: "regulation", status: "proposed", statusLabel: "PROPOSED informal web draft 9/16/26, not final law", versionHash: PROPOSED_HASH, text: "(2) At least once every 2 years. … (4) A provider … shall implement any MCA-requested … updates to all relevant training modules within 10 days of written notification." },
  ],
  claims: [
    { id: "rvt-deadline", statement: "Complete Responsible Vendor Training within 90 days of employment start and annually thereafter.", section: "14.17.15.05", sourceVersionHash: CURRENT_HASH, kind: "regulation", status: "current", topic: "training_cadence", figures: ["90 day"], cadenceMonths: 12, objectiveIds: ["o1"], lanes: ["core"], critical: true },
    { id: "employer-training", statement: "The licensee trains agents on SOPs, diversion prevention, security and safety.", section: "14.17.15.05", sourceVersionHash: CURRENT_HASH, kind: "regulation", status: "current", topic: "employer_training", figures: [], objectiveIds: ["o2"], lanes: ["core"], critical: true },
    { id: "proposed-biennial", statement: "PROPOSED: agent training at least once every 2 years.", section: "14.17.15.05", sourceVersionHash: PROPOSED_HASH, kind: "regulation", status: "proposed", topic: "training_cadence", figures: [], cadenceMonths: 24, objectiveIds: [], lanes: ["core"], critical: false },
    { id: "proposed-10-day", statement: "PROPOSED: training providers implement MCA-requested updates within 10 days.", section: "14.17.15.05", sourceVersionHash: PROPOSED_HASH, kind: "regulation", status: "proposed", topic: "provider_updates", figures: ["10 day"], matchTerms: ["update", "written notification", "training provider"], objectiveIds: [], lanes: ["core"], critical: false },
  ],
  claimMapStatus: "confirmed",
  template: { id: "rvt-standard", version: "fixture-1", approvedSpec: fixtureSpec() },
  previous: { script: null, slideSpec: null },
  glossary: [
    { term: "COMAR", renderings: { es: ["COMAR"] } },
    { term: "annually", renderings: { es: ["anualmente", "cada año"] } },
    { term: "Responsible Vendor Training", renderings: { es: ["Capacitación de Vendedor Responsable"] } },
  ],
});

export const fixtureSnapshot = () => createSnapshot(fixtureBody());

export const withSegment = (i: number, narration: string, bullets?: string[]): Proposal => {
  const slideSpec = fixtureSpec();
  slideSpec.narration[i] = narration;
  if (bullets) slideSpec.slides[i - 1].bullets = bullets;
  return { slideSpec, claimMap: structuredClone(fixtureClaims), rationale: "Fixture draft" };
};

export const goodProposal = (): Proposal => ({ slideSpec: fixtureSpec(), claimMap: structuredClone(fixtureClaims), rationale: "Restored the current 90-day and annual wording with its citation." });
export const biennialProposal = (): Proposal => withSegment(1,
  "Under COMAR 14.17.15.05, complete Responsible Vendor Training within ninety days of your start date and every two years after that.",
  ["Within 90 days of your start date", "Then training every 2 years"]);

/** Replays fixed drafts. Makes no calls and costs nothing. */
export class MockProposer implements Proposer {
  readonly modelId = "mock/scripted-1";
  readonly external = false;
  calls = 0;
  constructor(private steps: (Proposal | Error)[]) {}
  estimateCostUsd() { return 0; }
  async propose(): Promise<Proposal> {
    const step = this.steps[Math.min(this.calls++, this.steps.length - 1)];
    if (step instanceof Error) throw step;
    return structuredClone(step);
  }
}
