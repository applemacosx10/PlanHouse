import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem } from '../../types/planner';
import { computeItemDistances } from '../../utils/measurements';
import { formatMm, mmToM } from '../../utils/units';

interface DistanceLinesProps {
  catalogMap: Map<string, CatalogItem>;
}

/**
 * 선택된 가구와 주변 벽/타 가구 간의 최소 이격 거리(mm)를 3D 치수선으로 표시
 */
export function DistanceLines({ catalogMap }: DistanceLinesProps) {
  const showDistances = usePlannerStore((s) => s.showDistances);
  const selectedUid = usePlannerStore((s) => s.selectedUid);
  const items = usePlannerStore((s) => s.items);
  const walls = usePlannerStore((s) => s.room.walls);

  const measurements = useMemo(() => {
    if (!showDistances || !selectedUid) return [];
    const selected = items.find((i) => i.uid === selectedUid);
    if (!selected) return [];
    return computeItemDistances(selected, items, catalogMap, walls);
  }, [showDistances, selectedUid, items, catalogMap, walls]);

  if (measurements.length === 0) return null;

  const y = 0.035;

  return (
    <group name="distance-lines">
      {measurements.map((m) => {
        if (m.distanceMm <= 0) return null;
        const start: [number, number, number] = [mmToM(m.fromMm[0]), y, mmToM(m.fromMm[1])];
        const end: [number, number, number] = [mmToM(m.toMm[0]), y, mmToM(m.toMm[1])];
        const mid: [number, number, number] = [
          (start[0] + end[0]) / 2,
          y + 0.04,
          (start[2] + end[2]) / 2,
        ];
        const color = m.targetType === 'wall' ? '#0f766e' : '#7c3aed';

        return (
          <group key={m.id}>
            <Line
              points={[start, end]}
              color={color}
              lineWidth={1.6}
              dashed
              dashSize={0.08}
              gapSize={0.05}
            />
            <Html position={mid} center style={{ pointerEvents: 'none', userSelect: 'none' }}>
              <div className={`distance-badge ${m.targetType}`}>
                {formatMm(m.distanceMm)}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
