"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { useToast } from "@/components/shell/Toast";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { LoadingLine } from "@/components/shell/Skeleton";
import { downloadIcs, formatKstDayTime } from "@/components/deadlines/deadlineModel";
import {
  confirmMeeting,
  createMeeting,
  formatApiError,
  getMeeting,
  getMeetingIcs,
  listContacts,
  type CandidateDto,
  type ContactDto,
  type DeadlineDto,
  type PollDto,
} from "@/lib/apiClient";

export function shareText(poll: PollDto): string {
  return `[${poll.title}] 가능한 시간을 눌러 주세요 (30초면 돼요)\n${poll.shareUrl}`;
}

/** [회의 잡기]: create a poll for a deadline, share the link, let pets propose slots, confirm → .ics. */
export function MeetingSheet({ deadline, onClose }: { deadline: DeadlineDto; onClose: () => void }) {
  const { nickname, pets } = useSession();
  const toast = useToast();
  const pet = pets.find((p) => p.id === deadline.petId) ?? null;
  const [open, setOpen] = useState(true);
  const [title, setTitle] = useState("팀 회의");
  const [teammates, setTeammates] = useState<ContactDto[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [poll, setPoll] = useState<PollDto | null>(null);
  const [candidates, setCandidates] = useState<CandidateDto[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!nickname) return;
    listContacts(nickname)
      .then((r) => {
        const mates = r.contacts.filter((c) => c.role === "teammate");
        setTeammates(mates);
        setPicked(mates.map((c) => c.name));
      })
      .catch(() => setTeammates([]));
  }, [nickname]);

  const refresh = useCallback(
    async (id: number) => {
      if (!nickname) return;
      try {
        const res = await getMeeting(nickname, id);
        setPoll(res.poll);
        setCandidates(res.candidates);
      } catch (err) {
        toast.show(formatApiError(err), "error");
      }
    },
    [nickname, toast]
  );

  const create = async () => {
    if (!nickname) return;
    const names = [...picked, ...extra.split(",").map((s) => s.trim()).filter(Boolean)];
    setBusy(true);
    try {
      const res = await createMeeting(nickname, { title: title.trim() || deadline.title, taskId: deadline.taskId, participants: names });
      setPoll(res.poll);
      await refresh(res.poll.id);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (start: string) => {
    if (!nickname || !poll) return;
    setBusy(true);
    try {
      const res = await confirmMeeting(nickname, poll.id, start);
      setPoll(res.poll);
      downloadIcs(`${poll.title}.ics`, res.ics);
      toast.show("회의를 확정했어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const redownload = async () => {
    if (!nickname || !poll) return;
    setBusy(true);
    try {
      downloadIcs(`${poll.title}.ics`, await getMeetingIcs(nickname, poll.id));
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!poll) return;
    try {
      await navigator.clipboard.writeText(shareText(poll));
      toast.show("링크를 복사했어요. 카톡에 붙여 넣어 보내세요", "success");
    } catch {
      toast.show("복사하지 못했어요. 링크를 직접 눌러 복사해 주세요", "error");
    }
  };

  const share = async () => {
    if (!poll) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: poll.title, text: shareText(poll) });
        return;
      } catch {
        return;
      }
    }
    await copy();
  };

  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} onExited={onClose} title="회의 잡기" snaps={[0.7, 0.92]}>
      <div className="rs-meet">
        {!poll ? (
          <>
            <label className="rs-field">
              <span className="rs-field__label">회의 이름</span>
              <input className="rs-input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div className="rs-field">
              <span className="rs-field__label">같이 할 팀원</span>
              {teammates === null ? (
                <LoadingLine text="팀원을 불러오고 있어요" />
              ) : teammates.length === 0 ? (
                <span className="rs-help">저장된 팀원이 없어요. 아래에 이름을 적어 주세요</span>
              ) : (
                <div className="rs-chips rs-chips--wrap">
                  {teammates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`rs-chip${picked.includes(c.name) ? " is-on" : ""}`}
                      aria-pressed={picked.includes(c.name)}
                      onClick={() => setPicked((p) => (p.includes(c.name) ? p.filter((n) => n !== c.name) : [...p, c.name]))}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              )}
              <input className="rs-input" placeholder="이름 직접 추가 (쉼표로 구분)" value={extra} onChange={(e) => setExtra(e.target.value)} />
            </div>
            <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={busy || !nickname} onClick={create}>
              {busy ? "만드는 중…" : "투표 링크 만들기"}
            </button>
          </>
        ) : (
          <>
            <div className="rs-card rs-card--soft rs-meet__share">
              <span className="rs-field__label">팀원에게 보낼 링크</span>
              <a className="rs-meet__url" href={poll.shareUrl} target="_blank" rel="noreferrer">
                {poll.shareUrl}
              </a>
              <div className="rs-meet__row">
                <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={copy}>
                  카톡용 문구 복사
                </button>
                <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={share}>
                  공유
                </button>
                <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => void refresh(poll.id)}>
                  새로고침
                </button>
              </div>
              <span className="rs-help">
                {poll.responders.length ? `응답한 사람: ${poll.responders.join(", ")}` : "아직 응답한 사람이 없어요"}
              </span>
            </div>
            {poll.status === "confirmed" && poll.confirmedStart ? (
              <div className="rs-card rs-card--soft">
                <strong>확정: {formatKstDayTime(poll.confirmedStart)}</strong>{" "}
                <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={busy} onClick={redownload}>
                  .ics 다시 받기
                </button>
              </div>
            ) : null}
            <h3 className="rs-meet__h">펫들이 찾은 시간</h3>
            {candidates === null ? (
              <LoadingLine text="후보를 찾고 있어요" />
            ) : candidates.length === 0 ? (
              <p className="rs-help">아직 맞는 시간이 없어요. 팀원 응답을 기다려 보세요</p>
            ) : (
              <ul className="rs-meet__cands">
                {candidates.map((c) => (
                  <li key={c.start} className="rs-meet__cand">
                    {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={36} /> : null}
                    <span className="rs-meet__line">
                      <strong>{formatKstDayTime(c.start)}</strong>
                      {c.line}
                    </span>
                    <button
                      type="button"
                      className="rs-btn rs-btn--primary rs-btn--sm"
                      disabled={busy || poll.status === "confirmed"}
                      onClick={() => confirm(c.start)}
                    >
                      {poll.status === "confirmed" && poll.confirmedStart === c.start ? "확정됨" : "확정"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
