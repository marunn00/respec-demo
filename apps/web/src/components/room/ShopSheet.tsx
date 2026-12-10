"use client";

import { useVillageName } from "@/components/shell/AppSession";
import React from "react";
import type { ShopCategoryKey } from "@/lib/decor/types";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { openDecorStudio } from "@/components/decor/decorStore";
import { ShopScreen } from "@/components/shop/ShopScreen";

/** Native Sea-Glass shop sheet powered by the shared v4.1 ShopScreen component. */
export function ShopSheet({
  open,
  petId,
  initialCategory = "room_furniture",
  onClose,
}: {
  open: boolean;
  petId: number | null;
  initialCategory?: ShopCategoryKey;
  onClose: () => void;
}) {
  const village = useVillageName();
  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.92]} title={`${village} 상점`} ariaLabel="꾸미기 상점">
      {open ? (
        <ShopScreen
          mode="sheet"
          initialPetId={petId}
          initialCategory={initialCategory}
          onAfterPlaceNow={(targetPetId, scope, itemId) => {
            onClose();
            openDecorStudio({ petId: targetPetId, scope, initialItemId: itemId || null, returnTo: "shop" });
          }}
        />
      ) : null}
    </BottomSheet>
  );
}
