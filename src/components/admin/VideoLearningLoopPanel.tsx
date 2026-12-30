import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  biennialProposal,
  fixtureSnapshot,
  goodProposal,
  MockProposer,
} from '../../../supabase/functions/_shared/video-learning-loop/fixtures.ts';
import { DryRunStore, runLoop, type RunRecord } from '../../../supabase/functions/_shared/video-learning-loop/loop.ts';
import { DependencyBreaker } from '../../../supabase/functions/_shared/video-learning-loop/reliability.ts';

const DIMENSION_LABEL: Record<string, string> = {
  source_alignment: 'Matches the source',
  claims_and_citations: 'Claims and citations',
  objectives: 'Learning objectives',
  contradictions: 'Contradictions',
  authority_status: 'Current law vs. proposed',
  audience_and_terms: 'Audience and wording',
  accessibility: 'Accessibility',
  multilingual: 'Translation (checked separately)',
};

const runFixture = async (): Promise<RunRecord> =>
  runLoop(await fixtureSnapshot(), {
    enabled: true,
    proposer: new MockProposer([biennialProposal(), goodProposal()]),
    store: new DryRunStore(),
    breaker: new DependencyBreaker(),
  });

/** Runs entirely in the browser on fixture text. Reads and writes no data. */
export default function VideoLearningLoopPanel() {
  const [note, setNote] = useState('');
  const { data: run, error } = useQuery({
    queryKey: ['admin', 'video-studio', 'learning-loop-dry-run'],
    queryFn: runFixture,
    staleTime: Infinity,
    retry: false,
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Draft quality check</CardTitle>
          <Badge variant="outline">Dry run · sample text only</Badge>
        </div>
        <CardDescription>
          Shows how a draft would be checked and repaired before Louis reviews it. Nothing here is saved, approved,
          rendered or published.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && <p role="alert" className="text-sm text-destructive">The dry run failed: {(error as Error).message}</p>}
        {run && (
          <>
            <p className="font-medium">
              {run.status === 'candidate_ready_for_human_review' ? 'Ready for human review. Not approved.' : `Stopped: ${run.reason}`}
            </p>
            {run.iterations.map((it) => (
              <section key={it.number} aria-label={`Draft ${it.number}`} className="space-y-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">Draft {it.number}</h3>
                  <Badge variant={it.scorecard.passed ? 'secondary' : 'destructive'}>
                    {it.scorecard.passed ? 'All checks passed' : 'Needs repair'}
                  </Badge>
                  <span className="text-sm text-muted-foreground">
                    Score {it.scorecard.score}/100 · {it.modelId} · template {it.templateVersion} · est. ${it.estimatedCostUsd.toFixed(2)}
                  </span>
                </div>
                <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  {Object.entries(it.scorecard.dimensions).map(([key, d]) => (
                    <div key={key} className="flex justify-between gap-4 border-b py-1">
                      <dt>{DIMENSION_LABEL[key]}</dt>
                      <dd className={d.errors ? 'font-medium text-destructive' : 'text-muted-foreground'}>
                        {key === 'multilingual' ? 'Not run' : d.errors ? `${d.errors} to fix` : 'OK'}
                      </dd>
                    </div>
                  ))}
                </dl>
                {it.scorecard.findings.length > 0 && (
                  <ul className="list-disc space-y-1 ps-5 text-sm">
                    {it.scorecard.findings.map((f, i) => (
                      <li key={i}>
                        <span className="font-mono text-xs">{f.segmentId ?? 'source'} · {f.code}</span>: {f.message}
                      </li>
                    ))}
                  </ul>
                )}
                {it.number > 1 && (
                  <p className="text-sm text-muted-foreground">
                    Changed {it.changes.map((c) => c.segmentId).join(', ') || 'nothing'}. {it.rationale}
                  </p>
                )}
              </section>
            ))}
            {run.hashes && (
              <p className="break-all font-mono text-xs text-muted-foreground">
                script {run.hashes.script}
                <br />
                slides {run.hashes.slideSpec}
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="loop-feedback">Reviewer feedback (try-out only, not saved)</Label>
              <Textarea id="loop-feedback" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!note.trim()}
                onClick={() => navigator.clipboard.writeText(JSON.stringify({ runId: run.runId, candidateHash: run.hashes?.candidate, note }, null, 2))}
              >
                Copy feedback
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
