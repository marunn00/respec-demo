"use client";

import React from "react";
import { CollectionSheet } from "./CollectionSheet";
import { GiftClaimSheet } from "./GiftClaimSheet";

/** Mounts v4 Gift & Collection sheets inside AppShell (avoids modifying fe1c-owned SheetsHost.tsx). */
export function GameSheetsOverlay() {
  return (
    <>
      <GiftClaimSheet />
      <CollectionSheet />
    </>
  );
}
