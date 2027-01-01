import type {
  CatalogItem,
  DistanceMeasurement,
  PlacedItem,
  Wall,
} from '../types/planner';
import { getOBBAABB, itemToOBB, wallToOBB } from './collision';

interface ObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  type: 'wall' | 'item';
  label?: string;
}

function rangesOverlap(aMin: number, aMax: number, bMin: number, bMax: number): boolean {
  return Math.min(aMax, bMax) - Math.max(aMin, bMin) > 20;
}

/**
 * 선택된 가구 기준으로 좌(-X), 우(+X), 뒤(-Z), 앞(+Z) 4방향의
 * 가장 가까운 벽체 또는 타 가구까지의 순수 이격 거리(mm)를 계산합니다.
 */
export function computeItemDistances(
  selected: PlacedItem,
  allItems: PlacedItem[],
  catalogMap: Map<string, CatalogItem>,
  walls: Wall[],
): DistanceMeasurement[] {
  const selectedCatalog = catalogMap.get(selected.catalogId);
  if (!selectedCatalog) return [];

  const box = getOBBAABB(itemToOBB(selected, selectedCatalog));
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minZ + box.maxZ) / 2;

  const obstacles: ObstacleBox[] = [];

  for (const wall of walls) {
    if (wall.type === 'door') continue;
    const wBox = getOBBAABB(wallToOBB(wall));
    obstacles.push({
      ...wBox,
      type: 'wall',
      label: wall.label ?? '벽체',
    });
  }

  for (const item of allItems) {
    if (item.uid === selected.uid) continue;
    const cat = catalogMap.get(item.catalogId);
    if (!cat) continue;
    const iBox = getOBBAABB(itemToOBB(item, cat));
    obstacles.push({
      ...iBox,
      type: 'item',
      label: item.label ?? cat.name,
    });
  }

  const results: DistanceMeasurement[] = [];

  // Left (-X)
  let bestLeft: { dist: number; obs: ObstacleBox } | null = null;
  // Right (+X)
  let bestRight: { dist: number; obs: ObstacleBox } | null = null;
  // Back (-Z)
  let bestBack: { dist: number; obs: ObstacleBox } | null = null;
  // Front (+Z)
  let bestFront: { dist: number; obs: ObstacleBox } | null = null;

  for (const obs of obstacles) {
    // X방향 탐색 (Z 구간이 겹치는 장애물)
    if (rangesOverlap(box.minZ, box.maxZ, obs.minZ, obs.maxZ)) {
      if (obs.maxX <= box.minX + 1) {
        const dist = Math.max(0, Math.round(box.minX - obs.maxX));
        if (!bestLeft || dist < bestLeft.dist) {
          bestLeft = { dist, obs };
        }
      }
      if (obs.minX >= box.maxX - 1) {
        const dist = Math.max(0, Math.round(obs.minX - box.maxX));
        if (!bestRight || dist < bestRight.dist) {
          bestRight = { dist, obs };
        }
      }
    }

    // Z방향 탐색 (X 구간이 겹치는 장애물)
    if (rangesOverlap(box.minX, box.maxX, obs.minX, obs.maxX)) {
      if (obs.maxZ <= box.minZ + 1) {
        const dist = Math.max(0, Math.round(box.minZ - obs.maxZ));
        if (!bestBack || dist < bestBack.dist) {
          bestBack = { dist, obs };
        }
      }
      if (obs.minZ >= box.maxZ - 1) {
        const dist = Math.max(0, Math.round(obs.minZ - box.maxZ));
        if (!bestFront || dist < bestFront.dist) {
          bestFront = { dist, obs };
        }
      }
    }
  }

  if (bestLeft) {
    results.push({
      id: 'dist-left',
      fromMm: [box.minX, centerZ],
      toMm: [bestLeft.obs.maxX, centerZ],
      distanceMm: bestLeft.dist,
      direction: 'left',
      targetType: bestLeft.obs.type,
      targetLabel: bestLeft.obs.label,
    });
  }

  if (bestRight) {
    results.push({
      id: 'dist-right',
      fromMm: [box.maxX, centerZ],
      toMm: [bestRight.obs.minX, centerZ],
      distanceMm: bestRight.dist,
      direction: 'right',
      targetType: bestRight.obs.type,
      targetLabel: bestRight.obs.label,
    });
  }

  if (bestBack) {
    results.push({
      id: 'dist-back',
      fromMm: [centerX, box.minZ],
      toMm: [centerX, bestBack.obs.maxZ],
      distanceMm: bestBack.dist,
      direction: 'back',
      targetType: bestBack.obs.type,
      targetLabel: bestBack.obs.label,
    });
  }

  if (bestFront) {
    results.push({
      id: 'dist-front',
      fromMm: [centerX, box.maxZ],
      toMm: [centerX, bestFront.obs.minZ],
      distanceMm: bestFront.dist,
      direction: 'front',
      targetType: bestFront.obs.type,
      targetLabel: bestFront.obs.label,
    });
  }

  return results;
}
