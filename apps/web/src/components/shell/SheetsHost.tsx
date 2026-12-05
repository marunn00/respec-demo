"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { parseSheetQuery, withSheetQuery, type SajuTab, type SheetState } from "./sheetUrl";
import { SajuSheet } from "@/components/saju/SajuSheet";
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
import { WeatherSheet } from "@/components/weather/WeatherSheet";
import { LegacyPanelSheet } from "./LegacyPanelSheet";
import { useSession } from "./AppSession";
import {
  SheetsContext,
  type ChatAutoAction,
  type ConfirmOptions,
  type LegacyPanelKind,
  type SheetsApi,
} from "./sheetsContext";

type Active = "none" | "chat" | "pet" | "today" | "panel" | "install" | "saju" | "weather";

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
  const [saju, setSaju] = useState<{ petId: number | null; tab: SajuTab }>({ petId: null, tab: "today" });
  const [chatSnap, setChatSnap] = useState<{ snap: number; seq: number } | null>(null);
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);
  const confirmResolve = useRef<((a: "confirm" | "alt" | "cancel") => void) | null>(null);

  const chatPet = pets.find((p) => p.id === chat.petId) ?? null;
  const quickPet = pets.find((p) => p.id === quickPetId) ?? null;
  const pathname = usePathname() ?? "/home";

  // ----- browser history (UX §5.1): one entry per open sheet; Back closes it -----
  const pushed = useRef(false); // we added a history entry for the open sheet
  const openedOn = useRef<string | null>(null);

  const record = useCallback((state: SheetState) => {
    const url = withSheetQuery(window.location.pathname + window.location.search + window.location.hash, state);
    if (pushed.current) window.history.replaceState(window.history.state, "", url);
    else window.history.pushState(window.history.state, "", url);
    pushed.current = true;
    openedOn.current = window.location.pathname;
  }, []);

  const close = useCallback(() => {
    setActive("none");
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else if (parseSheetQuery(window.location.search)) {
      window.history.replaceState(window.history.state, "", withSheetQuery(window.location.href, null));
    }
  }, []);

  const showChat = useCallback(
    (petId: number, action: ChatAutoAction = null) => {
      village.selectPet(null);
      setChat({ petId, action });
      setChatSnap(null);
      setActive("chat");
    },
    [village]
  );

  /** Apply a sheet state coming from the URL (deep link, Forward). */
  const applyUrl = useCallback(
    (s: SheetState | null) => {
      if (!s) {
        setActive("none");
        return;
      }
      if (s.kind === "chat" && s.petId) showChat(s.petId);
      else if (s.kind === "pet" && s.petId) {
        setQuickPetId(s.petId);
        setActive("pet");
      } else if (s.kind === "panel" && s.panel) {
        setPanel({ kind: s.panel as LegacyPanelKind, petId: s.petId, draft: null });
        setActive("panel");
      } else if (s.kind === "today") setActive("today");
      else if (s.kind === "install") setActive("install");
      else if (s.kind === "weather") setActive("weather");
      else if (s.kind === "saju") {
        setSaju({ petId: s.petId, tab: s.tab ?? "today" });
        setActive("saju");
      }
    },
    [showChat]
  );

  // Deep links on first load (e.g. push → /home?chat=12): open without adding history.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || pets.length === 0) return;
    deepLinked.current = true;
    const s = parseSheetQuery(window.location.search);
    if (s?.petId && !pets.some((p) => p.id === s.petId)) {
      window.history.replaceState(window.history.state, "", withSheetQuery(window.location.href, null));
      return;
    }
    if (s) openedOn.current = window.location.pathname;
    applyUrl(s);
  }, [pets, applyUrl]);

  useEffect(() => {
    const onPop = () => {
      pushed.current = false;
      applyUrl(parseSheetQuery(window.location.search));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applyUrl]);

  // Navigating to another screen never leaves a sheet floating on top of it.
  useEffect(() => {
    if (openedOn.current && openedOn.current !== pathname) {
      openedOn.current = null;
      pushed.current = false;
      setActive("none");
    }
  }, [pathname]);

  const api = useMemo<SheetsApi>(
    () => ({
      openChat: (petId, opts) => {
        showChat(petId, opts?.action ?? null);
        record({ kind: "chat", petId });
      },
      openPet: (petId) => {
        village.selectPet(null);
        setQuickPetId(petId);
        setActive("pet");
        record({ kind: "pet", petId });
      },
      openToday: () => {
        setActive("today");
        record({ kind: "today", petId: null });
      },
      openPanel: (kind, petId, opts) => {
        setPanel({ kind, petId, draft: opts?.draft ?? null });
        setActive("panel");
        record({ kind: "panel", petId, panel: kind });
      },
      openWeather: () => {
        setActive("weather");
        record({ kind: "weather", petId: null });
      },
      openInstall: () => {
        setActive("install");
        record({ kind: "install", petId: null });
      },
      openSaju: (petId, tab = "today") => {
        village.selectPet(null);
        setSaju({ petId, tab });
        setActive("saju");
        record({ kind: "saju", petId, tab });
      },
      confirm: (opts) =>
        new Promise((resolve) => {
          confirmResolve.current = resolve;
          setConfirmOpts(opts);
        }),
      closeAll: () => {
        close();
        village.selectPet(null);
      },
    }),
    [village, showChat, record, close]
  );

  return (
    <SheetsContext.Provider value={api}>
      {children}

      <BottomSheet
        open={active === "pet" && Boolean(quickPet)}
        onClose={close}
        snaps={[0.6, 0.92]}
        ariaLabel={quickPet ? `${quickPet.name} 빠른 보기` : "펫"}
        footer={
          quickPet ? (
            <div className="rs-quick__footer">
              <button
                type="button"
                className="rs-btn rs-btn--primary rs-btn--block"
                // swaps the sheet in place (one history entry)
                onClick={() => api.openChat(quickPet.id)}
              >
                대화하기
              </button>
            </div>
          ) : null
        }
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
        showClose={false}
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

      <WeatherSheet open={active === "weather"} onClose={close} />

      <SajuSheet
        open={active === "saju"}
        petId={saju.petId}
        tab={saju.tab}
        onTab={(tab) => {
          setSaju((s) => ({ ...s, tab }));
          // a tab switch replaces the sheet's own history entry, so Back still closes the sheet
          window.history.replaceState(
            window.history.state,
            "",
            withSheetQuery(window.location.href, { kind: "saju", petId: saju.petId, tab })
          );
        }}
        onClose={close}
      />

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
