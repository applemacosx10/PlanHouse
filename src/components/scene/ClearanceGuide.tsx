import type { ClearanceMm, SizeMm } from '../../types/planner';
import { mmToM } from '../../utils/units';

interface ClearanceGuideProps {
  sizeMm: SizeMm;
  clearanceMm?: ClearanceMm;
  selected: boolean;
}

/**
 * 문·서랍 열림 반경(front) 및 벽/측면 이격(back, left, right) 반투명 가이드
 * 모델 파일에 직접 포함하지 않고 clearanceMm 데이터로 동적 렌더링합니다.
 */
export function ClearanceGuide({ sizeMm, clearanceMm, selected }: ClearanceGuideProps) {
  if (!clearanceMm) return null;

  const w = mmToM(sizeMm.w);
  const d = mmToM(sizeMm.d);
  const front = mmToM(clearanceMm.front ?? 0);
  const back = mmToM(clearanceMm.back ?? 0);
  const left = mmToM(clearanceMm.left ?? 0);
  const right = mmToM(clearanceMm.right ?? 0);

  const y = 0.008;
  const frontOpacity = selected ? 0.32 : 0.16;
  const sideOpacity = selected ? 0.24 : 0.11;

  return (
    <group name="clearance-guide">
      {/* 정면 (+Z): 문·서랍 열림 / 사용 공간 */}
      {front > 0 && (
        <mesh position={[0, y, d / 2 + front / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, front]} />
          <meshBasicMaterial
            color="#38bdf8"
            transparent
            opacity={frontOpacity}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* 뒷면 (-Z): 방열 / 배선 / 벽 이격 */}
      {back > 0 && (
        <mesh position={[0, y, -(d / 2 + back / 2)]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, back]} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={sideOpacity}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* 좌측 (-X) */}
      {left > 0 && (
        <mesh position={[-(w / 2 + left / 2), y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[left, d]} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={sideOpacity}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* 우측 (+X) */}
      {right > 0 && (
        <mesh position={[w / 2 + right / 2, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[right, d]} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={sideOpacity}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
