/**
 * Pixel density of the 3D pixel-art pipeline, in render-target pixels per world unit.
 * One sprite pixel — and, for voxel pets (W6 PetVoxelActor), one voxel — must equal one
 * RT pixel, so pet geometry should be sized with `worldUnitsPerPixel(density)`.
 *
 *  village: 32 RT px per tile (1 tile = 1 world unit); textures painted at 16 px and Scale2x'd
 *  room:    32 RT px per world unit (room grid tile = 1 unit)
 */
export const VILLAGE_DENSITY = 32;
export const ROOM_DENSITY = 32;

/** World size of one RT pixel (= one sprite pixel = one voxel edge). */
export function worldUnitsPerPixel(density: number): number {
  return 1 / density;
}
