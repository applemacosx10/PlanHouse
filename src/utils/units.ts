/**
 * 좌표계 및 단위 변환 유틸리티
 * 프로젝트 공통 규칙:
 * - 1 Three.js unit = 1m (1mm = 0.001)
 * - X = 좌우, Y = 높이(바닥 y=0), Z = 앞뒤
 * - 바닥 평면 회전 = Y축 라디안 (90° = Math.PI / 2)
 */

export const MM_TO_M = 0.001;
export const M_TO_MM = 1000;

export function mmToM(mm: number): number {
  return mm * MM_TO_M;
}

export function mToMm(m: number): number {
  return Math.round(m * M_TO_MM);
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function normalizeDeg(deg: number): number {
  const normalized = ((deg % 360) + 360) % 360;
  return normalized === 360 ? 0 : Math.round(normalized * 10) / 10;
}

export function formatMm(mm: number): string {
  const rounded = Math.round(mm);
  return `${rounded.toLocaleString('ko-KR')} mm`;
}

import type { CatalogItem, PlacedItem, SizeMm } from '../types/planner';

export function formatCm(mm: number): string {
  return `${(mm / 10).toFixed(1)} cm`;
}

/**
 * 사용자가 커스텀 크기를 지정한 경우 customSizeMm을, 아니면 카탈로그 기본 sizeMm을 반환합니다.
 */
export function getEffectiveSizeMm(item: PlacedItem, catalogItem: CatalogItem): SizeMm {
  return item.customSizeMm ?? catalogItem.sizeMm;
}
