import type { SlideSpec } from "./types.ts";

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};
const WORD = `(?:${Object.keys(SMALL).sort((a, b) => b.length - a.length).join("|")}|hundred|thousand|million)`;
const NUMBER_RUN = new RegExp(`\\b${WORD}(?:[\\s-]+${WORD})*\\b`, "gi");

function wordsToNumber(run: string): string {
  let total = 0;
  let current = 0;
  for (const w of run.toLowerCase().split(/[\s-]+/)) {
    if (w === "hundred") current = (current || 1) * 100;
    else if (w === "thousand" || w === "million") {
      total += (current || 1) * (w === "thousand" ? 1000 : 1_000_000);
      current = 0;
    } else current += SMALL[w];
  }
  return String(total + current);
}

/** Spoken numbers and spoken COMAR citations become digits; spacing collapses. */
export function normalizeNumbers(text: string): string {
  const digits = text.replace(/[*_`]/g, "").replace(/\s+/g, " ").replace(NUMBER_RUN, wordsToNumber);
  return digits
    .replace(/\b(?:(?:1|a)[ -])?half (?:of )?(?:1|a) percent/gi, "0.5 percent")
    .replace(/\b\d{1,2}(?: point \d{1,2}){2,3}\b/gi, (m) => m.split(/ point /i).map((p) => p.padStart(2, "0")).join("."))
    .replace(/\b(\d+) point (\d+)\b/gi, "$1.$2")
    .replace(/\bpoint (\d+)(?= percent)/gi, "0.$1");
}

export const normalizeText = (text: string): string =>
  text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

const UNIT = "business days?|calendar days?|days?|hours?|minutes?|weeks?|months?|years?|percent|%|milligrams?|mg|grams?|g|ounces?|oz|feet|dollars?";
const UNIT_NAME: Record<string, string> = { "%": "percent", mg: "milligram", g: "gram", oz: "ounce", feet: "foot", dollar: "usd" };

/** Canonical figure tokens such as "90 day", "10000 usd", "0.5 milligram". */
export function figures(text: string): string[] {
  const t = normalizeNumbers(text).toLowerCase();
  const out = new Set<string>();
  for (const m of t.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)/g)) out.add(`${Number(m[1].replace(/,/g, ""))} usd`);
  const re = new RegExp(`(?<![\\d.$])(\\d[\\d,]*(?:\\.\\d+)?)[\\s-]*(${UNIT})(?![a-z])`, "g");
  for (const m of t.matchAll(re)) {
    const unit = m[2].endsWith("s") ? m[2].slice(0, -1) : m[2];
    out.add(`${Number(m[1].replace(/,/g, ""))} ${UNIT_NAME[unit] ?? unit}`);
  }
  return [...out].sort();
}

/** COMAR sections (14.17.15.05) and §36-1001 style statute sections. Paragraph letters are ignored. */
export function citations(text: string): string[] {
  const t = normalizeNumbers(text);
  return [...new Set([
    ...(t.match(/(?<![\d.])\d{2}\.\d{2}\.\d{2}(?:\.\d{2})?(?!\d)/g) ?? []),
    ...(t.match(/(?<!\d)36[-–]\d{3,4}(?!\d)/g) ?? []).map((c) => c.replace("–", "-")),
  ])].sort();
}

export const sentences = (text: string): string[] =>
  text.replace(/\s+/g, " ").split(/(?<=[.!?]["”]?)\s+(?=[A-Z0-9"“])/).map((s) => s.trim()).filter(Boolean);

const TRAINING = /responsible vendor|\brvt\b|\btraining\b|recertif/i;
const ID_CARD = /\b(?:id|identification|agent) cards?\b|\bbadge\b|\bthat card\b|\bthe card\b/i;
const CONTINUES = /\b(?:it|this|that|again|repeat|renew|thereafter|after that)\b/i;

function cadences(clause: string): number[] {
  const t = normalizeNumbers(clause).toLowerCase();
  const out: number[] = [];
  if (/\bannual(?:ly)?\b|\byearly\b|\b(?:every|each|per) year\b|\b(?:once|1) a year\b/.test(t)) out.push(12);
  if (/\bbiennial(?:ly)?\b|\bevery other year\b/.test(t)) out.push(24);
  for (const m of t.matchAll(/\bevery (\d+)[\s-]*(month|year)s?\b/g)) out.push(Number(m[1]) * (m[2] === "year" ? 12 : 1));
  return out;
}

/** Recurring training intervals in a passage, ignoring the separate ID-card renewal cycle. */
export function trainingCadences(text: string): { months: number; sentence: string }[] {
  const out: { months: number; sentence: string }[] = [];
  let carried = false;
  for (const sentence of sentences(text)) {
    let ctx: "training" | "card" | null = null;
    const pending: number[] = [];
    for (const clause of sentence.split(/[;:,—]|\band\b/i)) {
      if (TRAINING.test(clause)) ctx = "training";
      else if (ID_CARD.test(clause)) ctx = "card";
      for (const months of cadences(clause)) {
        if (ctx === "training") out.push({ months, sentence });
        else if (!ctx) pending.push(months);
      }
    }
    const applies = ctx === "training" || (ctx === null && carried && CONTINUES.test(sentence));
    if (applies) pending.forEach((months) => out.push({ months, sentence }));
    carried = applies;
  }
  return out;
}

/** Explicitly framed as proposed AND as not being law. The word "proposed" alone is not enough. */
export const isFramedAsProposed = (sentence: string): boolean =>
  /\b(?:proposed|draft)\b/i.test(sentence) &&
  /\bnot (?:yet |currently )?(?:final |current |in effect|in force|the |a )?(?:law|in effect|in force|requirement|rule)\b|\bnot in effect\b/i.test(sentence);

export interface Segment { id: string; narration: string; onScreen: string[] }

export function segmentIds(spec: SlideSpec): string[] {
  return ["title", ...spec.slides.map((_, i) => `slide-${i + 1}`), "closing"];
}

export function toSegments(spec: SlideSpec): Segment[] {
  const screens = [
    [...spec.title.lines, spec.title.subtitle, spec.title.chip],
    ...spec.slides.map((s) => [s.heading, ...s.bullets, s.chip ?? ""]),
    [...spec.closing.lines, spec.closing.sub, spec.closing.chip],
  ];
  return segmentIds(spec).map((id, i) => ({ id, narration: spec.narration[i] ?? "", onScreen: screens[i].filter(Boolean) }));
}

/** The one way a script is produced, so script and slide narration cannot diverge. */
export const scriptFromSpec = (spec: SlideSpec): string => spec.narration.map((n) => n.trim()).join("\n\n");
