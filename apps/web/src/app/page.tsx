"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { getVillageEngine } from "@/components/home/getVillageEngine";
import { resolveTimeThemeForDate } from "@/components/home/homeModel";
import { getDevClock } from "@/lib/apiClient";
import { isStandalone } from "@/lib/pwa/installPrompt";

const NICKNAME_KEY = "respec.nickname";

/** The real island (empty lots only), blurred 8px behind the welcome card (UX §3 0s). */
function VillageBackdrop({ clockIso }: { clockIso: string | null }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const apiRef = useRef<ReturnType<typeof getVillageEngine> | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let api: ReturnType<typeof getVillageEngine> | null = null;
    try {
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      api = getVillageEngine(canvas, { reducedMotion });
      apiRef.current = api;
      api.setVillagePets([]);
      if (clockIso) api.setClockTime?.(clockIso);
    } catch {
      return;
    }
    const t = window.setTimeout(() => setShown(true), 200);
    return () => {
      window.clearTimeout(t);
      apiRef.current = null;
      api?.dispose();
    };
  }, []);

  useEffect(() => {
    apiRef.current?.setClockTime?.(clockIso);
  }, [clockIso]);

  return (
    <div className={`rs-backdrop ${shown ? "is-shown" : ""}`} aria-hidden>
      <div className="rs-backdrop__sky" />
      <canvas ref={ref} className="rs-backdrop__canvas" />
      <div className="rs-backdrop__veil" />
    </div>
  );
}

export default function EntryPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [resume, setResume] = useState(false);
  const [demo, setDemo] = useState(false);
  const [timeTheme, setTimeTheme] = useState<"day" | "night">(() => resolveTimeThemeForDate(new Date()));
  const [clockIso, setClockIso] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDevClock()
      .then((clk) => {
        if (cancelled || !clk?.at) return;
        const parsed = new Date(clk.at);
        if (!Number.isNaN(parsed.getTime())) {
          setTimeTheme(resolveTimeThemeForDate(parsed));
          setClockIso(clk.overridden ? clk.at : null);
        }
      })
      .catch(() => {
        /* fallback to client KST */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const color = timeTheme === "night" ? "#0b1626" : "#eef3f1";
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", color));
  }, [timeTheme]);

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
    // iOS keeps the home-screen app's storage apart from Safari: ask only for the name to continue.
    setResume(isStandalone());
    setDemo(params.get("demo") === "1");
    setReady(true);
  }, [router]);

  return (
    <main className="rs-root rs-entry" data-time={timeTheme}>
      <VillageBackdrop clockIso={clockIso} />
      <div className="rs-entry__column">
        <div className="rs-entry__brand">
          <span className="rs-entry__logo">re:spec</span>
        </div>
        {ready ? (
          <OnboardingFlow
            mode="first"
            resume={resume}
            demoLink={
              demo ? (
                <button
                  type="button"
                  className="rs-btn rs-btn--ghost rs-btn--block"
                  onClick={() => {
                    try {
                      window.localStorage.setItem(NICKNAME_KEY, "demo");
                    } catch {
                      // ignore
                    }
                    router.replace("/home");
                  }}
                >
                  데모 계정으로 둘러보기
                </button>
              ) : null
            }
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
