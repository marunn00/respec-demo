"use client";

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

export type ToastTone = "default" | "success" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  tone?: ToastTone;
  action?: ToastAction;
  durationMs?: number;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  leaving: boolean;
}

interface ToastApi {
  show: (message: string, toneOrOpts?: ToastTone | ToastOptions) => void;
}

const ToastContext = createContext<ToastApi>({ show: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id));
    }, 240);
  }, []);

  const show = useCallback(
    (message: string, toneOrOpts: ToastTone | ToastOptions = "default") => {
      const opts: ToastOptions = typeof toneOrOpts === "string" ? { tone: toneOrOpts } : toneOrOpts;
      const tone = opts.tone ?? "default";
      const action = opts.action;
      const ttl = opts.durationMs ?? (action ? 4200 : 2400);

      seq.current += 1;
      const id = seq.current;
      setItems((prev) => [...prev.slice(-2), { id, message, tone, action, leaving: false }]);
      window.setTimeout(() => {
        dismiss(id);
      }, ttl);
    },
    [dismiss]
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="rs-scope rs-toast-stack" aria-live="polite" role="status">
        {items.map((t) => (
          <div key={t.id} className={`rs-toast rs-toast--${t.tone} ${t.leaving ? "is-leaving" : ""}`}>
            {t.tone === "success" ? <span className="rs-toast__dot" aria-hidden /> : null}
            <span>{t.message}</span>
            {t.action ? (
              <button
                type="button"
                className="rs-toast__action"
                onClick={() => {
                  const fn = t.action?.onClick;
                  dismiss(t.id);
                  fn?.();
                }}
              >
                {t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
