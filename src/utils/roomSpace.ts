import type { BuiltInFixture, CatalogItem, PlacedItem, RoomPlan } from '../types/planner';
import { degToRad, getEffectiveSizeMm } from './units';

export interface RoomSpaceStat {
  zoneId: string;
  name: string;
  widthMm: number;
  depthMm: number;
  totalAreaM2: number;
  occupiedAreaM2: number;
  freeAreaM2: number;
  freePercent: number;
  itemCount: number;
}

export interface ApartmentSpaceSummary {
  totalAreaM2: number;
  occupiedAreaM2: number;
  freeAreaM2: number;
  freePercent: number;
  rooms: RoomSpaceStat[];
}

interface OrientedRect {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function makeOrientedRect(
  cx: number,
  cz: number,
  w: number,
  d: number,
  rotDeg: number,
): OrientedRect {
  const rad = degToRad(rotDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfW = w / 2;
  const halfD = d / 2;
  const extentX = Math.abs(halfW * cos) + Math.abs(halfD * sin);
  const extentZ = Math.abs(halfW * sin) + Math.abs(halfD * cos);
  return {
    cx,
    cz,
    halfW,
    halfD,
    cos,
    sin,
    minX: cx - extentX,
    maxX: cx + extentX,
    minZ: cz - extentZ,
    maxZ: cz + extentZ,
  };
}

/**
 * 월드 좌표 (px, pz)가 Three.js Y축 회전된 OBB 내부에 있는지 검사
 * Inverse of:
 *   x' = x*cos + z*sin
 *   z' = -x*sin + z*cos
 * is:
 *   x = dx*cos - dz*sin
 *   z = dx*sin + dz*cos
 */
function pointInOrientedRect(px: number, pz: number, r: OrientedRect): boolean {
  if (px < r.minX || px > r.maxX || pz < r.minZ || pz > r.maxZ) return false;
  const dx = px - r.cx;
  const dz = pz - r.cz;
  const lx = dx * r.cos - dz * r.sin;
  const lz = dx * r.sin + dz * r.cos;
  return Math.abs(lx) <= r.halfW && Math.abs(lz) <= r.halfD;
}

/**
 * 100mm 그리드 샘플링으로 각 방(RoomZone)의 바닥 점유 면적과 여유 공간(%)을 계산합니다.
 * - 회전된 가구(OBB)와 빌트인(싱크대/욕조/신발장 등)의 겹침을 중복 계산하지 않습니다.
 * - 벽걸이 TV나 상부장(elevationMm >= 500mm)은 바닥 점유에서 제외합니다.
 */
export function computeApartmentSpaceStats(
  room: RoomPlan,
  items: PlacedItem[],
  catalogMap: Map<string, CatalogItem>,
): ApartmentSpaceSummary {
  const namedZones = (room.zones ?? []).filter(
    (z) =>
      z.name &&
      z.name.trim().length > 0 &&
      !z.id.startsWith('zone-common') &&
      z.id !== 'zone-elev-hall' &&
      z.id !== 'zone-stairs',
  );

  // 바닥을 점유하는 배치 가구/가전 목록
  const itemRects: { rect: OrientedRect; item: PlacedItem }[] = [];
  for (const item of items) {
    const cat = catalogMap.get(item.catalogId);
    if (!cat) continue;
    const elev = item.elevationMm ?? cat.elevationMm ?? 0;
    if (elev >= 500) continue; // 벽걸이 TV, 직렬 상단 건조기 등은 바닥 면적 중복 제외
    const size = getEffectiveSizeMm(item, cat);
    itemRects.push({
      item,
      rect: makeOrientedRect(item.xMm, item.zMm, size.w, size.d, item.rotationDeg),
    });
  }

  // 바닥을 점유하는 기본 빌트인 목록
  const builtInRects: OrientedRect[] = [];
  for (const b of (room.builtIns ?? []) as BuiltInFixture[]) {
    if ((b.elevationMm ?? 0) >= 500) continue; // 냉장고 상부장 제외
    builtInRects.push(
      makeOrientedRect(b.xMm, b.zMm, b.widthMm, b.depthMm, b.rotationDeg ?? 0),
    );
  }

  const STEP_MM = 100;
  const rooms: RoomSpaceStat[] = [];

  let sumTotalM2 = 0;
  let sumOccupiedM2 = 0;

  for (const zone of namedZones) {
    const zMinX = zone.xMm - zone.widthMm / 2;
    const zMaxX = zone.xMm + zone.widthMm / 2;
    const zMinZ = zone.zMm - zone.depthMm / 2;
    const zMaxZ = zone.zMm + zone.depthMm / 2;

    // 이 방과 교차하는 객체만 사전 필터링
    const activeRects: OrientedRect[] = [];
    let itemCount = 0;

    for (const { rect, item } of itemRects) {
      if (
        rect.maxX > zMinX &&
        rect.minX < zMaxX &&
        rect.maxZ > zMinZ &&
        rect.minZ < zMaxZ
      ) {
        activeRects.push(rect);
        if (
          item.xMm >= zMinX &&
          item.xMm <= zMaxX &&
          item.zMm >= zMinZ &&
          item.zMm <= zMaxZ
        ) {
          itemCount += 1;
        }
      }
    }

    for (const rect of builtInRects) {
      if (
        rect.maxX > zMinX &&
        rect.minX < zMaxX &&
        rect.maxZ > zMinZ &&
        rect.minZ < zMaxZ
      ) {
        activeRects.push(rect);
      }
    }

    const cols = Math.max(1, Math.round(zone.widthMm / STEP_MM));
    const rows = Math.max(1, Math.round(zone.depthMm / STEP_MM));
    const cellW = zone.widthMm / cols;
    const cellD = zone.depthMm / rows;
    const totalCells = cols * rows;
    let occupiedCells = 0;

    if (activeRects.length > 0) {
      for (let ix = 0; ix < cols; ix++) {
        const px = zMinX + (ix + 0.5) * cellW;
        for (let iz = 0; iz < rows; iz++) {
          const pz = zMinZ + (iz + 0.5) * cellD;
          for (let k = 0; k < activeRects.length; k++) {
            if (pointInOrientedRect(px, pz, activeRects[k])) {
              occupiedCells += 1;
              break;
            }
          }
        }
      }
    }

    const totalAreaM2 = (zone.widthMm * zone.depthMm) / 1_000_000;
    const occupiedRatio = occupiedCells / totalCells;
    const occupiedAreaM2 = totalAreaM2 * occupiedRatio;
    const freeAreaM2 = Math.max(0, totalAreaM2 - occupiedAreaM2);
    const freePercent = Math.round((1 - occupiedRatio) * 1000) / 10;

    sumTotalM2 += totalAreaM2;
    sumOccupiedM2 += occupiedAreaM2;

    rooms.push({
      zoneId: zone.id,
      name: zone.name,
      widthMm: zone.widthMm,
      depthMm: zone.depthMm,
      totalAreaM2,
      occupiedAreaM2,
      freeAreaM2,
      freePercent,
      itemCount,
    });
  }

  const freeAreaM2 = Math.max(0, sumTotalM2 - sumOccupiedM2);
  const freePercent =
    sumTotalM2 > 0 ? Math.round((freeAreaM2 / sumTotalM2) * 1000) / 10 : 100;

  return {
    totalAreaM2: sumTotalM2,
    occupiedAreaM2: sumOccupiedM2,
    freeAreaM2,
    freePercent,
    rooms,
  };
}
