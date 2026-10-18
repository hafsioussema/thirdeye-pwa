export interface StandPositionInput {
  id?: string;
  name?: string;
  floorSpot: { x: number; y: number };
  surfaceArea: number;
}

export interface StandFitsOptions {
  roomWidth?: number;
  roomDepth?: number;
  minDistance?: number;
}

export type StandFitsResult =
  | { ok: true }
  | { ok: false; reason: 'OUT_OF_BOUNDS' | 'OVERLAP' | 'TOO_CLOSE'; message: string };

export const DEFAULT_ROOM_WIDTH = 32;
export const DEFAULT_ROOM_DEPTH = 22;
export const DEFAULT_ROOM_HEIGHT = 5.5;
export const DEFAULT_MIN_DISTANCE = 0.5; // meters between stands

export function getStandDimensions(surfaceArea: number): { width: number; depth: number } {
  const safeArea = Math.max(0.5, surfaceArea);
  const width = Math.min(4.5, Math.max(2.4, Math.sqrt(safeArea) * 1.05));
  const depth = Math.min(3.5, Math.max(1.8, safeArea / width));
  return { width, depth };
}

export function spotToWorld(
  spot: { x: number; y: number },
  roomWidth = DEFAULT_ROOM_WIDTH,
  roomDepth = DEFAULT_ROOM_DEPTH,
): { x: number; z: number } {
  const x = (spot.x - 0.5) * (roomWidth - 6);
  const z = (spot.y - 0.5) * (roomDepth - 6);
  return { x, z };
}

export function worldToSpot(
  x: number,
  z: number,
  roomWidth = DEFAULT_ROOM_WIDTH,
  roomDepth = DEFAULT_ROOM_DEPTH,
): { x: number; y: number } {
  const normX = Math.min(0.95, Math.max(0.05, x / (roomWidth - 6) + 0.5));
  const normY = Math.min(0.95, Math.max(0.05, z / (roomDepth - 6) + 0.5));
  return { x: normX, y: normY };
}

/**
 * Validates that a stand fits within room boundaries and does not overlap
 * or violate clearance distance with any existing stands.
 */
export function standFitsAndFree(
  candidate: StandPositionInput,
  existingStands: StandPositionInput[],
  options?: StandFitsOptions,
): StandFitsResult {
  const roomWidth = options?.roomWidth ?? DEFAULT_ROOM_WIDTH;
  const roomDepth = options?.roomDepth ?? DEFAULT_ROOM_DEPTH;
  const minDistance = options?.minDistance ?? DEFAULT_MIN_DISTANCE;

  // Normalized bounds check
  if (
    candidate.floorSpot.x < 0.05 ||
    candidate.floorSpot.x > 0.95 ||
    candidate.floorSpot.y < 0.05 ||
    candidate.floorSpot.y > 0.95
  ) {
    return {
      ok: false,
      reason: 'OUT_OF_BOUNDS',
      message: "L'emplacement dépasse les limites autorisées du magasin.",
    };
  }

  const { width, depth } = getStandDimensions(candidate.surfaceArea);
  const { x, z } = spotToWorld(candidate.floorSpot, roomWidth, roomDepth);

  const minX = x - width / 2;
  const maxX = x + width / 2;
  const minZ = z - depth / 2;
  const maxZ = z + depth / 2;

  // Physical room boundary check (perimeter walls and clearance)
  const halfRoomW = roomWidth / 2;
  const halfRoomD = roomDepth / 2;
  if (minX < -halfRoomW + 0.5 || maxX > halfRoomW - 0.5 || minZ < -halfRoomD + 1.0 || maxZ > halfRoomD - 0.5) {
    return {
      ok: false,
      reason: 'OUT_OF_BOUNDS',
      message: "L'emplacement est trop proche d'un mur ou d'une vitrine.",
    };
  }

  // Check collision and distance with existing stands
  for (const existing of existingStands) {
    if (existing.id && candidate.id && existing.id === candidate.id) {
      continue;
    }

    const otherDims = getStandDimensions(existing.surfaceArea);
    const otherPos = spotToWorld(existing.floorSpot, roomWidth, roomDepth);

    const otherMinX = otherPos.x - otherDims.width / 2;
    const otherMaxX = otherPos.x + otherDims.width / 2;
    const otherMinZ = otherPos.z - otherDims.depth / 2;
    const otherMaxZ = otherPos.z + otherDims.depth / 2;

    const directOverlap = !(
      maxX < otherMinX ||
      minX > otherMaxX ||
      maxZ < otherMinZ ||
      minZ > otherMaxZ
    );

    if (directOverlap) {
      const standLabel = existing.name ? ` (${existing.name})` : '';
      return {
        ok: false,
        reason: 'OVERLAP',
        message: `L'emplacement chevauche un stand existant${standLabel}.`,
      };
    }

    const tooClose = !(
      maxX + minDistance < otherMinX ||
      minX - minDistance > otherMaxX ||
      maxZ + minDistance < otherMinZ ||
      minZ - minDistance > otherMaxZ
    );

    if (tooClose) {
      return {
        ok: false,
        reason: 'TOO_CLOSE',
        message: `Distance de sécurité insuffisante avec un stand existant (minimum ${minDistance}m requis).`,
      };
    }
  }

  return { ok: true };
}
