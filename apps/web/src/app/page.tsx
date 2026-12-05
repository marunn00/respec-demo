"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { PetAvatar } from "@/components/shell/PetAvatar";

const NICKNAME_KEY = "respec.nickname";

/** Soft, blurred island behind onboarding (no WebGL on the very first screen: fast and battery friendly). */
function IslandBackdrop() {
  return (
    <div className="rs-backdrop" aria-hidden>
      <div className="rs-backdrop__sky" />
      <div className="rs-backdrop__sea" />
      <div className="rs-backdrop__island">
        <span className="rs-backdrop__hill" />
        <span className="rs-backdrop__tree t1" />
        <span className="rs-backdrop__tree t2" />
        <span className="rs-backdrop__tree t3" />
        <span className="rs-backdrop__house h1" />
        <span className="rs-backdrop__house h2" />
      </div>
      <div className="rs-backdrop__pets">
        <span className="p1">
          <PetAvatar species="spirit" size={56} tile={false} animate />
        </span>
        <span className="p2">
          <PetAvatar species="panda" size={52} tile={false} animate />
        </span>
      </div>
      <div className="rs-backdrop__veil" />
    </div>
  );
}

export default function EntryPage() {
  const router = useRouter();
  const [saved, setSaved] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(NICKNAME_KEY)?.trim() || null;
    } catch {
      stored = null;
    }
    if (stored && !params.has("switch")) {
      router.replace("/home");
      return;
    }
    setSaved(stored);
    setReady(true);
  }, [router]);

  return (
    <main className="rs-root rs-entry" data-time="day">
      <IslandBackdrop />
      <div className="rs-entry__column">
        <div className="rs-entry__brand">
          <span className="rs-entry__logo">re:spec</span>
        </div>
        {ready ? (
          <OnboardingFlow
            mode="first"
            savedNickname={saved}
            onContinueSaved={() => router.replace("/home")}
            onFinish={(nick, petId) => {
              try {
                window.localStorage.setItem(NICKNAME_KEY, nick);
              } catch {
                // ignore
              }
              router.replace(petId ? `/home?welcome=${petId}` : "/home");
            }}
          />
        ) : null}
      </div>
    </main>
  );
}
