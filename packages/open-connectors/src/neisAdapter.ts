export interface NeisAcademicEvent {
  date: string;
  eventName: string;
  isExam: boolean;
  isVacation: boolean;
}

export interface NeisScheduleResult {
  configured: boolean;
  available: boolean;
  events: NeisAcademicEvent[];
  examDates: string[];
  error?: string;
}

const EXAM_RE = /시험|고사|지필|평가|수능|모의/;
const VACATION_RE = /방학|휴업|재량휴업|개교기념/;

export async function fetchNeisAcademicSchedule(opts: {
  apiKey?: string;
  officeCode?: string;
  schoolCode?: string;
  fromYmd: string;
  toYmd: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<NeisScheduleResult> {
  if (!opts.apiKey || !opts.officeCode || !opts.schoolCode) {
    return {
      configured: false,
      available: false,
      events: [],
      examDates: [],
      error: "neis_not_configured",
    };
  }

  const timeoutMs = opts.timeoutMs ?? 2500;
  const fetcher = opts.fetchImpl ?? fetch;
  const url = new URL("https://open.neis.go.kr/hub/SchoolSchedule");
  url.searchParams.set("KEY", opts.apiKey);
  url.searchParams.set("Type", "json");
  url.searchParams.set("ATPT_OFCDC_SC_CODE", opts.officeCode);
  url.searchParams.set("SD_SCHUL_CODE", opts.schoolCode);
  url.searchParams.set("AA_FROM_YMD", opts.fromYmd.replace(/-/g, ""));
  url.searchParams.set("AA_TO_YMD", opts.toYmd.replace(/-/g, ""));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher(url.toString(), { signal: controller.signal });
    if (!res.ok) throw new Error(`neis_http_${res.status}`);
    const data = (await res.json()) as {
      SchoolSchedule?: Array<{ row?: Array<{ AA_YMD?: string; EVENT_NM?: string }> }>;
    };
    const rows = data.SchoolSchedule?.[1]?.row ?? [];
    const events: NeisAcademicEvent[] = rows
      .filter((r) => r.AA_YMD && r.EVENT_NM)
      .map((r) => {
        const ymd = r.AA_YMD!;
        const date = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
        const name = r.EVENT_NM!.trim();
        return {
          date,
          eventName: name,
          isExam: EXAM_RE.test(name),
          isVacation: VACATION_RE.test(name),
        };
      });
    const examDates = [...new Set(events.filter((e) => e.isExam).map((e) => e.date))];
    return { configured: true, available: true, events, examDates };
  } catch (err) {
    return {
      configured: true,
      available: false,
      events: [],
      examDates: [],
      error: err instanceof Error ? err.message : "neis_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
