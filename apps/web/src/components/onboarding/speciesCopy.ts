import { SPECIES_CATALOG } from "@/lib/catalog";

/** UX spec Appendix A: carousel one-liners and default names. Labels come from W1's SPECIES_CATALOG. */
export const SPECIES_COPY: Record<string, { line: string; name: string }> = {
  spirit: { line: "조용히 별을 읽는 친구", name: "별이" },
  owl: { line: "밤에 더 똑똑해지는 친구", name: "부엉" },
  deer: { line: "숲길을 천천히 걷는 친구", name: "노루" },
  axolotl: { line: "늘 웃는 얼굴의 물 친구", name: "파루" },
  panda: { line: "잘 먹고 잘 자는 친구", name: "콩이" },
  koala: { line: "느긋하게 챙겨 주는 친구", name: "코코" },
  penguin: { line: "물을 좋아하는 부지런한 친구", name: "펭이" },
  puppy: { line: "밥때를 제일 먼저 아는 친구", name: "몽이" },
  fox: { line: "눈치 빠른 꾀돌이", name: "여름" },
  cat: { line: "무심한 듯 다 보는 친구", name: "나비" },
  redpanda: { line: "수줍지만 다정한 친구", name: "레서" },
  tiger: { line: "씩씩하게 앞장서는 친구", name: "범이" },
  dragon: { line: "꿈이 큰 작은 용", name: "미르" },
  rabbit: { line: "좋아하는 문장을 기억해 주는 책벌레", name: "책콩" },
  shiba: { line: "산책을 좋아하는 친구", name: "시바" },
};

export function speciesCopy(id: string): { label: string; line: string; name: string } {
  const label = SPECIES_CATALOG.find((s) => s.id === id)?.label ?? id;
  const c = SPECIES_COPY[id] ?? { line: "", name: label };
  return { label, line: c.line, name: c.name };
}
