"use client";

import React, { useEffect, useRef } from "react";
import type { ConfirmOptions } from "./sheetsContext";

/** L6 modal confirm. Focus lands on the safe choice; Escape cancels. */
export function ConfirmDialog({
  opts,
  onAnswer,
}: {
  opts: ConfirmOptions | null;
  onAnswer: (a: "confirm" | "alt" | "cancel") => void;
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!opts) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onAnswer("cancel");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opts, onAnswer]);
  if (!opts) return null;
  return (
    <div className="rs-scope rs-dialog-layer" role="presentation">
      <div className="rs-dialog-scrim" onClick={() => onAnswer("cancel")} />
      <div className="rs-dialog" role="alertdialog" aria-modal="true" aria-labelledby="rs-dialog-title">
        <h3 id="rs-dialog-title">{opts.title}</h3>
        {opts.body ? <p>{opts.body}</p> : null}
        <div className="rs-dialog__actions">
          <button
            type="button"
            className={`rs-btn ${opts.tone === "danger" ? "rs-btn--danger" : "rs-btn--primary"} rs-btn--block`}
            onClick={() => onAnswer("confirm")}
          >
            {opts.confirmLabel}
          </button>
          {opts.altLabel ? (
            <button type="button" className="rs-btn rs-btn--soft rs-btn--block" onClick={() => onAnswer("alt")}>
              {opts.altLabel}
            </button>
          ) : null}
          <button ref={cancelRef} type="button" className="rs-btn rs-btn--ghost rs-btn--block" onClick={() => onAnswer("cancel")}>
            {opts.cancelLabel ?? "취소"}
          </button>
        </div>
      </div>
    </div>
  );
}
