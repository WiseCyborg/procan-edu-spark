# Project rules

- Keep the staged video learning loop as pure code in `supabase/functions/_shared/video-learning-loop` (no network, database, render or publish calls), so tests, the admin preview and a future worker share one evaluator. See `docs/VIDEO_LEARNING_LOOP.md`.
- Derive a video script from `slide_spec.narration`; never author them separately, because separate copies have drifted.
