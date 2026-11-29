"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createPet,
  formatApiError,
  getUserMe,
  sendPetChat,
  togglePetDesktop,
  triggerProactiveGreeting,
} from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import type {
  PetCategory,
  PetTrack,
  SpeciesId,
  TimePeriod,
  UserEvent,
} from "@/lib/types";
import type { TodaySummary, UserSummary } from "@/lib/users";
import type { VfxKind } from "@/scene/petBillboard";
import { useSseSync } from "./useSseSync";

export type PanelKey = "goal" | "life" | "evolution" | "shop" | "friends";

export interface SpeechBubbleState {
  petId: number;
  petName: string;
  text: string;
  factBadge: string | null;
  isThinking: boolean;
  isProactive: boolean;
  seq: number;
}

export interface SafetyModalState {
  open: boolean;
  kind: "crisis" | "eating_disorder";
  message: string;
}

export interface VfxTriggerEvent {
  petId: number;
  kind: VfxKind;
  seq: number;
}

export function useGameState(nickname: string | null) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [pets, setPets] = useState<PetSummary[]>([]);
  const [todaySummary, setTodaySummary] = useState<TodaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [sceneMode, setSceneMode] = useState<"hub" | "room">("hub");
  const [activePetId, setActivePetId] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<PanelKey | null>(null);
  const [editMode, setEditMode] = useState(false);

  const [bubble, setBubble] = useState<SpeechBubbleState | null>(null);
  const [submittingChat, setSubmittingChat] = useState(false);
  const [safetyModal, setSafetyModal] = useState<SafetyModalState | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [vfxEvent, setVfxEvent] = useState<VfxTriggerEvent | null>(null);
  const [hasDesktopBridge, setHasDesktopBridge] = useState(false);

  const seqRef = useRef(1);
  const initialEmptyHandledRef = useRef(false);

  useEffect(() => {
    setHasDesktopBridge(
      typeof window !== "undefined" && Boolean(window.respecDesktop)
    );
  }, []);

  const triggerVfx = useCallback((petId: number, kind: VfxKind) => {
    seqRef.current += 1;
    setVfxEvent({ petId, kind, seq: seqRef.current });
  }, []);

  const showBubble = useCallback(
    (next: Omit<SpeechBubbleState, "seq">) => {
      seqRef.current += 1;
      setBubble({ ...next, seq: seqRef.current });
    },
    []
  );

  const dismissBubble = useCallback(() => {
    setBubble(null);
  }, []);

  const refresh = useCallback(
    async (silent = false) => {
      if (!nickname) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const res = await getUserMe(nickname);
        setUser(res.user);
        setPets(res.pets);
        setTodaySummary(res.todaySummary);
        setErrorBanner(null);

        setActivePetId((prev) => {
          if (prev !== null && res.pets.some((p) => p.id === prev)) {
            return prev;
          }
          if (
            res.user.activePetId !== null &&
            res.pets.some((p) => p.id === res.user.activePetId)
          ) {
            return res.user.activePetId;
          }
          return res.pets[0]?.id ?? null;
        });

        if (res.pets.length === 0 && !initialEmptyHandledRef.current) {
          initialEmptyHandledRef.current = true;
          setCreateModalOpen(true);
        }
      } catch (err) {
        setErrorBanner(formatApiError(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [nickname]
  );

  useEffect(() => {
    initialEmptyHandledRef.current = false;
    void refresh(false);
  }, [refresh]);

  const activePet = useMemo(
    () => pets.find((p) => p.id === activePetId) ?? pets[0] ?? null,
    [pets, activePetId]
  );

  const desktopActivePetId = useMemo(
    () => pets.find((p) => p.isOnDesktop)?.id ?? null,
    [pets]
  );

  const handleSseEvent = useCallback(
    (event: UserEvent) => {
      if (event.type === "proactive_message" && event.petId) {
        const content =
          typeof event.payload?.content === "string"
            ? event.payload.content
            : "";
        if (content) {
          const targetPet = pets.find((p) => p.id === event.petId);
          showBubble({
            petId: event.petId,
            petName: targetPet?.name ?? "AI 펫",
            text: content,
            factBadge: null,
            isThinking: false,
            isProactive: true,
          });
        }
        void refresh(true);
        return;
      }

      if (event.type === "pet_evolved" && event.petId) {
        triggerVfx(event.petId, "evolve");
      } else if (event.type === "task_completed" && event.petId) {
        triggerVfx(event.petId, "celebrate");
      }

      if (
        event.type === "task_completed" ||
        event.type === "pet_evolved" ||
        event.type === "pet_updated" ||
        event.type === "room_updated" ||
        event.type === "desktop_toggled"
      ) {
        void refresh(true);
      }
    },
    [pets, refresh, showBubble, triggerVfx]
  );

  const { connected: sseConnected } = useSseSync(nickname, handleSseEvent);

  const enterHub = useCallback(() => {
    setSceneMode("hub");
    setEditMode(false);
  }, []);

  const enterPetRoom = useCallback((petId: number) => {
    setActivePetId(petId);
    setSceneMode("room");
  }, []);

  const selectPet = useCallback(
    (petId: number) => {
      setActivePetId(petId);
      if (sceneMode === "hub") {
        setSceneMode("room");
      }
    },
    [sceneMode]
  );

  const sendChat = useCallback(
    async (rawMessage: string) => {
      if (!nickname || !activePet) return false;
      const message = rawMessage.trim();
      if (!message) return false;

      setSubmittingChat(true);
      setErrorBanner(null);
      showBubble({
        petId: activePet.id,
        petName: activePet.name,
        text: "",
        factBadge: null,
        isThinking: true,
        isProactive: false,
      });

      try {
        const res = await sendPetChat(nickname, activePet.id, message);
        if (res.safetyBlocked) {
          dismissBubble();
          setSafetyModal({
            open: true,
            kind: res.safetyKind ?? "crisis",
            message: res.reply,
          });
          return true;
        }

        showBubble({
          petId: activePet.id,
          petName: activePet.name,
          text: res.reply,
          factBadge: res.factBadge,
          isThinking: false,
          isProactive: false,
        });

        if (res.intent === "complete_task" || res.factBadge) {
          triggerVfx(activePet.id, "celebrate");
        }

        void refresh(true);
        return true;
      } catch (err) {
        dismissBubble();
        setErrorBanner(formatApiError(err));
        return false;
      } finally {
        setSubmittingChat(false);
      }
    },
    [nickname, activePet, dismissBubble, refresh, showBubble, triggerVfx]
  );

  const triggerProactive = useCallback(
    async (period: TimePeriod) => {
      if (!nickname || !activePet) return;

      setErrorBanner(null);
      showBubble({
        petId: activePet.id,
        petName: activePet.name,
        text: "",
        factBadge: null,
        isThinking: true,
        isProactive: true,
      });

      try {
        const res = await triggerProactiveGreeting(nickname, activePet.id, {
          period,
          force: true,
        });
        if (res.reply) {
          showBubble({
            petId: activePet.id,
            petName: activePet.name,
            text: res.reply,
            factBadge: null,
            isThinking: false,
            isProactive: true,
          });
        } else {
          dismissBubble();
        }
        void refresh(true);
      } catch (err) {
        dismissBubble();
        setErrorBanner(formatApiError(err));
      }
    },
    [nickname, activePet, dismissBubble, refresh, showBubble]
  );

  const adoptPet = useCallback(
    async (input: {
      track: PetTrack;
      category: PetCategory;
      name: string;
      species: SpeciesId;
      goalTitle?: string;
    }) => {
      if (!nickname) return null;
      const res = await createPet(nickname, input);
      await refresh(true);
      setActivePetId(res.pet.id);
      setSceneMode("room");
      setCreateModalOpen(false);
      showBubble({
        petId: res.pet.id,
        petName: res.pet.name,
        text: `안녕! 난 ${res.pet.name}이야. 오늘부터 함께 한 걸음씩 나아가자!`,
        factBadge: "새 가족 입양",
        isThinking: false,
        isProactive: false,
      });
      return res.pet;
    },
    [nickname, refresh, showBubble]
  );

  const toggleDesktop = useCallback(
    async (petId: number) => {
      if (!nickname) return;
      const target = pets.find((p) => p.id === petId);
      if (!target) return;

      const nextOnDesktop = !target.isOnDesktop;
      try {
        if (typeof window !== "undefined" && window.respecDesktop) {
          if (nextOnDesktop) {
            await window.respecDesktop.popOutPet(nickname, petId);
          } else {
            await window.respecDesktop.recallPet();
          }
        }
        await togglePetDesktop(nickname, petId, nextOnDesktop);
        await refresh(true);
      } catch (err) {
        setErrorBanner(formatApiError(err));
      }
    },
    [nickname, pets, refresh]
  );

  const clearErrorBanner = useCallback(() => setErrorBanner(null), []);
  const closeSafetyModal = useCallback(() => setSafetyModal(null), []);

  return {
    user,
    pets,
    todaySummary,
    loading,
    errorBanner,
    clearErrorBanner,
    setErrorBanner,
    sceneMode,
    setSceneMode,
    activePetId,
    setActivePetId,
    activePet,
    activePanel,
    setActivePanel,
    editMode,
    setEditMode,
    bubble,
    showBubble,
    dismissBubble,
    submittingChat,
    safetyModal,
    closeSafetyModal,
    createModalOpen,
    setCreateModalOpen,
    vfxEvent,
    triggerVfx,
    hasDesktopBridge,
    desktopActivePetId,
    sseConnected,
    refresh,
    enterHub,
    enterPetRoom,
    selectPet,
    sendChat,
    triggerProactive,
    adoptPet,
    toggleDesktop,
  };
}
