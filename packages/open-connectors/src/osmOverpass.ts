export interface NearbyPetPlace {
  id: number;
  name: string;
  kind: "veterinary" | "dog_park";
  latitude: number;
  longitude: number;
  phone?: string;
  openingHours?: string;
  mapUrl: string;
}

export interface NearbyPlacesResult {
  available: boolean;
  source: "osm-overpass" | "fallback";
  places: NearbyPetPlace[];
  fallbackSearchUrl: string;
  error?: string;
}

export function buildEmergencyVetMapUrl(latitude: number, longitude: number): string {
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent("동물병원")}#map=15/${latitude.toFixed(4)}/${longitude.toFixed(4)}`;
}

export async function queryNearbyPetPlaces(opts: {
  latitude: number;
  longitude: number;
  kind: "veterinary" | "dog_park";
  radiusMeters?: number;
  limit?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<NearbyPlacesResult> {
  const radius = Math.min(5000, Math.max(500, opts.radiusMeters ?? 2500));
  const limit = Math.min(10, Math.max(1, opts.limit ?? 5));
  const timeoutMs = opts.timeoutMs ?? 3000;
  const fetcher = opts.fetchImpl ?? fetch;
  const fallbackSearchUrl = buildEmergencyVetMapUrl(opts.latitude, opts.longitude);

  const tagFilter =
    opts.kind === "veterinary"
      ? `["amenity"="veterinary"]`
      : `["leisure"="dog_park"]`;
  const query = `[out:json][timeout:3];(node${tagFilter}(around:${radius},${opts.latitude},${opts.longitude});way${tagFilter}(around:${radius},${opts.latitude},${opts.longitude}););out center ${limit};`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetcher("https://overpass-api.de/api/interpreter", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (!res.ok) {
      throw new Error(`overpass_http_${res.status}`);
    }
    const json = (await res.json()) as {
      elements?: Array<{
        id: number;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }>;
    };

    const places: NearbyPetPlace[] = [];
    for (const el of json.elements ?? []) {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (typeof lat !== "number" || typeof lon !== "number") continue;
      const name =
        el.tags?.["name:ko"] ??
        el.tags?.name ??
        (opts.kind === "veterinary" ? "주변 동물병원" : "주변 반려견 놀이터");
      places.push({
        id: el.id,
        name,
        kind: opts.kind,
        latitude: lat,
        longitude: lon,
        phone: el.tags?.phone ?? el.tags?.["contact:phone"],
        openingHours: el.tags?.opening_hours,
        mapUrl: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`,
      });
    }

    return {
      available: true,
      source: "osm-overpass",
      places: places.slice(0, limit),
      fallbackSearchUrl,
    };
  } catch (err) {
    return {
      available: false,
      source: "fallback",
      places: [],
      fallbackSearchUrl,
      error: err instanceof Error ? err.message : "overpass_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
