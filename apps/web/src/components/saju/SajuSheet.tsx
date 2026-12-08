"use client";

import React from "react";
import { updateMe } from "@/lib/apiClient";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import type { SajuTab } from "@/components/shell/sheetUrl";
import { isSajuCategory } from "@/components/home/homeModel";
import { SajuProPanel } from "./SajuProPanel";

/**
 * 사주 시트 (`?saju=today|chart|daewoon|period|compat`). On ≥1024 BottomSheet renders as the
 * right floating panel, like every other v3 sheet.
 */
export function SajuSheet({
  open,
  petId,
  tab,
  onTab,
  onClose,
}: {
  open: boolean;
  petId: number | null;
  tab: SajuTab;
  onTab: (tab: SajuTab) => void;
  onClose: () => void;
}) {
  const { nickname, user, pets, refresh } = useSession();
  const pet = pets.find((p) => p.id === petId) ?? pets.find((p) => isSajuCategory(p.category)) ?? null;
  const profileGender = user?.gender === "female" ? "F" : user?.gender === "male" ? "M" : null;

  return (
    <BottomSheet
      open={open && Boolean(pet && nickname)}
      onClose={onClose}
      snaps={[0.92]}
      title={pet ? `${pet.name}의 사주` : "사주"}
      ariaLabel="사주"
      className="rs-sheet--saju"
    >
      {pet && nickname ? (
        <SajuProPanel
          key={pet.id}
          shell
          nickname={nickname}
          petId={pet.id}
          petName={pet.name}
          tab={tab}
          onTabChange={onTab}
          defaultGender={profileGender}
          onGenderChosen={(g) => {
            // remember it on the profile so the question is asked only once
            void updateMe(nickname, { gender: g === "F" ? "female" : "male" })
              .then(() => refresh())
              .catch(() => undefined);
          }}
        />
      ) : null}
    </BottomSheet>
  );
}
