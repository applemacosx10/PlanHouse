import { Maximize2 } from 'lucide-react';
import { usePlannerStore } from '../../store/usePlannerStore';

/**
 * 캔버스 상단 단일 공간(방) 선택 포커스 바
 * - 방 클릭 시 해당 공간으로 카메라 자동 이동·확대 및 가구 추가 위치 자동 지정
 * - '전체 보기' 클릭 시 아파트 전체 시점으로 복귀
 */
export function RoomFocusBar() {
  const zones = usePlannerStore((s) => s.room.zones);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const setFocusedZoneId = usePlannerStore((s) => s.setFocusedZoneId);

  const namedZones = (zones ?? []).filter((z) => z.name && z.name.trim().length > 0);
  if (namedZones.length === 0) return null;

  return (
    <div className="room-focus-bar" role="tablist" aria-label="공간별 집중 보기">
      <button
        type="button"
        role="tab"
        aria-selected={focusedZoneId === null}
        className={`room-focus-pill ${focusedZoneId === null ? 'active' : ''}`}
        onClick={() => setFocusedZoneId(null)}
      >
        <Maximize2 size={12} />
        <span>전체 보기</span>
      </button>

      {namedZones.map((zone) => {
        const isActive = focusedZoneId === zone.id;
        return (
          <button
            key={zone.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`room-focus-pill ${isActive ? 'active' : ''}`}
            onClick={() => setFocusedZoneId(isActive ? null : zone.id)}
          >
            {zone.name}
          </button>
        );
      })}
    </div>
  );
}
