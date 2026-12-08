import { now } from "../life/clock";
import { hasVagueWeek, resolveDueDate } from "./dates";
import type { ChatLine } from "./kakao";

export type Candidate = {
  title: string;
  dueAt: Date | null;
  quote: string;
  sender: string | null;
  messageAt: Date;
};

const CUE = /(까지|마감|제출|기한|기일|due|deadline|전에|내로|내에)/i;

export function normalizeSource(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function quoteIsVerbatim(source: string, quote: string): boolean {
  return quote.trim().length > 0 && normalizeSource(source).includes(quote);
}

/** Drops candidates whose quote is not a literal span of the source (anything model-made or altered). */
export function keepVerbatim<T extends { quote: string }>(candidates: T[], source: string): T[] {
  return candidates.filter((c) => quoteIsVerbatim(source, c.quote));
}

function titleOf(sentence: string): string {
  const flat = sentence.replace(/\s+/g, " ").trim();
  return flat.length > 60 ? `${flat.slice(0, 59)}…` : flat;
}

/** Rule-based: a sentence with a deadline cue and a resolvable date becomes one candidate. Dates are computed in code. */
export function extractCandidates(lines: ChatLine[], source: string, nowAt: Date = now()): Candidate[] {
  const out: Candidate[] = [];
  for (const line of lines) {
    for (const part of line.text.split(/\n+|(?<=[.!?。])\s+/)) {
      const quote = part.trim();
      if (!quote || !CUE.test(quote)) continue;
      const due = resolveDueDate(quote, line.at);
      if (!due && !hasVagueWeek(quote)) continue;
      if (due && due.dueAt.getTime() < nowAt.getTime()) continue;
      out.push({ title: titleOf(quote), dueAt: due?.dueAt ?? null, quote, sender: line.sender || null, messageAt: line.at });
    }
  }
  return keepVerbatim(out, source);
}
