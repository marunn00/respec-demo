/** Picks the Korean particle that matches the last syllable (받침 유무). */
export function josa(
  word: string,
  pair: "이/가" | "을/를" | "은/는" | "와/과" | "아/야" | "이에요/예요" | "으로/로"
): string {
  if (pair === "으로/로") {
    const last = word.trim().slice(-1);
    // digits read aloud: 0 (…십/백/천/영), 3 삼, 6 육 end in a consonant other than ㄹ → 으로
    if (/[0-9]/.test(last)) return `${word}${"036".includes(last) ? "으로" : "로"}`;
    const c = last.charCodeAt(0);
    if (c < 0xac00 || c > 0xd7a3) return `${word}로`;
    const jong = (c - 0xac00) % 28;
    // no final consonant or ㄹ (jong 8) → 로
    return `${word}${jong === 0 || jong === 8 ? "로" : "으로"}`;
  }
  // "와/과" is written without-batchim first; every other pair is with-batchim first.
  const parts = pair.split("/");
  const [withBatchim, without] = pair === "와/과" ? [parts[1], parts[0]] : parts;
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return `${word}${without}`;
  const hasBatchim = (code - 0xac00) % 28 !== 0;
  return `${word}${hasBatchim ? withBatchim : without}`;
}
