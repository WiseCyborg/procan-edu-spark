/**
 * Dry run for the staged video learning loop. Prints to stdout; no network, database, render or publish.
 *
 *   bun scripts/video-learning-loop-dry-run.ts
 *       fixtures: repair one bad draft, then stop at human review
 *   bun scripts/video-learning-loop-dry-run.ts --audit <assets.json> <regulatory.json>
 *       score stored drafts from a local read-only export:
 *       assets = [{ module: course_modules row, asset: video_assets row }], regulatory = regulatory_content rows
 */
import { readFileSync } from 'node:fs';
import { evaluateCandidate, evaluateSnapshot } from '../supabase/functions/_shared/video-learning-loop/evaluator.ts';
import { biennialProposal, fixtureSnapshot, goodProposal, MockProposer } from '../supabase/functions/_shared/video-learning-loop/fixtures.ts';
import { DryRunStore, runLoop } from '../supabase/functions/_shared/video-learning-loop/loop.ts';
import { DependencyBreaker } from '../supabase/functions/_shared/video-learning-loop/reliability.ts';
import { snapshotFromRows, type PipelineRows } from '../supabase/functions/_shared/video-learning-loop/snapshot.ts';

globalThis.fetch = (() => { throw new Error('network is disabled in the dry run'); }) as unknown as typeof fetch;

const [flag, assetsPath, regsPath] = process.argv.slice(2);
if (flag === '--audit') {
  if (!assetsPath || !regsPath) throw new Error('usage: --audit <assets.json> <regulatory.json>');
  const assets = JSON.parse(readFileSync(assetsPath, 'utf8')) as Omit<PipelineRows, 'regulatory'>[];
  const regulatory = JSON.parse(readFileSync(regsPath, 'utf8')) as PipelineRows['regulatory'];
  for (const row of assets) {
    const spec = row.asset.slide_spec;
    if (!spec) { console.log(`Module ${row.module.module_number}: no slide_spec`); continue; }
    const snapshot = await snapshotFromRows({ ...row, regulatory }, { template: { id: 'rvt-studio', version: 'as-stored', approvedSpec: spec } });
    const card = evaluateCandidate(snapshot, {
      snapshotHash: snapshot.hashes.snapshot, templateVersion: 'as-stored', language: 'en', lanes: [...snapshot.body.lanes],
      audience: snapshot.body.audience, slideSpec: spec, script: row.asset.draft_script ?? '', claimMap: {},
    }, { mode: 'audit' });
    const counts: Record<string, number> = {};
    for (const f of [...card.findings, ...evaluateSnapshot(snapshot)]) if (f.severity === 'error') counts[f.code] = (counts[f.code] ?? 0) + 1;
    console.log(`Module ${row.module.module_number}: ${JSON.stringify(counts)}`);
    if (process.env.VERBOSE) card.findings.forEach((f) => console.log(`   ${f.severity} ${f.segmentId} ${f.code}: ${f.message}`));
  }
} else {
  const run = await runLoop(await fixtureSnapshot(), {
    enabled: true, proposer: new MockProposer([biennialProposal(), goodProposal()]), store: new DryRunStore(), breaker: new DependencyBreaker(),
  });
  console.log(JSON.stringify(run, null, 2));
}
console.error('Dry run only: nothing was saved, rendered or published.');
