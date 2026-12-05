"use client";

import React, { useCallback, useMemo, useState } from "react";
import type { MealDraftDto } from "@/lib/apiClient";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatThread } from "@/components/chat/ChatThread";
import { PetQuickActions } from "@/components/home/PetQuickActions";
import { useVillage } from "@/components/home/VillageProvider";
import { categoryColor } from "@/components/home/petColors";
import { BottomSheet } from "./BottomSheet";
import { InstallSheet } from "./InstallSheet";
import { LegacyPanelSheet } from "./LegacyPanelSheet";
import { useSession } from "./AppSession";
import { SheetsContext, type LegacyPanelKind, type SheetsApi } from "./sheetsContext";

export function SheetsHost({ children }: { children: React.ReactNode }) {
  const { pets } = useSession();
  const village = useVillage();
  const [chat, setChat] = useState<{ open: boolean; petId: number | null; camera: boolean }>({
    open: false,
    petId: null,
    camera: false,
  });
  const [panel, setPanel] = useState<{
    open: boolean;
    kind: LegacyPanelKind | null;
    petId: number | null;
    draft: MealDraftDto | null;
  }>({ open: false, kind: null, petId: null, draft: null });
  const [installOpen, setInstallOpen] = useState(false);

  const selectedPet = pets.find((p) => p.id === village.selectedPetId) ?? null;
  const chatPet = pets.find((p) => p.id === chat.petId) ?? null;

  const openChat = useCallback((petId: number, opts?: { camera?: boolean }) => {
    setChat({ open: true, petId, camera: Boolean(opts?.camera) });
  }, []);
  const openPanel = useCallback((kind: LegacyPanelKind, petId: number | null, opts?: { draft?: MealDraftDto | null }) => {
    setPanel({ open: true, kind, petId, draft: opts?.draft ?? null });
  }, []);

  const api = useMemo<SheetsApi>(
    () => ({
      openChat,
      openPet: (petId) => village.selectPet(petId),
      openPanel,
      openInstall: () => setInstallOpen(true),
      closeAll: () => {
        setChat((c) => ({ ...c, open: false }));
        setPanel((p) => ({ ...p, open: false }));
        setInstallOpen(false);
        village.selectPet(null);
      },
    }),
    [openChat, openPanel, village]
  );

  return (
    <SheetsContext.Provider value={api}>
      {children}

      <BottomSheet
        open={Boolean(selectedPet)}
        onClose={() => village.selectPet(null)}
        snaps={[0.6, 0.92]}
        ariaLabel={selectedPet ? `${selectedPet.name} 빠른 보기` : "펫"}
      >
        {selectedPet ? <PetQuickActions pet={selectedPet} onDone={() => village.selectPet(null)} /> : null}
      </BottomSheet>

      <BottomSheet
        open={chat.open && Boolean(chatPet)}
        onClose={() => setChat((c) => ({ ...c, open: false }))}
        snaps={[0.92]}
        className="rs-sheet--chat"
        header={
          chatPet ? (
            <ChatHeader
              pet={chatPet}
              onRoom={() => {
                setChat((c) => ({ ...c, open: false }));
                void village.enterRoom(chatPet.id, categoryColor(chatPet.category));
              }}
            />
          ) : null
        }
        ariaLabel={chatPet ? `${chatPet.name}와 대화` : "대화"}
      >
        {chatPet ? (
          <ChatThread
            key={chatPet.id}
            petId={chatPet.id}
            autoCamera={chat.camera}
            onAutoCameraUsed={() => setChat((c) => ({ ...c, camera: false }))}
          />
        ) : null}
      </BottomSheet>

      <LegacyPanelSheet
        open={panel.open}
        kind={panel.kind}
        petId={panel.petId}
        draft={panel.draft}
        onClose={() => setPanel((p) => ({ ...p, open: false }))}
      />

      <InstallSheet open={installOpen} onClose={() => setInstallOpen(false)} />
    </SheetsContext.Provider>
  );
}
