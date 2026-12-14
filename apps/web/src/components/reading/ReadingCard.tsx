"use client";

import { useEffect, useState } from "react";
import { kstDateKey } from "@/lib/life/clock";
import { getReadingToday, type ReadingTodayDto } from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { josa } from "@/components/shell/josa";
import styles from "./readingSheet.module.css";

export function useReadingStatus(petId: number | null) {
  const { nickname, lastEvent, now } = useSession();
  const [today, setToday] = useState<ReadingTodayDto | null>(null);
  const [failed, setFailed] = useState(false);
  const event = lastEvent?.type === "reading_logged" && lastEvent.petId === petId ? lastEvent.ts : null;
  const day = kstDateKey(now);
  useEffect(() => {
    if (!nickname || !petId) return;
    let active = true;
    void getReadingToday(nickname, petId).then(({ today }) => {
      if (active) { setToday(today); setFailed(false); }
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [nickname, petId, day, event]);
  return { today: today?.petId === petId ? today : null, failed };
}

export function ReadingRecord({ pet }: { pet: PetSummary }) {
  const status = useReadingStatus(pet.id);
  return <ReadingCard pet={pet} status={status} />;
}

/** The same bookmark is visible in the pet's room and on the Records tab. */
export function ReadingCard({ pet, status }: { pet: PetSummary; status: ReturnType<typeof useReadingStatus> }) {
  const { today, failed } = status;
  const sheets = useSheets();
  const book = today?.book;
  const pages = today?.todayLogs.reduce((n, l) => n + l.toPage - l.fromPage + 1, 0) ?? 0;
  return (
    <section className="rs-precord__card">
      <div className="rs-precord__head">
        <h3>{josa(pet.name, "와/과")} 독서</h3>
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("book", pet.id)}>
          서재 열기
        </button>
      </div>
      {book ? (
        <>
          <p className="rs-precord__lead">「{book.title}」 {book.currentPage} / {book.totalPages}쪽</p>
          <div className={styles.bar} role="progressbar" aria-label="완독까지" aria-valuenow={book.percent} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${book.percent}%` }} />
          </div>
        </>
      ) : null}
      <p className="rs-precord__muted">
        {failed ? "서재에서 기록을 다시 확인해 주세요." : !today ? "책갈피를 찾고 있어요." :
          today.pending.length ? `「${today.pending[0].title}」 완독! 책장에 꽂아 주세요.` :
          pages ? `오늘 읽은 분량 ${pages}쪽` :
          book ? `오늘은 ${book.plan.fromPage}~${book.plan.toPage}쪽을 읽어 볼까요?` : "같이 읽을 책을 골라 보세요."}
        {today?.shelf.length ? ` · 완독 ${today.shelf.length}권` : ""}
      </p>
    </section>
  );
}
