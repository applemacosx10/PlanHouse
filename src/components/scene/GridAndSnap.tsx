import { Grid, Line } from '@react-three/drei';
import { usePlannerStore } from '../../store/usePlannerStore';
import { mmToM } from '../../utils/units';

/**
 * 실측 스케일 바닥 그리드 (1m 주눈금 / 100mm 보조눈금) 및
 * 드래그 중 벽/가구 면 자석 스냅 가이드선 표시
 */
export function GridAndSnap() {
  const showGrid = usePlannerStore((s) => s.showGrid);
  const room = usePlannerStore((s) => s.room);
  const activeSnapGuides = usePlannerStore((s) => s.activeSnapGuides);

  const gridW = Math.ceil(mmToM(room.widthMm)) + 4;
  const gridD = Math.ceil(mmToM(room.depthMm)) + 4;

  return (
    <group name="grid-and-snap">
      {showGrid && (
        <Grid
          position={[0, 0.002, 0]}
          args={[gridW, gridD]}
          cellSize={0.1}
          cellThickness={0.4}
          cellColor="#d6d3d1"
          sectionSize={1}
          sectionThickness={1.0}
          sectionColor="#94a3b8"
          fadeDistance={28}
          fadeStrength={1}
          infiniteGrid={false}
        />
      )}

      {activeSnapGuides.map((guide, idx) => {
        const y = 0.025;
        const color = guide.source === 'wall' ? '#0ea5e9' : '#f59e0b';
        const points: [[number, number, number], [number, number, number]] =
          guide.axis === 'x'
            ? [
                [mmToM(guide.positionMm), y, mmToM(guide.fromMm)],
                [mmToM(guide.positionMm), y, mmToM(guide.toMm)],
              ]
            : [
                [mmToM(guide.fromMm), y, mmToM(guide.positionMm)],
                [mmToM(guide.toMm), y, mmToM(guide.positionMm)],
              ];

        return (
          <Line
            key={`${guide.axis}-${guide.positionMm}-${idx}`}
            points={points}
            color={color}
            lineWidth={2}
          />
        );
      })}
    </group>
  );
}
