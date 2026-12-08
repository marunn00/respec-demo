"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { openDecorStudio } from "@/components/decor/decorStore";
import { ShopScreen } from "@/components/shop/ShopScreen";

export default function ShopPage() {
  const router = useRouter();

  return (
    <div className="rs-scroll">
      <ShopScreen
        mode="page"
        onBack={() => router.push("/home")}
        onAfterPlaceNow={(petId, scope, itemId) => {
          openDecorStudio({ petId, scope, initialItemId: itemId || null });
          router.push("/home");
        }}
      />
    </div>
  );
}
