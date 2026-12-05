/**
 * Pet voice = 반말 (QA P1-3). Small local models drift into 해요체/합니다체 and call the user
 * "사용자님"; this converts the common endings and reports when a sentence can't be fixed.
 */

const FORMAL_LEFT_RE = /(니다|니까|십시오|세요|하시|드립|드릴|드려|사용자)/;

/** Sentence-final rewrites, most specific first. Applied before punctuation or end of text. */
const ENDINGS: [RegExp, string][] = [
  [/있습니다$/, "있어"],
  [/없습니다$/, "없어"],
  [/좋습니다$/, "좋아"],
  [/같습니다$/, "같아"],
  [/했습니다$/, "했어"],
  [/겠습니다$/, "겠어"],
  [/었습니다$/, "었어"],
  [/았습니다$/, "았어"],
  [/입니다$/, "이야"],
  [/됩니다$/, "돼"],
  [/합니다$/, "해"],
  [/갑니다$/, "가"],
  [/봅니다$/, "봐"],
  [/옵니다$/, "와"],
  [/납니다$/, "나"],
  [/줍니다$/, "줘"],
  [/집니다$/, "져"],
  [/습니까$/, "어"],
  [/하세요$/, "해"],
  [/보세요$/, "봐"],
  [/주세요$/, "줘"],
  [/드세요$/, "먹어"],
  [/마세요$/, "마"],
  [/가세요$/, "가"],
  [/오세요$/, "와"],
  [/쉬세요$/, "쉬어"],
  [/세요$/, "어"],
  [/아니에요$/, "아니야"],
  [/이에요$/, "이야"],
  [/예요$/, "야"],
  [/에요$/, "야"],
  [/군요$/, "구나"],
  [/(필요|중요)$/, "$1"],
  [/(.)요$/, "$1"],
];

function fixSentence(sentence: string): string {
  const m = sentence.match(/^([\s\S]*?)([.!?~…]*)$/);
  if (!m) return sentence;
  let body = m[1].trimEnd();
  const punct = m[2];
  for (const [re, rep] of ENDINGS) {
    if (re.test(body)) {
      body = body.replace(re, rep);
      break;
    }
  }
  return body + punct;
}

/** Rewrites honorific endings to 반말 and "사용자(님)" to "너". */
export function toBanmal(text: string): string {
  const replaced = text
    .replace(/사용자님(께서|이|은|는|의|을|를|께|에게)?/g, (_m, p: string | undefined) => (p === "의" ? "네" : "너"))
    .replace(/사용자(가|는|의|를|에게)?/g, (_m, p: string | undefined) => (p === "의" ? "네" : "너"))
    .replace(/드릴게/g, "줄게")
    .replace(/드릴 수/g, "줄 수")
    .replace(/드려/g, "줘");
  const parts = replaced.match(/[^.!?~…]+[.!?~…]*/g) ?? [replaced];
  return parts.map((s) => {
    const lead = s.match(/^\s*/)?.[0] ?? "";
    return lead + fixSentence(s.trim());
  }).join("").trim();
}

/** True when the text still has honorific endings after conversion (callers then use a template). */
export function stillFormal(text: string): boolean {
  return FORMAL_LEFT_RE.test(text);
}
