import { useEffect } from 'react';
import { Crosshair, Footprints, MapPin, X } from 'lucide-react';
import { usePlannerStore } from '../../store/usePlannerStore';

/**
 * 1인칭 둘러보기(Walk) 시작 지점 선택 UI
 * - 방/공간 목록에서 즉시 시작 지점 선택
 * - 또는 2D/3D 바닥에서 원하는 지점을 직접 클릭하여 시작
 */
export function WalkStartPicker() {
  const zones = usePlannerStore((s) => s.room.zones);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const showWalkStartPicker = usePlannerStore((s) => s.showWalkStartPicker);
  const isPickingWalkStart = usePlannerStore((s) => s.isPickingWalkStart);
  const closeWalkStartPicker = usePlannerStore((s) => s.closeWalkStartPicker);
  const setIsPickingWalkStart = usePlannerStore((s) => s.setIsPickingWalkStart);
  const startWalkAtZone = usePlannerStore((s) => s.startWalkAtZone);

  useEffect(() => {
    if (!showWalkStartPicker && !isPickingWalkStart) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeWalkStartPicker();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showWalkStartPicker, isPickingWalkStart, closeWalkStartPicker]);

  if (isPickingWalkStart) {
    return (
      <div className="walk-pick-banner" role="status">
        <Crosshair size={15} />
        <span>
          <strong>둘러보기 시작 위치 지정:</strong> 2D/3D 바닥에서 원하는 지점을 클릭하세요.
        </span>
        <button
          type="button"
          className="walk-pick-cancel-btn"
          onClick={closeWalkStartPicker}
        >
          취소 (Esc)
        </button>
      </div>
    );
  }

  if (!showWalkStartPicker) return null;

  const namedZones = (zones ?? []).filter((z) => z.name && z.name.trim().length > 0);

  return (
    <div className="walk-start-modal" role="dialog" aria-label="둘러보기 시작 지점 선택">
      <div className="walk-start-header">
        <div className="walk-start-title">
          <Footprints size={15} />
          <span>둘러보기 시작 지점 선택</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={closeWalkStartPicker}
          title="닫기 (Esc)"
        >
          <X size={14} />
        </button>
      </div>

      <p className="walk-start-sub">
        시작할 방을 선택하거나 바닥의 원하는 위치를 직접 클릭해 1인칭 둘러보기를 시작하세요.
      </p>

      <div className="walk-start-grid">
        {namedZones.map((zone) => {
          const isCurrent = focusedZoneId === zone.id;
          return (
            <button
              key={zone.id}
              type="button"
              className={`walk-zone-btn ${isCurrent ? 'active' : ''}`}
              onClick={() => startWalkAtZone(zone.id)}
            >
              <MapPin size={13} />
              <span>{zone.name}</span>
            </button>
          );
        })}
      </div>

      <div className="walk-start-actions">
        <button
          type="button"
          className="walk-pick-floor-btn"
          onClick={() => setIsPickingWalkStart(true)}
        >
          <Crosshair size={14} />
          <span>바닥에서 직접 위치 클릭</span>
        </button>
      </div>
    </div>
  );
}
