import type { ArtifactHashes, Candidate } from "./types.ts";

/** Key order never changes a hash; array order and every character do. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export async function sha256(value: unknown): Promise<string> {
  const text = typeof value === "string" ? value : canonicalJson(value);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as object).forEach(deepFreeze);
  }
  return value;
}

/** Detached and frozen, so later edits to the input cannot alter the record. */
export const immutable = <T>(value: T): T => deepFreeze(structuredClone(value));

export async function hashCandidate(c: Candidate): Promise<ArtifactHashes> {
  const [candidate, script, slideSpec] = await Promise.all([sha256(c), sha256(c.script), sha256(c.slideSpec)]);
  return { candidate, script, slideSpec, snapshot: c.snapshotHash };
}
