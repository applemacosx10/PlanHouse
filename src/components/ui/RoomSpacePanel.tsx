import { useMemo } from 'react';
import { PieChart, X } from 'lucide-react';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem } from '../../types/planner';
import { computeApartmentSpaceStats } from '../../utils/roomSpace';

function getFreeLevel(percent: number): 'good' | 'warn' | 'tight' {
  if (percent >= 60) return 'good';
  if (percent >= 35) return 'warn';
  return 'tight';
}

export function RoomSpacePanel() {
  const showSpacePanel = usePlannerStore((s) => s.showSpacePanel);
  const toggleShowSpacePanel = usePlannerStore((s) => s.toggleShowSpacePanel);
  const room = usePlannerStore((s) => s.room);
  const items = usePlannerStore((s) => s.items);
  const catalog = usePlannerStore((s) => s.catalog);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const setFocusedZoneId = usePlannerStore((s) => s.setFocusedZoneId);

  const catalogMap = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const c of catalog) map.set(c.id, c);
    return map;
  }, [catalog]);

  const summary = useMemo(
    () => (showSpacePanel ? computeApartmentSpaceStats(room, items, catalogMap) : null),
    [showSpacePanel, room, items, catalogMap],
  );

  if (!showSpacePanel || !summary) return null;

  const overallLevel = getFreeLevel(summary.freePercent);

  return (
    <section className="space-panel" aria-label="각 방별 여유 공간 분석">
      <div className="space-panel-header">
        <div className="space-panel-title">
          <PieChart size={15} />
          <span>방별 여유 공간 (%)</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={toggleShowSpacePanel}
          title="닫기"
        >
          <X size={14} />
        </button>
      </div>

      <div className="space-overall">
        <div className="space-overall-top">
          <span>전체 세대 평균 여유 공간</span>
          <strong className={`space-pct ${overallLevel}`}>
            {summary.freePercent.toFixed(1)}%
          </strong>
        </div>
        <div className="space-bar-track">
          <div
            className={`space-bar-fill ${overallLevel}`}
            style={{ width: `${Math.max(0, Math.min(100, summary.freePercent))}%` }}
          />
        </div>
        <div className="space-overall-sub">
          여유 {summary.freeAreaM2.toFixed(1)}㎡ / 전체 {summary.totalAreaM2.toFixed(1)}㎡
          (점유 {summary.occupiedAreaM2.toFixed(1)}㎡)
        </div>
      </div>

      <div className="space-room-list">
        {summary.rooms.map((r) => {
          const level = getFreeLevel(r.freePercent);
          const isFocused = focusedZoneId === r.zoneId;
          return (
            <button
              key={r.zoneId}
              type="button"
              className={`space-room-row ${isFocused ? 'focused' : ''}`}
              onClick={() => setFocusedZoneId(isFocused ? null : r.zoneId)}
              title="클릭 시 해당 방으로 카메라 포커스 이동"
            >
              <div className="space-room-top">
                <span className="space-room-name">
                  {r.name}
                  {r.itemCount > 0 && (
                    <em className="space-room-count">{r.itemCount}개</em>
                  )}
                </span>
                <strong className={`space-pct ${level}`}>
                  {r.freePercent.toFixed(1)}%
                </strong>
              </div>
              <div className="space-bar-track small">
                <div
                  className={`space-bar-fill ${level}`}
                  style={{ width: `${Math.max(0, Math.min(100, r.freePercent))}%` }}
                />
              </div>
              <div className="space-room-sub">
                <span>
                  {r.widthMm.toLocaleString('ko-KR')} × {r.depthMm.toLocaleString('ko-KR')} mm
                </span>
                <span> · 여유 {r.freeAreaM2.toFixed(1)} / {r.totalAreaM2.toFixed(1)}㎡</span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
