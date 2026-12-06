/**
 * Client fetch wrappers for `GET` and `PATCH /api/pets/[id]/house-decor`.
 */
import type { HouseDecorDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import type { YardRotation } from "./yardModel";

export class YardApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = "YardApiError";
    this.status = status;
    this.code = code;
  }
}

async function readApiJson<T>(res: Response): Promise<T> {
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new YardApiError(res.status, res.ok ? "invalid_json" : `http_${res.status}`);
  }
  if (!res.ok || data?.ok === false) {
    const code = typeof data?.error === "string" && data.error ? data.error : `http_${res.status}`;
    throw new YardApiError(res.status, code);
  }
  return data as T;
}

export async function fetchHouseDecor(
  nickname: string,
  petId: number,
  signal?: AbortSignal
): Promise<HouseDecorDto> {
  let res: Response;
  try {
    res = await fetch(`/api/pets/${petId}/house-decor?nickname=${encodeURIComponent(nickname)}`, {
      cache: "no-store",
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new YardApiError(0, "network_error");
  }
  const data = await readApiJson<{ ok: true; petId: number; houseDecor: HouseDecorDto }>(res);
  return data.houseDecor;
}

export async function saveHouseDecor(
  nickname: string,
  petId: number,
  payload: {
    skinId?: string;
    yard?: Array<{ itemId: string; x: number; z: number; rotation: YardRotation }>;
  }
): Promise<{ petId: number; houseDecor: HouseDecorDto; pet?: PetSummary }> {
  let res: Response;
  try {
    res = await fetch(`/api/pets/${petId}/house-decor`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        nickname,
        ...payload,
      }),
    });
  } catch {
    throw new YardApiError(0, "network_error");
  }
  return readApiJson<{ petId: number; houseDecor: HouseDecorDto; pet?: PetSummary }>(res);
}
