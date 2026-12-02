"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import {
  addFriend,
  computeFriendCompat,
  formatApiError,
  listFriends,
  listGuestbook,
  postGuestbook,
} from "@/lib/apiClient";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type {
  FriendDetailResult,
  FriendSummary,
  GuestbookEntrySummary,
} from "@/lib/friends";
import type { PetSummary } from "@/lib/pets";
import type {
  CompatibilityResult,
  FiveElement,
  SajuProfile,
} from "@/lib/sajuMeta";
import { PixelIcon } from "../hud/PixelIcon";

export interface FriendCompatState {
  friendNickname: string;
  mySaju: SajuProfile;
  friendSaju: SajuProfile;
  compatibility: CompatibilityResult;
  summaryText: string | null;
}

export interface FriendsPanelProps {
  nickname: string;
  activePet: PetSummary | null;
  visitingFriend: FriendDetailResult | null;
  compatResult: FriendCompatState | null;
  guestbookTarget: string | null;
  onCompatResultChange: (res: FriendCompatState | null) => void;
  onGuestbookTargetChange: (target: string | null) => void;
  onVisitFriend: (friendNickname: string) => Promise<void>;
  onExitVisit: () => void;
  onRefresh: () => Promise<void>;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

const ELEMENT_KO: Record<FiveElement, string> = {
  wood: "목(木)",
  fire: "화(火)",
  earth: "토(土)",
  metal: "금(金)",
  water: "수(水)",
};

function FriendPetThumb({ pet }: { pet: PetSummary | null }) {
  const src = useMemo(() => {
    if (!pet) return null;
    return createPetSpriteDataUrl(pet.genome, pet.wearables, "idle", 0, 1);
  }, [pet]);

  if (!src) {
    return (
      <div className="friend-thumb friend-thumb--empty font-pixel">?</div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={pet?.name ?? "친구 펫"}
      width={40}
      height={40}
      className="pixelated friend-thumb"
      draggable={false}
    />
  );
}

export function FriendsPanel({
  nickname,
  activePet,
  visitingFriend,
  compatResult,
  guestbookTarget,
  onCompatResultChange,
  onGuestbookTargetChange,
  onVisitFriend,
  onExitVisit,
  onRefresh,
  onShowBubble,
  onError,
}: FriendsPanelProps) {
  const [loading, setLoading] = useState(false);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [friendNicknameInput, setFriendNicknameInput] = useState("");
  const [guestbookEntries, setGuestbookEntries] = useState<
    GuestbookEntrySummary[]
  >([]);
  const [guestbookDraft, setGuestbookDraft] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const loadFriends = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true);
      try {
        const res = await listFriends(nickname);
        if (isCancelled?.()) return;
        setFriends(res.friends);
      } catch (err) {
        if (!isCancelled?.()) {
          onErrorRef.current(formatApiError(err));
        }
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [nickname]
  );

  useEffect(() => {
    let cancelled = false;
    void loadFriends(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadFriends]);

  const activeGuestbookFriend =
    guestbookTarget ?? visitingFriend?.friend.nickname ?? null;

  const loadGuestbook = useCallback(
    async (targetNickname: string, isCancelled?: () => boolean) => {
      try {
        const res = await listGuestbook(targetNickname);
        if (isCancelled?.()) return;
        setGuestbookEntries(res.entries);
      } catch (err) {
        if (!isCancelled?.()) {
          onErrorRef.current(formatApiError(err));
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!activeGuestbookFriend) {
      setGuestbookEntries([]);
      return;
    }
    let cancelled = false;
    void loadGuestbook(activeGuestbookFriend, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [activeGuestbookFriend, loadGuestbook]);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = friendNicknameInput.trim();
    if (!target) return;
    setBusyKey("add-friend");
    try {
      await addFriend(nickname, target);
      setFriendNicknameInput("");
      await loadFriends();
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleComputeCompat = async (friendNickname: string) => {
    setBusyKey(`compat-${friendNickname}`);
    try {
      const res = await computeFriendCompat(
        nickname,
        friendNickname,
        activePet?.id
      );
      onCompatResultChange({
        friendNickname: res.friend.nickname,
        mySaju: res.mySaju,
        friendSaju: res.friendSaju,
        compatibility: res.compatibility,
        summaryText: res.reading?.summaryText ?? null,
      });
      if (activePet) {
        onShowBubble({
          petId: activePet.id,
          petName: activePet.name,
          text: `${res.friend.nickname}님과의 궁합은 ${res.compatibility.score}점이야!`,
          factBadge: `궁합 ${res.compatibility.score}점`,
          isThinking: false,
          isProactive: false,
        });
      }
      await onRefresh();
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handlePostGuestbook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGuestbookFriend) return;
    const content = guestbookDraft.trim();
    if (!content) return;
    setBusyKey("post-guestbook");
    try {
      await postGuestbook(activeGuestbookFriend, {
        authorNickname: nickname,
        content,
        petId: visitingFriend?.activePet?.id,
      });
      setGuestbookDraft("");
      await loadGuestbook(activeGuestbookFriend);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyKey(null);
    }
  };

  // Sub-view 1: Compatibility Detail
  if (compatResult) {
    return (
      <div className="panel-section">
        <div className="panel-card panel-card--accent">
          <div className="panel-card__row">
            <div>
              <div className="panel-card__eyebrow font-pixel">
                친구 사주 궁합 리포트
              </div>
              <h3 className="panel-card__title font-copy">
                {nickname} × {compatResult.friendNickname}
              </h3>
            </div>
            <span className="compat-score font-pixel">
              {compatResult.compatibility.score}점
            </span>
          </div>

          <div className="entry-row-2" style={{ marginTop: 10 }}>
            <div className="mini-pillar-box">
              <div className="font-pixel" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                내 원국 · 일주
              </div>
              <div className="font-pixel" style={{ fontSize: 13 }}>
                {compatResult.mySaju.dayPillar} (
                {ELEMENT_KO[compatResult.mySaju.dominant]})
              </div>
              <div className="font-pixel" style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 3 }}>
                {compatResult.mySaju.yearPillar}·{compatResult.mySaju.monthPillar}·
                {compatResult.mySaju.dayPillar}
                {compatResult.mySaju.hourPillar
                  ? `·${compatResult.mySaju.hourPillar}`
                  : ""}
              </div>
            </div>
            <div className="mini-pillar-box">
              <div className="font-pixel" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                {compatResult.friendNickname} 원국 · 일주
              </div>
              <div className="font-pixel" style={{ fontSize: 13 }}>
                {compatResult.friendSaju.dayPillar} (
                {ELEMENT_KO[compatResult.friendSaju.dominant]})
              </div>
              <div className="font-pixel" style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 3 }}>
                {compatResult.friendSaju.yearPillar}·{compatResult.friendSaju.monthPillar}·
                {compatResult.friendSaju.dayPillar}
                {compatResult.friendSaju.hourPillar
                  ? `·${compatResult.friendSaju.hourPillar}`
                  : ""}
              </div>
            </div>
          </div>

          <div className="chip-grid" style={{ marginTop: 10 }}>
            {compatResult.compatibility.synergyElements.map((el) => (
              <span key={`syn-${el}`} className="status-tag status-tag--mint font-pixel">
                시너지: {ELEMENT_KO[el]}
              </span>
            ))}
            {compatResult.compatibility.cautionElements.map((el) => (
              <span key={`cau-${el}`} className="status-tag status-tag--amber font-pixel">
                보완: {ELEMENT_KO[el]}
              </span>
            ))}
          </div>

          {compatResult.compatibility.details &&
          compatResult.compatibility.details.length > 0 ? (
            <ul className="compat-detail-list font-copy">
              {compatResult.compatibility.details.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          ) : null}

          {compatResult.summaryText ? (
            <p className="panel-card__meta font-copy" style={{ marginTop: 10 }}>
              {compatResult.summaryText}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          className="pixel-btn pixel-btn--ghost font-pixel"
          onClick={() => onCompatResultChange(null)}
        >
          친구 목록으로 돌아가기
        </button>
      </div>
    );
  }

  // Sub-view 2: Friend Guestbook
  if (guestbookTarget) {
    return (
      <div className="panel-section">
        <div className="panel-card">
          <div className="panel-card__row">
            <span className="panel-card__eyebrow font-pixel">
              {guestbookTarget}님의 방명록
            </span>
            <button
              type="button"
              className="pixel-btn pixel-btn--ghost font-pixel"
              onClick={() => onGuestbookTargetChange(null)}
            >
              목록
            </button>
          </div>

          <form
            className="inline-form"
            style={{ marginTop: 8 }}
            onSubmit={handlePostGuestbook}
          >
            <input
              type="text"
              className="pixel-input font-copy"
              maxLength={200}
              value={guestbookDraft}
              onChange={(e) => setGuestbookDraft(e.target.value)}
              placeholder="따뜻한 응원 한마디를 남겨 보세요..."
            />
            <button
              type="submit"
              className="pixel-btn pixel-btn--mint font-pixel"
              disabled={busyKey !== null || !guestbookDraft.trim()}
            >
              등록
            </button>
          </form>

          <div className="guestbook-list" style={{ marginTop: 10 }}>
            {guestbookEntries.length === 0 ? (
              <p className="panel-card__meta font-copy">
                아직 방명록 글이 없어요. 첫 인사말을 남겨 보세요!
              </p>
            ) : (
              guestbookEntries.map((entry) => (
                <div key={entry.id} className="guestbook-item">
                  <div className="guestbook-item__head font-pixel">
                    <span>{entry.authorNickname}</span>
                    <span>
                      {new Date(entry.createdAt).toLocaleDateString("ko-KR")}
                    </span>
                  </div>
                  <p className="guestbook-item__body font-copy">
                    {entry.content}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-section">
      {/* Currently Visiting Friend Banner */}
      {visitingFriend ? (
        <div className="panel-card panel-card--accent">
          <div className="panel-card__row">
            <div>
              <div className="panel-card__eyebrow font-pixel">
                방문 중 (읽기 전용)
              </div>
              <h3 className="panel-card__title font-copy">
                {visitingFriend.friend.nickname}의 방 구경 중
              </h3>
            </div>
            <button
              type="button"
              className="pixel-btn pixel-btn--amber font-pixel"
              onClick={onExitVisit}
            >
              내 허브로 돌아가기
            </button>
          </div>
        </div>
      ) : null}

      {/* Add Friend Form */}
      <form className="panel-card" onSubmit={handleAddFriend}>
        <div className="panel-card__eyebrow font-pixel">친구 추가</div>
        <div className="inline-form" style={{ marginTop: 6 }}>
          <input
            type="text"
            className="pixel-input font-copy"
            maxLength={20}
            value={friendNicknameInput}
            onChange={(e) => setFriendNicknameInput(e.target.value)}
            placeholder="친구 닉네임 (예: jisu, minsu)"
          />
          <button
            type="submit"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={busyKey !== null || !friendNicknameInput.trim()}
          >
            <PixelIcon name="plus" size={14} />
            <span>추가</span>
          </button>
        </div>
      </form>

      {/* Friend List */}
      <div className="panel-card">
        <div className="panel-card__eyebrow font-pixel">
          내 친구 목록 ({friends.length})
        </div>

        {loading && friends.length === 0 ? (
          <p className="panel-card__meta font-copy">친구 목록을 불러오는 중...</p>
        ) : friends.length === 0 ? (
          <p className="panel-card__meta font-copy">
            아직 추가한 친구가 없어요. 닉네임을 입력해 친구 방을 방문해 보세요!
          </p>
        ) : (
          <div className="friend-list">
            {friends.map((friend) => (
              <div key={friend.id} className="friend-card">
                <div className="friend-card__main">
                  <FriendPetThumb pet={friend.activePet} />
                  <div className="friend-card__info">
                    <div className="friend-card__name font-pixel">
                      {friend.nickname}
                    </div>
                    <div className="friend-card__meta font-copy">
                      {friend.activePet
                        ? `${friend.activePet.name} (Lv.${friend.activePet.level}) · 총 ${friend.petCount}마리`
                        : `입양한 펫 ${friend.petCount}마리`}
                    </div>
                  </div>
                </div>

                <div className="friend-card__actions">
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--mint font-pixel"
                    disabled={busyKey !== null}
                    onClick={() => void onVisitFriend(friend.nickname)}
                  >
                    방문
                  </button>
                  <button
                    type="button"
                    className="pixel-btn font-pixel"
                    disabled={busyKey !== null}
                    onClick={() =>
                      onGuestbookTargetChange(friend.nickname)
                    }
                  >
                    방명록
                  </button>
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--amber font-pixel"
                    disabled={busyKey !== null}
                    onClick={() => void handleComputeCompat(friend.nickname)}
                  >
                    {busyKey === `compat-${friend.nickname}`
                      ? "분석 중..."
                      : "이 친구와 궁합 보기"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Guestbook when visiting a friend */}
      {visitingFriend ? (
        <div className="panel-card">
          <div className="panel-card__eyebrow font-pixel">
            {visitingFriend.friend.nickname}의 방명록 남기기
          </div>
          <form
            className="inline-form"
            style={{ marginTop: 6 }}
            onSubmit={handlePostGuestbook}
          >
            <input
              type="text"
              className="pixel-input font-copy"
              maxLength={200}
              value={guestbookDraft}
              onChange={(e) => setGuestbookDraft(e.target.value)}
              placeholder="방 구경 소감을 남겨 보세요..."
            />
            <button
              type="submit"
              className="pixel-btn pixel-btn--mint font-pixel"
              disabled={busyKey !== null || !guestbookDraft.trim()}
            >
              남기기
            </button>
          </form>

          {guestbookEntries.length > 0 ? (
            <div className="guestbook-list" style={{ marginTop: 10 }}>
              {guestbookEntries.slice(0, 5).map((entry) => (
                <div key={entry.id} className="guestbook-item">
                  <div className="guestbook-item__head font-pixel">
                    <span>{entry.authorNickname}</span>
                    <span>
                      {new Date(entry.createdAt).toLocaleDateString("ko-KR")}
                    </span>
                  </div>
                  <p className="guestbook-item__body font-copy">
                    {entry.content}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
