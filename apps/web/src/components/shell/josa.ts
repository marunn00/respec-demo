/** Picks the Korean particle that matches the last syllable (받침 유무). */
export function josa(word: string, pair: "이/가" | "을/를" | "은/는" | "와/과" | "아/야" | "이에요/예요"): string {
  // "와/과" is written without-batchim first; every other pair is with-batchim first.
  const parts = pair.split("/");
  const [withBatchim, without] = pair === "와/과" ? [parts[1], parts[0]] : parts;
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return `${word}${without}`;
  const hasBatchim = (code - 0xac00) % 28 !== 0;
  return `${word}${hasBatchim ? withBatchim : without}`;
}
