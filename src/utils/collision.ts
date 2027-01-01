import type { CatalogItem, PlacedItem, Wall } from '../types/planner';
import { degToRad, getEffectiveSizeMm } from './units';

export interface Vec2 {
  x: number;
  z: number;
}

export interface OBB2D {
  center: Vec2;
  /** 로컬 X축 반너비 (mm) */
  halfW: number;
  /** 로컬 Z축 반깊이 (mm) */
  halfD: number;
  /** Y축 회전 라디안 */
  angleRad: number;
}

export interface AABB2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Three.js Y축 회전 기준(오른손 좌표계):
 * x' = x * cos(θ) + z * sin(θ)
 * z' = -x * sin(θ) + z * cos(θ)
 */
export function getOBBCorners(obb: OBB2D): Vec2[] {
  const cos = Math.cos(obb.angleRad);
  const sin = Math.sin(obb.angleRad);

  const localCorners: Vec2[] = [
    { x: -obb.halfW, z: -obb.halfD },
    { x: obb.halfW, z: -obb.halfD },
    { x: obb.halfW, z: obb.halfD },
    { x: -obb.halfW, z: obb.halfD },
  ];

  return localCorners.map((c) => ({
    x: obb.center.x + c.x * cos + c.z * sin,
    z: obb.center.z - c.x * sin + c.z * cos,
  }));
}

export function getOBBAABB(obb: OBB2D): AABB2D {
  const corners = getOBBCorners(obb);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.z < minZ) minZ = c.z;
    if (c.z > maxZ) maxZ = c.z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function itemToOBB(
  item: PlacedItem,
  catalogItem: CatalogItem,
  isExpanded = false,
): OBB2D {
  const size = getEffectiveSizeMm(item, catalogItem);
  const angleRad = degToRad(item.rotationDeg);
  const scaleZ = catalogItem.sizeMm.d > 0 ? size.d / catalogItem.sizeMm.d : 1;
  const extraD =
    isExpanded && catalogItem.expandable
      ? catalogItem.expandable.extendZMm * scaleZ
      : 0;
  const offsetZ = extraD / 2;

  return {
    center: {
      x: item.xMm + offsetZ * Math.sin(angleRad),
      z: item.zMm + offsetZ * Math.cos(angleRad),
    },
    halfW: size.w / 2,
    halfD: (size.d + extraD) / 2,
    angleRad,
  };
}

export function wallToOBB(wall: Wall): OBB2D {
  const [x1, z1] = wall.startMm;
  const [x2, z2] = wall.endMm;
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  // Three.js rotation.y where local +X aligns with (dx, dz):
  // cos(θ) = dx / L, -sin(θ) = dz / L => θ = atan2(-dz, dx)
  const angleRad = Math.atan2(-dz, dx);

  return {
    center: { x: (x1 + x2) / 2, z: (z1 + z2) / 2 },
    halfW: length / 2,
    halfD: wall.thicknessMm / 2,
    angleRad,
  };
}

function getAxes(corners: Vec2[]): Vec2[] {
  const axes: Vec2[] = [];
  for (let i = 0; i < 2; i++) {
    const p1 = corners[i];
    const p2 = corners[(i + 1) % 4];
    const edgeX = p2.x - p1.x;
    const edgeZ = p2.z - p1.z;
    const len = Math.hypot(edgeX, edgeZ);
    if (len > 1e-6) {
      axes.push({ x: -edgeZ / len, z: edgeX / len });
    }
  }
  return axes;
}

function project(corners: Vec2[], axis: Vec2): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const proj = p.x * axis.x + p.z * axis.z;
    if (proj < min) min = proj;
    if (proj > max) max = proj;
  }
  return { min, max };
}

/**
 * 2D 회전 박스(OBB) SAT(Separating Axis Theorem) 겹침 검사
 * toleranceMm 만큼의 미세한 접촉은 허용(기본 1mm)
 */
export function checkOBBCollision(a: OBB2D, b: OBB2D, toleranceMm = 1): boolean {
  const cornersA = getOBBCorners(a);
  const cornersB = getOBBCorners(b);
  const axes = [...getAxes(cornersA), ...getAxes(cornersB)];

  for (const axis of axes) {
    const projA = project(cornersA, axis);
    const projB = project(cornersB, axis);
    const overlap = Math.min(projA.max, projB.max) - Math.max(projA.min, projB.min);
    if (overlap <= toleranceMm) {
      return false;
    }
  }
  return true;
}

export interface CollisionReport {
  hasCollision: boolean;
  collidingItemUids: string[];
  collidingWallIds: string[];
}

export function detectItemCollisions(
  target: PlacedItem,
  allItems: PlacedItem[],
  catalogMap: Map<string, CatalogItem>,
  walls: Wall[],
  expandedItemUids?: Record<string, boolean>,
): CollisionReport {
  const targetCatalog = catalogMap.get(target.catalogId);
  if (!targetCatalog) {
    return { hasCollision: false, collidingItemUids: [], collidingWallIds: [] };
  }

  const targetOBB = itemToOBB(target, targetCatalog, Boolean(expandedItemUids?.[target.uid]));
  const collidingItemUids: string[] = [];
  const collidingWallIds: string[] = [];

  const targetSize = getEffectiveSizeMm(target, targetCatalog);
  const targetMinY = target.elevationMm ?? targetCatalog.elevationMm ?? 0;
  const targetMaxY = targetMinY + targetSize.h;

  for (const other of allItems) {
    if (other.uid === target.uid) continue;
    const otherCatalog = catalogMap.get(other.catalogId);
    if (!otherCatalog) continue;

    // 수직(Y) 범위가 겹치지 않는 경우(예: 세탁기 위 건조기 직렬 설치, 벽걸이 TV) 간섭 제외
    const otherSize = getEffectiveSizeMm(other, otherCatalog);
    const otherMinY = other.elevationMm ?? otherCatalog.elevationMm ?? 0;
    const otherMaxY = otherMinY + otherSize.h;
    if (Math.min(targetMaxY, otherMaxY) - Math.max(targetMinY, otherMinY) <= 1) {
      continue;
    }

    // 책상 위 거치 객체(예: 모니터)와 책상(스크린데스크 포함) 간 수직 배치 간섭 제외
    const isDeskPair =
      (targetCatalog.surfaceMount === 'desk' &&
        otherCatalog.id.includes('desk') &&
        targetMinY >= 700) ||
      (otherCatalog.surfaceMount === 'desk' &&
        targetCatalog.id.includes('desk') &&
        otherMinY >= 700);
    if (isDeskPair) {
      continue;
    }

    if (
      checkOBBCollision(
        targetOBB,
        itemToOBB(other, otherCatalog, Boolean(expandedItemUids?.[other.uid])),
      )
    ) {
      collidingItemUids.push(other.uid);
    }
  }

  for (const wall of walls) {
    if (wall.type === 'door') continue;
    if (checkOBBCollision(targetOBB, wallToOBB(wall))) {
      collidingWallIds.push(wall.id);
    }
  }

  return {
    hasCollision: collidingItemUids.length > 0 || collidingWallIds.length > 0,
    collidingItemUids,
    collidingWallIds,
  };
}
