import type { CatalogItem, PlacedItem, SnapGuide, SnapUnitMm, Wall } from '../types/planner';
import { getOBBAABB, itemToOBB, wallToOBB } from './collision';

export interface SnapResult {
  xMm: number;
  zMm: number;
  guides: SnapGuide[];
}

const MAGNET_THRESHOLD_MM = 90;

export function snapToGrid(valueMm: number, gridMm: SnapUnitMm): number {
  if (gridMm === 0) return Math.round(valueMm);
  return Math.round(valueMm / gridMm) * gridMm;
}

/**
 * 그리드 스냅 + 벽면/타 가구면 자석 스냅 계산
 */
export function computeSnappedPosition(
  rawXMm: number,
  rawZMm: number,
  movingItem: PlacedItem,
  movingCatalog: CatalogItem,
  otherItems: PlacedItem[],
  catalogMap: Map<string, CatalogItem>,
  walls: Wall[],
  gridMm: SnapUnitMm,
  snapToWallsAndItems: boolean,
): SnapResult {
  let xMm = snapToGrid(rawXMm, gridMm);
  let zMm = snapToGrid(rawZMm, gridMm);
  const guides: SnapGuide[] = [];

  if (!snapToWallsAndItems) {
    return { xMm, zMm, guides };
  }

  const candidateItem: PlacedItem = { ...movingItem, xMm: rawXMm, zMm: rawZMm };
  const movingBox = getOBBAABB(itemToOBB(candidateItem, movingCatalog));
  const halfSpanX = (movingBox.maxX - movingBox.minX) / 2;
  const halfSpanZ = (movingBox.maxZ - movingBox.minZ) / 2;

  interface CandidateSnap {
    delta: number;
    absDelta: number;
    guide: SnapGuide;
  }

  let bestX: CandidateSnap | null = null;
  let bestZ: CandidateSnap | null = null;

  const trySnapX = (
    targetEdgeX: number,
    source: 'wall' | 'item',
    spanMinZ: number,
    spanMaxZ: number,
  ) => {
    // 1) 이동 가구의 좌측면(rawX - halfSpanX)을 targetEdgeX에 붙이기
    const deltaLeft = targetEdgeX - (rawXMm - halfSpanX);
    if (Math.abs(deltaLeft) <= MAGNET_THRESHOLD_MM) {
      if (!bestX || Math.abs(deltaLeft) < bestX.absDelta) {
        bestX = {
          delta: deltaLeft,
          absDelta: Math.abs(deltaLeft),
          guide: {
            axis: 'x',
            positionMm: targetEdgeX,
            fromMm: Math.min(spanMinZ, movingBox.minZ) - 150,
            toMm: Math.max(spanMaxZ, movingBox.maxZ) + 150,
            source,
          },
        };
      }
    }
    // 2) 이동 가구의 우측면(rawX + halfSpanX)을 targetEdgeX에 붙이기
    const deltaRight = targetEdgeX - (rawXMm + halfSpanX);
    if (Math.abs(deltaRight) <= MAGNET_THRESHOLD_MM) {
      if (!bestX || Math.abs(deltaRight) < bestX.absDelta) {
        bestX = {
          delta: deltaRight,
          absDelta: Math.abs(deltaRight),
          guide: {
            axis: 'x',
            positionMm: targetEdgeX,
            fromMm: Math.min(spanMinZ, movingBox.minZ) - 150,
            toMm: Math.max(spanMaxZ, movingBox.maxZ) + 150,
            source,
          },
        };
      }
    }
  };

  const trySnapZ = (
    targetEdgeZ: number,
    source: 'wall' | 'item',
    spanMinX: number,
    spanMaxX: number,
  ) => {
    const deltaBack = targetEdgeZ - (rawZMm - halfSpanZ);
    if (Math.abs(deltaBack) <= MAGNET_THRESHOLD_MM) {
      if (!bestZ || Math.abs(deltaBack) < bestZ.absDelta) {
        bestZ = {
          delta: deltaBack,
          absDelta: Math.abs(deltaBack),
          guide: {
            axis: 'z',
            positionMm: targetEdgeZ,
            fromMm: Math.min(spanMinX, movingBox.minX) - 150,
            toMm: Math.max(spanMaxX, movingBox.maxX) + 150,
            source,
          },
        };
      }
    }
    const deltaFront = targetEdgeZ - (rawZMm + halfSpanZ);
    if (Math.abs(deltaFront) <= MAGNET_THRESHOLD_MM) {
      if (!bestZ || Math.abs(deltaFront) < bestZ.absDelta) {
        bestZ = {
          delta: deltaFront,
          absDelta: Math.abs(deltaFront),
          guide: {
            axis: 'z',
            positionMm: targetEdgeZ,
            fromMm: Math.min(spanMinX, movingBox.minX) - 150,
            toMm: Math.max(spanMaxX, movingBox.maxX) + 150,
            source,
          },
        };
      }
    }
  };

  // 벽체 면 스냅
  for (const wall of walls) {
    const wallBox = getOBBAABB(wallToOBB(wall));
    const isVertical = Math.abs(wall.endMm[0] - wall.startMm[0]) < 1;
    const isHorizontal = Math.abs(wall.endMm[1] - wall.startMm[1]) < 1;

    if (isVertical) {
      trySnapX(wallBox.minX, 'wall', wallBox.minZ, wallBox.maxZ);
      trySnapX(wallBox.maxX, 'wall', wallBox.minZ, wallBox.maxZ);
    } else if (isHorizontal) {
      trySnapZ(wallBox.minZ, 'wall', wallBox.minX, wallBox.maxX);
      trySnapZ(wallBox.maxZ, 'wall', wallBox.minX, wallBox.maxX);
    }
  }

  // 다른 가구 면 스냅
  for (const other of otherItems) {
    if (other.uid === movingItem.uid) continue;
    const otherCatalog = catalogMap.get(other.catalogId);
    if (!otherCatalog) continue;
    const otherBox = getOBBAABB(itemToOBB(other, otherCatalog));

    trySnapX(otherBox.minX, 'item', otherBox.minZ, otherBox.maxZ);
    trySnapX(otherBox.maxX, 'item', otherBox.minZ, otherBox.maxZ);
    trySnapZ(otherBox.minZ, 'item', otherBox.minX, otherBox.maxX);
    trySnapZ(otherBox.maxZ, 'item', otherBox.minX, otherBox.maxX);
  }

  if (bestX !== null) {
    const snappedX = bestX as CandidateSnap;
    xMm = Math.round(rawXMm + snappedX.delta);
    guides.push(snappedX.guide);
  }

  if (bestZ !== null) {
    const snappedZ = bestZ as CandidateSnap;
    zMm = Math.round(rawZMm + snappedZ.delta);
    guides.push(snappedZ.guide);
  }

  return { xMm, zMm, guides };
}
