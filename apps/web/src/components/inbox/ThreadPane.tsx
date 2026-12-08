"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatThread } from "@/components/chat/ChatThread";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { navigate } from "@/components/shell/viewTransition";
import { useVillage } from "@/components/home/VillageProvider";
import { categoryColor } from "@/components/home/petColors";

/** Full DM conversation for one pet: page on phones, right column in the two-column inbox. */
export function ThreadPane({ petId, showBack }: { petId: number; showBack: boolean }) {
  const router = useRouter();
  const { pets, loading } = useSession();
  const village = useVillage();
  const pet = pets.find((p) => p.id === petId) ?? null;

  if (!pet) {
    return (
      <div className="rs-thread-page">
        <div className="rs-thread-page__head">{loading ? <SkeletonRow lines={2} /> : null}</div>
        {!loading ? (
          <div className="rs-empty">
            <h3>이 펫을 찾을 수 없어요</h3>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => router.replace("/inbox")}>
              소식으로 돌아가기
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rs-thread-page">
      <div className="rs-thread-page__head">
        <ChatHeader
          pet={pet}
          avatarTransitionName={`pet-${pet.id}`}
          // UX §5.1: `<` always lands on /inbox, also after a push cold start (never exits the app).
          onBack={showBack ? () => navigate(() => router.replace("/inbox"), "back") : undefined}
          onRoom={() => {
            router.push("/home");
            window.setTimeout(() => void village.enterRoom(pet.id, categoryColor(pet.category)), 250);
          }}
        />
      </div>
      <ChatThread key={pet.id} petId={pet.id} />
    </div>
  );
}
