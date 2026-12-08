/** Validates ISO birth dates (`YYYY-MM-DD`) entered via compat birth-date inputs. */

export function parseCompatBirthDate(
  raw: string,
  now: Date = new Date()
): { ok: true; iso: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: "상대 생년월일을 선택해 주세요." };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900) {
    return { ok: false, error: "1900년 이후 날짜로 입력해 주세요." };
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return { ok: false, error: "올바른 날짜인지 확인해 주세요." };
  }
  const todayKst = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  if (trimmed > todayKst) {
    return { ok: false, error: "오늘 이전 날짜로 입력해 주세요." };
  }
  return { ok: true, iso: trimmed };
}
