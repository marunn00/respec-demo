export interface CatalogItem {
  code: string;
  name: string;
  price: number;
  imageUrl: string;
  color: string;
  emoji: string;
  categoryName?: string;
}

export interface PlacedRoomItem {
  id: number;
  itemCode: string;
  x: number;
  y: number;
  isPlaced?: boolean;
}

export interface InventoryRoomItem {
  id: number;
  itemCode: string;
  x?: number | null;
  y?: number | null;
  isPlaced?: boolean;
}

export interface GuestbookEntry {
  id: number;
  authorName: string;
  message: string;
  createdAt: string;
}

export interface UserData {
  id?: number;
  nickname: string;
  points: number;
  petType?: string;
}

export interface RoomApiResponse {
  ok: boolean;
  user: UserData;
  placed: PlacedRoomItem[];
  inventory: InventoryRoomItem[];
  guestbook: GuestbookEntry[];
}
