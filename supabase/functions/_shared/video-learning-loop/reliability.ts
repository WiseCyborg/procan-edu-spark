/** Bounded retries for anything the loop depends on. Waiting is injected so tests never sleep. */

export class DependencyError extends Error {
  constructor(message: string, readonly kind: "transient" | "permanent") { super(message); }
}

export interface RetryPolicy { maxAttempts: number; baseDelayMs: number; maxDelayMs: number }
export const DEFAULT_RETRY: RetryPolicy = { maxAttempts: 3, baseDelayMs: 2_000, maxDelayMs: 60_000 };
const HARD_MAX_ATTEMPTS = 5;

/** Once open it stays open until a person closes it, so new runs stop calling a broken dependency. */
export class DependencyBreaker {
  private reason: string | null = null;
  get openReason() { return this.reason; }
  open(reason: string) { this.reason ??= reason; }
  closeByOperator(operatorId: string) {
    if (!operatorId) throw new Error("operator_required");
    this.reason = null;
  }
}

export interface Attempt { attempt: number; error: string; delayMs: number }
export type CallResult<T> =
  | { ok: true; value: T; attempts: Attempt[] }
  | { ok: false; outcome: "paused" | "dead_letter"; reason: string; attempts: Attempt[] };

export async function callBounded<T>(
  fn: () => Promise<T>,
  deps: { breaker: DependencyBreaker; isPaused: () => boolean; wait: (ms: number) => Promise<void>; policy?: RetryPolicy },
): Promise<CallResult<T>> {
  const policy = deps.policy ?? DEFAULT_RETRY;
  const max = Math.max(1, Math.min(HARD_MAX_ATTEMPTS, Math.floor(policy.maxAttempts) || 1));
  const attempts: Attempt[] = [];
  for (let attempt = 1; attempt <= max; attempt++) {
    if (deps.isPaused()) return { ok: false, outcome: "paused", reason: "kill_switch", attempts };
    if (deps.breaker.openReason) return { ok: false, outcome: "paused", reason: `dependency_paused: ${deps.breaker.openReason}`, attempts };
    try {
      return { ok: true, value: await fn(), attempts };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      const permanent = !(e instanceof DependencyError) || e.kind === "permanent";
      const last = permanent || attempt === max;
      const delayMs = last ? 0 : Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (attempt - 1));
      attempts.push({ attempt, error, delayMs });
      if (last) {
        deps.breaker.open(error);
        return { ok: false, outcome: "dead_letter", reason: permanent ? `permanent: ${error}` : `retries_exhausted: ${error}`, attempts };
      }
      await deps.wait(delayMs);
    }
  }
  throw new Error("unreachable");
}
