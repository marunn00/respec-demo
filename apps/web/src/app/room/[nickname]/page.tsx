"use client";

import React, { useState, useEffect, useCallback, use } from "react";
import { Header } from "@/components/Header";
import { TabBar, TabType } from "@/components/TabBar";
import { RoomGrid } from "@/components/RoomGrid";
import { Inventory } from "@/components/Inventory";
import { ShopTab } from "@/components/ShopTab";
import { FriendsTab } from "@/components/FriendsTab";
import { PlacedRoomItem, InventoryRoomItem, GuestbookEntry, UserData, RoomApiResponse } from "@/components/types";
import { MOCK_USERS, CATALOG } from "@/components/mockData";

export default function RoomPage({
  params,
}: {
  params: Promise<{ nickname: string }>;
}) {
  const resolvedParams = use(params);
  const nickname = decodeURIComponent(resolvedParams.nickname || "demo");

  const [activeTab, setActiveTab] = useState<TabType>("room");
  const [selectedFriend, setSelectedFriend] = useState<string>("jisu");
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<InventoryRoomItem | null>(null);

  // User Room Data
  const [userData, setUserData] = useState<UserData>(() => {
    const mock = MOCK_USERS[nickname]?.user;
    return (
      mock || {
        nickname,
        points: 100,
        petType: "study",
      }
    );
  });
  const [placedItems, setPlacedItems] = useState<PlacedRoomItem[]>(() => {
    return MOCK_USERS[nickname]?.placed || [];
  });
  const [inventoryItems, setInventoryItems] = useState<InventoryRoomItem[]>(() => {
    return (
      MOCK_USERS[nickname]?.inventory || [
        { id: 101, itemCode: "lamp" },
        { id: 102, itemCode: "plant" },
      ]
    );
  });
  const [myGuestbook, setMyGuestbook] = useState<GuestbookEntry[]>(() => {
    return MOCK_USERS[nickname]?.guestbook || [];
  });

  // Friends Cache / State
  const [friendsData, setFriendsData] = useState<Record<string, RoomApiResponse>>({
    jisu: MOCK_USERS.jisu,
    hyunwoo: MOCK_USERS.hyunwoo,
  });

  // Notice / Toast message
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const showNotice = (text: string) => {
    setActionNotice(text);
    setTimeout(() => {
      setActionNotice(null);
    }, 2500);
  };

  // Fetch / Poll Room Data
  const fetchRoomData = useCallback(
    async (targetNick: string): Promise<RoomApiResponse | null> => {
      try {
        const res = await fetch(`/api/room/${encodeURIComponent(targetNick)}`, {
          cache: "no-store",
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data && data.ok) {
          return data as RoomApiResponse;
        }
        return null;
      } catch {
        return null;
      }
    },
    []
  );

  // 3-second Polling effect
  useEffect(() => {
    let isMounted = true;

    const poll = async () => {
      // 1. Poll my room
      const myResult = await fetchRoomData(nickname);
      if (myResult && isMounted) {
        if (myResult.user) setUserData(myResult.user);
        if (Array.isArray(myResult.placed)) setPlacedItems(myResult.placed);
        if (Array.isArray(myResult.inventory)) setInventoryItems(myResult.inventory);
        if (Array.isArray(myResult.guestbook)) setMyGuestbook(myResult.guestbook);
      }

      // 2. If in friends tab, poll current friend's room
      if (activeTab === "friends" && selectedFriend) {
        const friendResult = await fetchRoomData(selectedFriend);
        if (friendResult && isMounted) {
          setFriendsData((prev) => ({
            ...prev,
            [selectedFriend]: friendResult,
          }));
        }
      }
    };

    poll();
    const interval = setInterval(poll, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [nickname, activeTab, selectedFriend, fetchRoomData]);

  // Handle Placing an Item
  const handlePlaceItem = async (item: InventoryRoomItem, x: number, y: number) => {
    // Check if cell is already occupied
    const occupied = placedItems.some((p) => p.x === x && p.y === y);
    if (occupied) {
      showNotice("⚠️ 이미 가구가 배치된 칸입니다.");
      return;
    }

    try {
      const res = await fetch("/api/room/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomItemId: item.id,
          x,
          y,
          isPlaced: true,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        // Real API success
      }
    } catch {
      // Offline / API mock fallback
    }

    // Optimistic UI update
    setInventoryItems((prev) => prev.filter((i) => i.id !== item.id));
    setPlacedItems((prev) => [
      ...prev,
      {
        id: item.id,
        itemCode: item.itemCode,
        x,
        y,
        isPlaced: true,
      },
    ]);
    setSelectedInventoryItem(null);
    showNotice("✨ 가구가 방에 배치되었습니다!");
  };

  // Handle Unplacing an Item (Retrieve to inventory)
  const handleUnplaceItem = async (item: PlacedRoomItem) => {
    try {
      const res = await fetch("/api/room/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomItemId: item.id,
          x: null,
          y: null,
          isPlaced: false,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        // Real API success
      }
    } catch {
      // Offline / API mock fallback
    }

    // Optimistic UI update
    setPlacedItems((prev) => prev.filter((p) => p.id !== item.id));
    setInventoryItems((prev) => [
      ...prev,
      {
        id: item.id,
        itemCode: item.itemCode,
        x: null,
        y: null,
        isPlaced: false,
      },
    ]);
    showNotice("📦 가구를 보관함으로 회수했습니다.");
  };

  // Handle Shop Purchase
  const handleBuy = async (itemCode: string): Promise<{ success: boolean; message?: string }> => {
    const catalogItem = CATALOG.find((c) => c.code === itemCode);
    const price = catalogItem?.price ?? 100;

    if (userData.points < price) {
      return { success: false, message: "포인트가 부족합니다." };
    }

    try {
      const res = await fetch("/api/shop/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          itemCode,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.ok) {
        setUserData((prev) => ({
          ...prev,
          points: typeof data.points === "number" ? data.points : prev.points - price,
        }));
        setInventoryItems((prev) => [
          ...prev,
          {
            id: Date.now(),
            itemCode,
            isPlaced: false,
          },
        ]);
        return { success: true };
      } else if (res.status === 400 || (data && !data.ok)) {
        return { success: false, message: data?.error || "포인트가 부족합니다." };
      }
    } catch {
      // API not available yet: mock fallback
    }

    // Fallback purchase execution
    setUserData((prev) => ({
      ...prev,
      points: prev.points - price,
    }));
    setInventoryItems((prev) => [
      ...prev,
      {
        id: Date.now(),
        itemCode,
        isPlaced: false,
      },
    ]);
    return { success: true };
  };

  // Handle Guestbook Addition
  const handleAddGuestbook = async (
    message: string
  ): Promise<{ success: boolean; message?: string }> => {
    const newEntry: GuestbookEntry = {
      id: Date.now(),
      authorName: nickname,
      message,
      createdAt: new Date().toISOString(),
    };

    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerNickname: selectedFriend,
          authorName: nickname,
          message,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.guestbook)) {
        setFriendsData((prev) => ({
          ...prev,
          [selectedFriend]: {
            ...prev[selectedFriend],
            guestbook: data.guestbook,
          },
        }));
        showNotice("📝 방명록이 등록되었습니다!");
        return { success: true };
      }
    } catch {
      // Fallback
    }

    // Optimistic fallback update: Prepend to top
    setFriendsData((prev) => {
      const currentFriendData = prev[selectedFriend] || {
        ok: true,
        user: { nickname: selectedFriend, points: 0 },
        placed: [],
        inventory: [],
        guestbook: [],
      };

      return {
        ...prev,
        [selectedFriend]: {
          ...currentFriendData,
          guestbook: [newEntry, ...(currentFriendData.guestbook || [])],
        },
      };
    });

    showNotice("📝 방명록이 등록되었습니다!");
    return { success: true };
  };

  const currentFriendData = friendsData[selectedFriend] || MOCK_USERS[selectedFriend] || {
    ok: true,
    user: { nickname: selectedFriend, points: 0 },
    placed: [],
    inventory: [],
    guestbook: [],
  };

  return (
    <div className="mobile-container">
      {/* Top Header */}
      <Header
        nickname={nickname}
        points={userData.points}
        activeTab={activeTab}
        viewingFriend={activeTab === "friends" ? selectedFriend : null}
        onBackToMyRoom={() => setActiveTab("room")}
      />

      {/* Floating Action Notice Toast */}
      {actionNotice && (
        <div
          style={{
            position: "fixed",
            top: 64,
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "#1e293b",
            color: "#ffffff",
            padding: "8px 16px",
            borderRadius: 20,
            fontSize: 12,
            fontWeight: 600,
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            zIndex: 90,
            animation: "fadeIn 0.2s ease-out",
            whiteSpace: "nowrap",
          }}
        >
          {actionNotice}
        </div>
      )}

      {/* Main Content Body */}
      <main
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          position: "relative",
          overflowY: "auto",
        }}
      >
        {activeTab === "room" && (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            {/* Title / Info Bar */}
            <div
              style={{
                padding: "10px 16px 4px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div>
                <h1 style={{ fontSize: 16, fontWeight: 800, color: "#1e293b" }}>
                  {nickname}님의 마이룸 🏠
                </h1>
                <p style={{ fontSize: 11, color: "#64748b" }}>
                  배치된 가구 {placedItems.length}개 / 64칸 · 방명록 {myGuestbook.length}개
                </p>
              </div>

              {selectedInventoryItem && (
                <div
                  style={{
                    backgroundColor: "#eef2ff",
                    border: "1px solid #c7d2fe",
                    padding: "4px 8px",
                    borderRadius: 8,
                    fontSize: 11,
                    color: "#4338ca",
                    fontWeight: 700,
                  }}
                >
                  선택됨: {selectedInventoryItem.itemCode}
                </div>
              )}
            </div>

            {/* 8x8 Grid */}
            <RoomGrid
              placedItems={placedItems}
              selectedInventoryItem={selectedInventoryItem}
              onPlace={handlePlaceItem}
              onUnplace={handleUnplaceItem}
              readOnly={false}
            />

            {/* Bottom Horizontal Inventory */}
            <Inventory
              inventory={inventoryItems}
              selectedItem={selectedInventoryItem}
              onSelectItem={setSelectedInventoryItem}
              onGoToShop={() => setActiveTab("shop")}
            />
          </div>
        )}

        {activeTab === "shop" && (
          <ShopTab userPoints={userData.points} onBuy={handleBuy} />
        )}

        {activeTab === "friends" && (
          <FriendsTab
            myNickname={nickname}
            selectedFriend={selectedFriend}
            onSelectFriend={setSelectedFriend}
            placedItems={currentFriendData.placed || []}
            guestbook={currentFriendData.guestbook || []}
            onAddGuestbook={handleAddGuestbook}
          />
        )}
      </main>

      {/* Bottom 3 Tabs Navigation Bar */}
      <TabBar activeTab={activeTab} onChangeTab={setActiveTab} />
    </div>
  );
}
