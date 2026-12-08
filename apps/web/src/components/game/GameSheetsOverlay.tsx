"use client";

import React from "react";
import { ClashSheet } from "./ClashSheet";
import { CollectionSheet } from "./CollectionSheet";
import { GiftClaimSheet } from "./GiftClaimSheet";

/** Mounts v4 Gift, Collection & 별숲 한판 sheets inside AppShell. */
export function GameSheetsOverlay() {
  return (
    <>
      <GiftClaimSheet />
      <CollectionSheet />
      <ClashSheet />
    </>
  );
}
