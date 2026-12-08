import { describe, it, expect } from "vitest";
import { parseIcs } from "@/lib/ingest/ics";
import { parseKakao } from "@/lib/ingest/kakao";
import { resolveDueDate } from "@/lib/ingest/dates";
import { extractCandidates, keepVerbatim } from "@/lib/ingest/extract";
import { isBlockedAddress } from "@/lib/ingest/netguard";
import { decodeText } from "@/lib/ingest/upload";

describe("blocked feed addresses", () => {
  it("rejects loopback, private, link-local, CGNAT, unspecified, ULA and mapped forms", () => {
    for (const ip of [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
      "::1", "::", "fe80::1", "fc00::1", "fd12::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:a9fe:a9fe",
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111", "::ffff:8.8.8.8", "100.128.0.1"]) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });
});

describe("upload decoding", () => {
  it("falls back to EUC-KR when bytes are not valid UTF-8", () => {
    expect(decodeText(Uint8Array.from([0xbe, 0xc8, 0xb3, 0xe7]))).toBe("안녕");
    expect(decodeText(new TextEncoder().encode("안녕"))).toBe("안녕");
  });
});

describe("ics recurrence instances", () => {
  it("keeps RECURRENCE-ID on each instance", () => {
    const ics = [
      "BEGIN:VEVENT", "UID:r1", "SUMMARY:A", "DTSTART:20260910T050000Z", "END:VEVENT",
      "BEGIN:VEVENT", "UID:r1", "RECURRENCE-ID:20260917T050000Z", "SUMMARY:A", "DTSTART:20260918T050000Z", "END:VEVENT",
    ].join("\r\n");
    expect(parseIcs(ics).map((e) => e.recurrenceId)).toEqual([null, "20260917T050000Z"]);
  });
});

describe("vague and past deadlines", () => {
  const chat = (body: string) => `2026. 9. 1. 오후 7:12, 김교수 : ${body}`;

  it("keeps '다음 주까지' as a draft candidate without a date", () => {
    const text = chat("다음 주까지 보고서 제출");
    const cands = extractCandidates(parseKakao(text, BASE), text, BASE);
    expect(cands).toHaveLength(1);
    expect(cands[0].dueAt).toBeNull();
  });

  it("drops candidates already past at now", () => {
    const text = chat("어제까지 냈어야 해요. 오늘 오전 9시까지 제출");
    expect(extractCandidates(parseKakao(text, BASE), text, BASE)).toHaveLength(0);
  });
});

const iso = (d: Date) => d.toISOString();
// Tue 2026-09-01 19:12 KST
const BASE = new Date("2026-09-01T19:12:00+09:00");

describe("ics parsing", () => {
  it("unfolds lines and reads UTC, TZID and all-day deadlines", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:a@lms",
      "SUMMARY:[자료구조] 과제 1 제출 마감 아주 긴 제",
      " 목이 접혀 있다",
      "CATEGORIES:자료구조",
      "DTSTART:20260910T050000Z",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:b@lms",
      "SUMMARY:TZID event",
      "DTSTART;TZID=Asia/Seoul:20260911T180000",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:c@lms",
      "SUMMARY:All day",
      "DTSTART;VALUE=DATE:20260912",
      "DTEND;VALUE=DATE:20260913",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:d@lms",
      "SUMMARY:NY",
      "DTSTART;TZID=America/New_York:20260914T090000",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const [a, b, c, d] = parseIcs(ics);
    expect(a.summary).toBe("[자료구조] 과제 1 제출 마감 아주 긴 제목이 접혀 있다");
    expect(a.categories).toEqual(["자료구조"]);
    expect(iso(a.dueAt)).toBe("2026-09-10T05:00:00.000Z");
    expect(iso(b.dueAt)).toBe("2026-09-11T09:00:00.000Z");
    expect(c.allDay).toBe(true);
    expect(iso(c.dueAt)).toBe("2026-09-12T14:59:00.000Z");
    expect(iso(d.dueAt)).toBe("2026-09-14T13:00:00.000Z");
  });
});

describe("relative dates", () => {
  it("resolves against the message time in code", () => {
    expect(iso(resolveDueDate("내일까지 내세요", BASE)!.dueAt)).toBe("2026-09-02T14:59:00.000Z");
    expect(iso(resolveDueDate("금요일까지 제출", BASE)!.dueAt)).toBe("2026-09-04T14:59:00.000Z");
    expect(iso(resolveDueDate("다음 주 화요일까지", BASE)!.dueAt)).toBe("2026-09-08T14:59:00.000Z");
    expect(iso(resolveDueDate("내일 오후 3시까지", BASE)!.dueAt)).toBe("2026-09-02T06:00:00.000Z");
    expect(resolveDueDate("그냥 안부", BASE)).toBeNull();
  });
});

describe("KakaoTalk formats", () => {
  it("parses mobile dotted format with multi-line merge and system lines", () => {
    const text = [
      "홍길동 님과 카카오톡 대화",
      "저장한 날짜 : 2026. 9. 1. 오후 8:00",
      "",
      "2026. 9. 1. 오후 7:12, 김교수 : 과제 공지",
      "금요일까지 제출하세요",
      "2026. 9. 1. 오후 7:13: 이름님이 들어왔습니다.",
      "2026. 9. 1. 오전 12:05, 민준 : 네",
    ].join("\n");
    const lines = parseKakao(text, BASE);
    expect(lines).toHaveLength(2);
    expect(iso(lines[0].at)).toBe("2026-09-01T10:12:00.000Z");
    expect(lines[0].sender).toBe("김교수");
    expect(lines[0].text).toBe("과제 공지\n금요일까지 제출하세요");
    expect(iso(lines[1].at)).toBe("2026-08-31T15:05:00.000Z");
  });

  it("parses Korean date format", () => {
    const [m] = parseKakao("2026년 9월 1일 오후 7:12, 이름 : 내용 : 더", BASE);
    expect(iso(m.at)).toBe("2026-09-01T10:12:00.000Z");
    expect(m.sender).toBe("이름");
    expect(m.text).toBe("내용 : 더");
  });

  it("parses PC format using date separator lines", () => {
    const text = [
      "--------------- 2026년 9월 1일 화요일 ---------------",
      "[조교] [오후 7:12] 내일까지 제출",
      "[팀원] [오후 11:30] 확인",
      "--------------- 2026년 9월 2일 수요일 ---------------",
      "[조교] [오전 9:00] 좋은 아침",
    ].join("\n");
    const lines = parseKakao(text, BASE);
    expect(lines.map((l) => iso(l.at))).toEqual([
      "2026-09-01T10:12:00.000Z",
      "2026-09-01T14:30:00.000Z",
      "2026-09-02T00:00:00.000Z",
    ]);
    expect(lines[0].sender).toBe("조교");
  });
});

describe("candidate extraction", () => {
  const text = [
    "2026. 9. 1. 오후 7:12, 김교수 : 과제 공지입니다.",
    "내일까지 보고서를 제출하세요.",
    "2026. 9. 1. 오후 7:20, 민준 : 점심 뭐 먹지",
  ].join("\n");

  it("builds rule-based candidates with verbatim quotes", () => {
    const cands = extractCandidates(parseKakao(text, BASE), text, BASE);
    expect(cands).toHaveLength(1);
    expect(cands[0].quote).toBe("내일까지 보고서를 제출하세요.");
    expect(cands[0].sender).toBe("김교수");
    expect(iso(cands[0].dueAt!)).toBe("2026-09-02T14:59:00.000Z");
  });

  it("rejects candidates whose quote is not in the source", () => {
    const fake = [
      { quote: "내일까지 보고서를 제출하세요." },
      { quote: "모레까지 보고서를 제출하세요." },
    ];
    expect(keepVerbatim(fake, text)).toEqual([fake[0]]);
  });
});
