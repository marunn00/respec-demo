import type { RagSnippet } from "@respec/feature-contract";
import cardsJson from "./cards.json";

export interface RagCard {
  id: string;
  title: string;
  text: string;
  keywords: string[];
  species: "dog" | "cat" | "both";
  source: string;
  checkedBy: string;
  isMedicalAdvice: boolean;
  needsVetReview: boolean;
}

export const RAG_CARDS: readonly RagCard[] = cardsJson as RagCard[];

export function retrieveRagSnippets(query: string, topK: number): RagSnippet[] {
  const q = query.normalize("NFC").toLowerCase();
  return RAG_CARDS.map((c) => {
    let score = c.keywords.filter((k) => q.includes(k.toLowerCase())).length;
    if (q.includes(c.title.toLowerCase())) score += 1;
    return { card: c, score };
  })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.card.id.localeCompare(b.card.id))
    .slice(0, Math.max(0, topK))
    .map(({ card, score }) => ({ id: card.id, title: card.title, text: card.text, source: card.source, score }));
}
