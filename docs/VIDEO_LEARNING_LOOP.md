# Video learning loop (PCE-4, related PCE-498)

**Status: staged. Nothing in production calls it.** No migration, database write, cron job, provider call, render, deploy or publish was made. The current Video Studio, queue, `generate-video-*`, `render-video`, Railway and R2 paths are unchanged.

## What it adds

```text
snapshot (hashed, authority-tagged)
  -> draft slide_spec + narration; script is derived from narration
  -> deterministic scorecard
  -> repair failing segments only (max 3 drafts; stops on no progress)
  -> "candidate_ready_for_human_review" or escalated / paused / dead_letter
  - - - - - - - - - existing human path - - - - - - - - -
  -> Louis signs script hash AND slide_spec hash
  -> existing approved-artifact render -> independent output checks
  -> existing human publish step
```

| File in `supabase/functions/_shared/video-learning-loop/` | Purpose |
|---|---|
| `types.ts`, `hash.ts`, `text.ts` | Existing `slide_spec` shape, SHA-256 of canonical JSON, number/citation/cadence parsing |
| `snapshot.ts` | Frozen source snapshot; read-only adapter for today's table rows |
| `evaluator.ts` | Scorecard and reason codes; source-conflict and subtitle checks |
| `learning.ts` | Reviewer-accepted edits, versioned and filtered by current source version |
| `reliability.ts`, `loop.ts` | Bounded retry, breaker, kill switch, idempotent runs, iteration history |
| `gates.ts` | Sign-off binding, render eligibility, output evidence, rollback check |
| `fixtures.ts` | Fixtures and scripted proposer. Not curriculum |

## Rules enforced

- A run cannot approve, render or publish. Those statuses and actions do not exist in it.
- `current`, `proposed`, `superseded` and unknown authority are distinct. Only `current` can support a required claim.
- Statute and regulation are separate authorities. If two current ones disagree on cadence, the run escalates and picks neither.
- A proposed rule stated as current is an error, even if the sentence only says "proposed". It must also say it is not law, and still raises a reviewer warning.
- Changing the script, slides or source invalidates sign-off.
- Lessons cannot add a figure, citation or cadence missing from current sources. Obvious personal data is rejected; this pattern check does not replace a privacy review.
- An exhausted or permanent dependency failure opens a breaker. Only an operator can close it.

## Limits

- The evaluator is rule-based. It cannot reliably catch a subtle legal error phrased without a known figure, citation, cadence or term. Louis's review remains the control.
- Module text has no confirmed claim map, so real modules always stop at `CLAIM_MAP_UNCONFIRMED`.
- The mock proposer replays fixed drafts. No AI model was tested. Cost is therefore $0 by construction; real estimates need a chosen model and price.
- Subtitle checks require digits for numbers and an approved glossary. No translation has been produced.
- `actor` in `gates.ts` is trusted input. Production must take it from a verified server session.
- Records are in memory only.

## Run it

```sh
bunx vitest run --maxWorkers=2
bun scripts/video-learning-loop-dry-run.ts
VERBOSE=1 bun scripts/video-learning-loop-dry-run.ts --audit assets.json regulatory.json
```

The sample scorecard appears in Video Studio only in a development build with `VITE_VIDEO_LEARNING_LOOP_PREVIEW=true`. It uses fixtures and saves nothing.

## Read-only audit, 2026-12-30

29 of 30 RVT videos (modules 1-29) are flagged. Modules 24-29 have no published video. Seven scripts await review: 1 and 24-29. 30 `video_generate_narration` jobs are failed/quarantined; do not release them as part of this work.

These are automated findings for review, not legal conclusions.

| Finding | Modules |
|---|---|
| Stored script differs from slide narration | 1, 6, 8, 17, 18, 19, 21 |
| Narration count is wrong (9 slides, 10 entries; needs 11) | 17 |
| Source label "PROPOSED informal web draft..." is inside learner narration | 24, 25, 26, 27, 28, 29 |
| Production note ("Scripts derived from the module content live in...") is inside narration | 29 |
| Slide text cut off mid-sentence | 24, 25, 29 |
| Wording implies this course is the required RVT | 1 |

**Module 1 matters most for sign-off:** the script shown as `draft_script` is not the narration in `slide_spec`. Approving one does not approve the other.

Existing gaps, deliberately not changed here:

- `approve_video_regeneration` and Video Studio approval do not record content hashes.
- Saving in Video Studio changes `slide_spec` but not `draft_script`.
- The in-repo narration function reads `draft_script`; PCE-4 says the Railway worker reads `slide_spec.narration`. The worker source is not in this repository, so its behavior was not verified.
- `render-video` stores candidates under a canonical R2 key. Check that key against the live key before any re-render, because it could overwrite the published file.

## Production prerequisites

1. Louis resolves the proposed-law passages in 24-29 and the two versions of module 1.
2. Louis confirms claim maps, objectives (some modules have none), glossary and slide template.
3. William names the designated reviewer account and a backup, if any.
4. Verify the statute text and its cadence as a separate source row. The current regulation row says annually; the proposed row says at least every 2 years.
5. Review the Railway worker source and make it verify the signed hashes before narration and render.
6. Choose a model, spending cap and evaluation set. Approve the spend.
7. Review and approve the migration below, then test it on a non-production database.
8. Canary one module. Confirm rollback before publishing.

## Migration plan (NOT APPLIED; needs William's approval)

Do not copy this into `supabase/migrations`. Turn it into a reviewed migration when approved.

**Step 1: additive, append-only tables**

| Table | Holds |
|---|---|
| `video_loop_snapshots` | snapshot JSON, hash, module id/version |
| `video_loop_runs` | unique idempotency key, status, reason, model, template, cost, duration |
| `video_loop_iterations` | scorecard, changes, rationale, retries, artifact hashes; unique `(run_id, number)` |
| `video_loop_signoffs` | asset, candidate/script/slide/snapshot hashes, reviewer, decision, time |
| `video_loop_lessons` | accepted edit, reason, evidence sign-off, source version |
| `video_loop_output_evidence` | transcript, caption, playback, audio and storage results; collector |
| `video_loop_publications` | new and previous URL/key/hash for rollback |
| `video_loop_control` | one row: `enabled=false`, `paused=true`, breaker reason, spend cap |

For every table, in one migration: create, grant, enable RLS, add policies. Admins and training coordinators may read. No browser role gets insert, update or delete. `service_role` gets select/insert only on history tables, and a trigger blocks update and delete.

**Step 2: server-side functions**

- `sign_video_candidate(run_id, script_hash, slide_spec_hash, decision)`: uses `auth.uid()`, checks the designated-reviewer list, recomputes hashes from stored canonical text and inserts a sign-off. Never accepts a reviewer id from the caller. Revoke execute from `anon` and `public`.
- `video_render_eligibility(asset_id)`: compares the latest sign-off with current script, slides and source.
- Store canonical text beside each hash. PostgreSQL `jsonb::text` is not the same serialization as `canonicalJson`, so do not mix them.

**Step 3: gate existing paths**

Add a trigger that clears approval when `draft_script` or `slide_spec` changes after sign-off. Then make narration, render and publish require `video_render_eligibility`. Existing approvals have no hashes; do not backfill them as valid sign-offs. Start in report-only mode and compare results before enforcing.

**Step 4: jobs**

Reuse `queue_job`, `system_jobs` and its dead-letter table with a new job type and an idempotency key equal to `run_id`. Check `video_loop_control` before every attempt. No cron job is needed.

**Rollback:** set `paused=true`, remove the new gate calls and trigger, and keep the history tables. Live video rows and files are not changed by steps 1-2.
