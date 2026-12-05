"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import type { MealDraftDto } from "@/lib/apiClient";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { ChatThread } from "@/components/chat/ChatThread";
import { PetQuickActions } from "@/components/home/PetQuickActions";
import { TodaySheetBody } from "@/components/home/TodaySheet";
import { useVillage } from "@/components/home/VillageProvider";
import { categoryColor } from "@/components/home/petColors";
import { BottomSheet } from "./BottomSheet";
import { ConfirmDialog } from "./ConfirmDialog";
import { InstallSheet } from "./InstallSheet";
import { LegacyPanelSheet } from "./LegacyPanelSheet";
import { useSession } from "./AppSession";
import {
  SheetsContext,
  type ChatAutoAction,
  type ConfirmOptions,
  type LegacyPanelKind,
  type SheetsApi,
} from "./sheetsContext";

type Active = "none" | "chat" | "pet" | "today" | "panel" | "install";

/**
 * One sheet at a time (UX spec §5.1): opening another sheet swaps it. Confirm dialogs stack on top.
 */
export function SheetsHost({ children }: { children: React.ReactNode }) {
  const { pets } = useSession();
  const village = useVillage();
  const [active, setActive] = useState<Active>("none");
  const [chat, setChat] = useState<{ petId: number | null; action: ChatAutoAction }>({ petId: null, action: null });
  const [quickPetId, setQuickPetId] = useState<number | null>(null);
  const [panel, setPanel] = useState<{ kind: LegacyPanelKind | null; petId: number | null; draft: MealDraftDto | null }>({
    kind: null,
    petId: null,
    draft: null,
  });
  const [chatSnap, setChatSnap] = useState<{ snap: number; seq: number } | null>(null);
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);
  const confirmResolve = useRef<((a: "confirm" | "alt" | "cancel") => void) | null>(null);

  const chatPet = pets.find((p) => p.id === chat.petId) ?? null;
  const quickPet = pets.find((p) => p.id === quickPetId) ?? null;
  const close = useCallback(() => setActive("none"), []);

  const api = useMemo<SheetsApi>(
    () => ({
      openChat: (petId, opts) => {
        village.selectPet(null);
        setChat({ petId, action: opts?.action ?? null });
        setChatSnap(null);
        setActive("chat");
      },
      openPet: (petId) => {
        village.selectPet(null);
        setQuickPetId(petId);
        setActive("pet");
      },
      openToday: () => setActive("today"),
      openPanel: (kind, petId, opts) => {
        setPanel({ kind, petId, draft: opts?.draft ?? null });
        setActive("panel");
      },
      openInstall: () => setActive("install"),
      confirm: (opts) =>
        new Promise((resolve) => {
          confirmResolve.current = resolve;
          setConfirmOpts(opts);
        }),
      closeAll: () => {
        setActive("none");
        village.selectPet(null);
      },
    }),
    [village]
  );

  return (
    <SheetsContext.Provider value={api}>
      {children}

      <BottomSheet
        open={active === "pet" && Boolean(quickPet)}
        onClose={close}
        snaps={[0.6, 0.92]}
        ariaLabel={quickPet ? `${quickPet.name} 빠른 보기` : "펫"}
      >
        {quickPet ? <PetQuickActions pet={quickPet} onDone={close} /> : null}
      </BottomSheet>

      <BottomSheet open={active === "today"} onClose={close} snaps={[0.6, 0.92]} title="오늘 펫들의 계획">
        <TodaySheetBody onPick={(id) => api.openPet(id)} />
      </BottomSheet>

      <BottomSheet
        open={active === "chat" && Boolean(chatPet)}
        onClose={close}
        snaps={[0.6, 0.92]}
        requestSnap={chatSnap}
        className="rs-sheet--chat"
        header={
          chatPet ? (
            <ChatHeader
              pet={chatPet}
              onClose={close}
              onRoom={() => {
                close();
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
            autoAction={chat.action}
            onAutoActionUsed={() => setChat((c) => ({ ...c, action: null }))}
            onInputFocus={() => setChatSnap((s) => ({ snap: 0.92, seq: (s?.seq ?? 0) + 1 }))}
          />
        ) : null}
      </BottomSheet>

      <LegacyPanelSheet
        open={active === "panel"}
        kind={panel.kind}
        petId={panel.petId}
        draft={panel.draft}
        onClose={close}
      />

      <InstallSheet open={active === "install"} onClose={close} />

      <ConfirmDialog
        opts={confirmOpts}
        onAnswer={(a) => {
          setConfirmOpts(null);
          confirmResolve.current?.(a);
          confirmResolve.current = null;
        }}
      />
    </SheetsContext.Provider>
  );
}
