"use client";

import React, { useReducer, useState } from "react";
import { ApiClientError, createPet, enterUser, formatApiError, saveMealProfile } from "@/lib/apiClient";
import { BirthStep, AgeBlocked } from "./BirthStep";
import { HouseBuildIntro } from "./HouseBuildIntro";
import { MealProfileStep } from "./MealProfileStep";
import { NameStep } from "./NameStep";
import { NameYourPet } from "./NameYourPet";
import { PickTypeStep } from "./PickTypeStep";
import { SpeciesCarousel } from "./SpeciesCarousel";
import {
  initialOnboarding,
  isMealMinorOnboarding,
  mealProfilePayload,
  onboardingReducer,
  validateBirthYear,
  isUnderMinAge,
} from "./onboardingMachine";

const NICKNAME_KEY = "respec.nickname";

export function OnboardingFlow({
  mode,
  nickname: knownNickname,
  user,
  savedNickname,
  onContinueSaved,
  onExit,
  onFinish,
}: {
  mode: "first" | "adopt";
  nickname?: string;
  user?: { birthYear: number; birthDate: string | null };
  savedNickname?: string | null;
  onContinueSaved?: () => void;
  /** Back from the first adoption step (adopt mode). */
  onExit?: () => void;
  onFinish: (nickname: string, petId: number | null) => void;
}) {
  const [state, dispatch] = useReducer(
    onboardingReducer,
    undefined,
    () => initialOnboarding(mode === "adopt" ? "type" : "name", user)
  );
  const [busy, setBusy] = useState(false);
  const nickname = knownNickname ?? state.nickname;
  const first = mode === "first";
  // progress: name, birth, type/species, name pet
  const prog = (i: number) => (first ? i : undefined);

  const submitBirth = async () => {
    const now = new Date();
    const err = validateBirthYear(state.birthYear, now);
    dispatch({ type: "submitBirth", now });
    if (err || isUnderMinAge(Number(state.birthYear), now)) return;
    if (state.birthDate && !state.birthDate.startsWith(state.birthYear.trim())) return;
    setBusy(true);
    try {
      const res = await enterUser({
        nickname: state.nickname.trim(),
        birthYear: Number(state.birthYear),
        // undefined (not null) when skipped, so a returning user's saved birth info is kept
        birthDate: state.birthDate || undefined,
        birthHour: state.birthHour === "" ? undefined : Number(state.birthHour),
        birthMinute: state.birthHour === "" ? undefined : 0,
      });
      try {
        window.localStorage.setItem(NICKNAME_KEY, res.user.nickname);
      } catch {
        // ignore
      }
      dispatch({ type: "entered", birthYear: res.user.birthYear, birthDate: res.user.birthDate, hasPets: res.pets.length > 0 });
      if (res.pets.length > 0) onFinish(res.user.nickname, null);
    } catch (err) {
      dispatch({
        type: "serverError",
        code: err instanceof ApiClientError ? err.code : "network_error",
        message: formatApiError(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const adopt = async () => {
    dispatch({ type: "submitPetName" });
    const name = state.petName.trim();
    if (!name || !state.type || !state.species) return;
    setBusy(true);
    try {
      const res = await createPet(nickname, {
        track: state.type === "saju" ? "life" : "goal",
        category: state.type,
        name,
        species: state.species,
      });
      dispatch({ type: "petCreated", petId: res.pet.id });
    } catch (err) {
      dispatch({ type: "serverError", code: err instanceof ApiClientError ? err.code : "", message: formatApiError(err) });
    } finally {
      setBusy(false);
    }
  };

  const saveMeal = async () => {
    const payload = mealProfilePayload(state, new Date());
    if ("error" in payload) {
      dispatch({ type: "serverError", code: "invalid_meal_profile", message: payload.error });
      return;
    }
    if (!state.createdPetId) return;
    setBusy(true);
    try {
      await saveMealProfile(nickname, state.createdPetId, payload);
      dispatch({ type: "mealSaved" });
    } catch (err) {
      dispatch({ type: "serverError", code: "", message: formatApiError(err) });
    } finally {
      setBusy(false);
    }
  };

  let content: React.ReactNode = null;
  switch (state.step) {
    case "name":
      content = (
        <NameStep
          value={state.nickname}
          error={state.error}
          onChange={(v) => dispatch({ type: "set", field: "nickname", value: v })}
          onSubmit={() => dispatch({ type: "submitName" })}
          savedNickname={savedNickname}
          onContinueSaved={onContinueSaved}
        />
      );
      break;
    case "birth":
      content = (
        <BirthStep
          nickname={state.nickname}
          birthYear={state.birthYear}
          birthDate={state.birthDate}
          birthHour={state.birthHour}
          error={state.error}
          busy={busy}
          onChange={(field, value) => dispatch({ type: "set", field, value })}
          onSubmit={() => void submitBirth()}
          onBack={() => dispatch({ type: "back" })}
        />
      );
      break;
    case "age_blocked":
      content = <AgeBlocked onBack={() => dispatch({ type: "back" })} />;
      break;
    case "type":
      content = (
        <PickTypeStep
          onPick={(t) => dispatch({ type: "pickType", adopt: t })}
          onBack={first ? undefined : onExit}
          progressIndex={prog(2)}
        />
      );
      break;
    case "species":
      content = state.type ? (
        <SpeciesCarousel
          type={state.type}
          onPick={(s) => dispatch({ type: "pickSpecies", species: s })}
          onBack={() => dispatch({ type: "back" })}
          progressIndex={prog(2)}
        />
      ) : null;
      break;
    case "petName":
      content =
        state.type && state.species ? (
          <NameYourPet
            type={state.type}
            species={state.species}
            value={state.petName}
            error={state.error}
            busy={busy}
            onChange={(v) => dispatch({ type: "set", field: "petName", value: v })}
            onSubmit={() => void adopt()}
            onBack={() => dispatch({ type: "back" })}
            progressIndex={prog(3)}
          />
        ) : null;
      break;
    case "mealProfile":
      content = (
        <MealProfileStep
          petName={state.petName}
          value={state.meal}
          minor={isMealMinorOnboarding(state, new Date())}
          error={state.error}
          busy={busy}
          onChange={(patch) => dispatch({ type: "setMeal", patch })}
          onSubmit={() => void saveMeal()}
        />
      );
      break;
    case "build":
    case "done":
      content =
        state.type && state.species ? (
          <HouseBuildIntro
            type={state.type}
            species={state.species}
            petName={state.petName}
            onDone={() => onFinish(nickname, state.createdPetId)}
          />
        ) : null;
      break;
  }

  return (
    <div className="rs-flow" key={state.step}>
      {content}
    </div>
  );
}
