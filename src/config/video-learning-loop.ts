/**
 * Staged video learning loop (PCE-4). Shows a fixture-only scorecard in Video
 * Studio. Needs a development build AND an explicit opt-in, so it cannot
 * appear on the published site.
 */
export const VIDEO_LEARNING_LOOP_PREVIEW: boolean =
  import.meta.env.DEV && import.meta.env.VITE_VIDEO_LEARNING_LOOP_PREVIEW === 'true';
