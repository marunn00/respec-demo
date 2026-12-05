"use client";

import React from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatThread } from "@/components/chat/ChatThread";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { useVillage } from "@/components/home/VillageProvider";
import { categoryColor } from "@/components/home/petColors";

export default function ThreadPage() {
  const params = useParams<{ petId: string }>();
  const router = useRouter();
  const { pets, loading } = useSession();
  const village = useVillage();
  const petId = Number(params?.petId);
  const pet = pets.find((p) => p.id === petId) ?? null;

  // UX §5.1: `<` always lands on /inbox, also after a push cold start (never exits the app).
  const back = () => router.replace("/inbox");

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
          onBack={back}
          onRoom={() => {
            router.push("/home");
            window.setTimeout(() => void village.enterRoom(pet.id, categoryColor(pet.category)), 250);
          }}
        />
      </div>
      <ChatThread petId={pet.id} />
    </div>
  );
}
