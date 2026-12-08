"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { DraftCard } from "./DraftCard";
import { ContactList } from "./ContactList";
import { TimetableSection } from "./TimetableSection";
import { CalendarSubscribeSection } from "./CalendarSubscribeSection";
import { SmartCaptureSection } from "./SmartCaptureSection";
import { StudyProfileSection } from "./StudyProfileSection";
import {
  addFeed,
  formatApiError,
  ingestMail,
  listContacts,
  listDrafts,
  listFeeds,
  syncFeed,
  uploadIcs,
  uploadKakao,
  type ContactDto,
  type DraftDto,
  type FeedDto,
  type SyncResult,
} from "@/lib/apiClient";

function syncSummary(s: SyncResult): string {
  const moved = s.changes.filter((c) => c.kind === "moved").length;
  return `새 마감 ${s.created}개, 변경 ${s.updated}개${moved ? ` (날짜 바뀐 것 ${moved}개)` : ""}`;
}

export function ConnectView() {
  const { nickname, pets, loading } = useSession();
  const toast = useToast();
  const [petId, setPetId] = useState<number | null>(null);
  const [feeds, setFeeds] = useState<FeedDto[] | null>(null);
  const [drafts, setDrafts] = useState<DraftDto[] | null>(null);
  const [contacts, setContacts] = useState<ContactDto[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [feedUrl, setFeedUrl] = useState("");
  const [mailText, setMailText] = useState("");
  const [mailFrom, setMailFrom] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [timetableVersion, setTimetableVersion] = useState(0);
  const icsRef = useRef<HTMLInputElement | null>(null);
  const kakaoRef = useRef<HTMLInputElement | null>(null);

  const activePet = petId ?? pets[0]?.id ?? null;

  const load = useCallback(async () => {
    if (!nickname) return;
    const [f, d, c] = await Promise.allSettled([listFeeds(nickname), listDrafts(nickname), listContacts(nickname)]);
    if (f.status === "fulfilled") setFeeds(f.value.feeds);
    if (d.status === "fulfilled") setDrafts(d.value.drafts);
    if (c.status === "fulfilled") setContacts(c.value.contacts);
    setLoadError([f, d, c].some((r) => r.status === "rejected"));
  }, [nickname]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    try {
      const message = await fn();
      if (message) toast.show(message, "success");
      await load();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const connectFeed = () =>
    run("feed", async () => {
      if (!nickname || activePet === null) return;
      const res = await addFeed(nickname, { petId: activePet, url: feedUrl.trim() });
      setFeedUrl("");
      if (res.feed.lastError) {
        toast.show("주소는 저장했지만 캘린더를 불러오지 못했어요. 주소를 확인해 주세요", "error");
        return;
      }
      return `연결했어요. ${syncSummary(res.sync)}`;
    });

  const onIcs = (file: File | undefined) =>
    file &&
    run("ics", async () => {
      if (!nickname || activePet === null) return;
      const res = await uploadIcs(nickname, activePet, file);
      return syncSummary(res.sync);
    });

  const onKakao = (file: File | undefined) =>
    file &&
    run("kakao", async () => {
      if (!nickname || activePet === null) return;
      const res = await uploadKakao(nickname, activePet, file);
      return res.drafts.length ? `마감 후보 ${res.drafts.length}개를 찾았어요` : "마감으로 보이는 대화를 찾지 못했어요";
    });

  const sendMail = () =>
    run("mail", async () => {
      if (!nickname || activePet === null) return;
      const res = await ingestMail(nickname, { petId: activePet, text: mailText, from: mailFrom.trim() || undefined });
      setMailText("");
      return res.drafts.length ? `마감 후보 ${res.drafts.length}개를 찾았어요` : "마감으로 보이는 문장을 찾지 못했어요";
    });

  if (loading) {
    return (
      <div className="rs-scroll rs-connect">
        <Skeleton height={56} radius={16} />
        <Skeleton height={160} radius={22} />
      </div>
    );
  }

  if (pets.length === 0) {
    return (
      <div className="rs-scroll rs-connect">
        <header className="rs-page-head">
          <h1>마감 연결</h1>
        </header>
        <div className="rs-empty">
          <h3>먼저 펫을 입양해 주세요</h3>
          <p>마감은 펫이 들고 와요</p>
          <Link href="/adopt" className="rs-btn rs-btn--primary">
            입양하기
          </Link>
        </div>
      </div>
    );
  }

  const noPet = activePet === null;

  return (
    <div className="rs-scroll rs-connect">
      <header className="rs-page-head">
        <h1>마감 연결</h1>
        <Link href="/home" className="rs-text-btn">
          홈으로 <Icon name="chevron" size={14} />
        </Link>
      </header>

      {pets.length > 1 ? (
        <div className="rs-field">
          <span className="rs-field__label">마감을 맡길 펫</span>
          <div className="rs-chips rs-chips--wrap">
            {pets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`rs-chip${activePet === p.id ? " is-on" : ""}`}
                aria-pressed={activePet === p.id}
                onClick={() => setPetId(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {loadError ? (
        <div className="rs-card rs-card--soft rs-dl__state" role="alert">
          <span>일부 정보를 불러오지 못했어요</span>
          <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => void load()}>
            다시 시도
          </button>
        </div>
      ) : null}

      {nickname ? (
        <SmartCaptureSection
          nickname={nickname}
          petId={activePet}
          onChanged={async () => {
            setTimetableVersion((v) => v + 1);
            await load();
          }}
        />
      ) : null}

      <section className="rs-card rs-connect__sec" aria-label="승인 대기">
        <h2>확인할 마감 {drafts ? drafts.length : ""}</h2>
        {drafts === null ? (
          <Skeleton height={120} radius={16} />
        ) : drafts.length === 0 ? (
          <p className="rs-help">카톡·메일에서 찾은 마감 후보가 여기에 나와요. [추가]를 눌러야 내 마감이 돼요</p>
        ) : (
          drafts.map((d) => <DraftCard key={d.id} draft={d} contacts={contacts ?? []} onChanged={load} />)
        )}
      </section>

      <section className="rs-card rs-connect__sec" aria-label="LMS 캘린더">
        <h2>LMS 캘린더 주소</h2>
        <p className="rs-help">Canvas 캘린더 → Calendar Feed 주소 복사</p>
        <input
          className="rs-input"
          inputMode="url"
          placeholder="https://…/feeds/calendars/user_….ics"
          aria-label="캘린더 피드 주소"
          value={feedUrl}
          onChange={(e) => setFeedUrl(e.target.value)}
        />
        <button type="button" className="rs-btn rs-btn--primary" disabled={noPet || !feedUrl.trim() || busy === "feed"} onClick={connectFeed}>
          {busy === "feed" ? "연결하는 중…" : "연결하기"}
        </button>
        {feeds && feeds.length ? (
          <ul className="rs-connect__feeds">
            {feeds.map((f) => (
              <li key={f.id}>
                <span className="rs-connect__feed-name">
                  {f.label ?? f.url}
                  <small className={f.lastError ? "is-error" : ""}>
                    {f.lastError ? "동기화 실패" : f.lastSyncAt ? "연결됨" : "아직 동기화 전"}
                  </small>
                </span>
                <button
                  type="button"
                  className="rs-btn rs-btn--soft rs-btn--sm"
                  disabled={busy === `sync${f.id}`}
                  onClick={() =>
                    run(`sync${f.id}`, async () => {
                      if (!nickname) return;
                      return syncSummary((await syncFeed(nickname, f.id)).sync);
                    })
                  }
                >
                  지금 동기화
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="rs-card rs-connect__sec" aria-label="파일 올리기">
        <h2>파일로 올리기</h2>
        <div className="rs-connect__files">
          <input ref={icsRef} type="file" accept=".ics,text/calendar" hidden onChange={(e) => { void onIcs(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={kakaoRef} type="file" accept=".txt,text/plain" hidden onChange={(e) => { void onKakao(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="rs-btn rs-btn--soft" disabled={noPet || busy === "ics"} onClick={() => icsRef.current?.click()}>
            .ics 올리기
          </button>
          <button type="button" className="rs-btn rs-btn--soft" disabled={noPet || busy === "kakao"} onClick={() => kakaoRef.current?.click()}>
            카톡 대화(.txt) 올리기
          </button>
        </div>
        <p className="rs-help">카톡 대화방 → 메뉴 → 대화 내용 내보내기로 만든 .txt 파일이에요. 마감 후보만 골라 승인 카드로 보여 드려요</p>
      </section>

      <section className="rs-card rs-connect__sec" aria-label="메일 붙여넣기">
        <h2>메일 붙여넣기</h2>
        <input className="rs-input" placeholder="보낸 사람 (선택)" aria-label="보낸 사람" value={mailFrom} onChange={(e) => setMailFrom(e.target.value)} />
        <textarea
          className="rs-input rs-connect__textarea"
          placeholder="메일 내용을 붙여 넣으세요"
          aria-label="메일 내용"
          value={mailText}
          onChange={(e) => setMailText(e.target.value)}
        />
        <button type="button" className="rs-btn rs-btn--primary" disabled={noPet || !mailText.trim() || busy === "mail"} onClick={sendMail}>
          {busy === "mail" ? "읽는 중…" : "마감 찾기"}
        </button>
      </section>

      {nickname ? <StudyProfileSection nickname={nickname} petId={activePet} /> : null}

      {nickname ? <TimetableSection nickname={nickname} refreshKey={timetableVersion} onChanged={load} /> : null}

      {nickname ? <CalendarSubscribeSection nickname={nickname} /> : null}

      <section className="rs-card rs-connect__sec" aria-label="연락 상대">
        <h2>연락 상대</h2>
        {contacts === null ? (
          <Skeleton height={80} radius={16} />
        ) : (
          <ContactList contacts={contacts} onChanged={load} />
        )}
      </section>
    </div>
  );
}
