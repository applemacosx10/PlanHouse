import { useMemo } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Lock,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem } from '../../types/planner';
import { detectItemCollisions } from '../../utils/collision';
import { computeItemDistances } from '../../utils/measurements';
import { formatMm, getEffectiveSizeMm } from '../../utils/units';

const DIRECTION_LABEL: Record<string, string> = {
  left: '좌측 (-X)',
  right: '우측 (+X)',
  back: '뒤쪽 (-Z)',
  front: '앞쪽 (+Z)',
};

export function InspectorPanel() {
  const selectedUid = usePlannerStore((s) => s.selectedUid);
  const selectedWallId = usePlannerStore((s) => s.selectedWallId);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const interactionMode = usePlannerStore((s) => s.interactionMode);
  const showInspector = usePlannerStore((s) => s.showInspector);
  const toggleShowInspector = usePlannerStore((s) => s.toggleShowInspector);
  const selectWall = usePlannerStore((s) => s.selectWall);
  const items = usePlannerStore((s) => s.items);
  const expandedItemUids = usePlannerStore((s) => s.expandedItemUids);
  const toggleItemExpanded = usePlannerStore((s) => s.toggleItemExpanded);
  const catalog = usePlannerStore((s) => s.catalog);
  const walls = usePlannerStore((s) => s.room.walls);
  const zones = usePlannerStore((s) => s.room.zones);

  const isViewMode = interactionMode === 'view';

  const updateItem = usePlannerStore((s) => s.updateItem);
  const rotateItemBy = usePlannerStore((s) => s.rotateItemBy);
  const duplicateItem = usePlannerStore((s) => s.duplicateItem);
  const removeItem = usePlannerStore((s) => s.removeItem);

  const catalogMap = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const c of catalog) map.set(c.id, c);
    return map;
  }, [catalog]);

  const selected = useMemo(
    () => items.find((i) => i.uid === selectedUid) ?? null,
    [items, selectedUid],
  );

  const selectedCatalog = selected ? catalogMap.get(selected.catalogId) ?? null : null;

  const collision = useMemo(() => {
    if (!selected) return null;
    return detectItemCollisions(selected, items, catalogMap, walls, expandedItemUids);
  }, [selected, items, catalogMap, walls, expandedItemUids]);

  const distances = useMemo(() => {
    if (!selected) return [];
    return computeItemDistances(selected, items, catalogMap, walls);
  }, [selected, items, catalogMap, walls]);

  const selectedWall = useMemo(
    () => (selectedWallId ? walls.find((w) => w.id === selectedWallId) ?? null : null),
    [walls, selectedWallId],
  );

  const focusedZone = useMemo(
    () => (focusedZoneId ? zones?.find((z) => z.id === focusedZoneId) ?? null : null),
    [zones, focusedZoneId],
  );

  if (!showInspector) {
    return (
      <button
        type="button"
        className="edge-toggle-btn right"
        onClick={toggleShowInspector}
        title="속성 인스펙터 열기"
      >
        <ChevronLeft size={15} />
        <span>속성</span>
      </button>
    );
  }

  if (!selected || !selectedCatalog) {
    if (selectedWall) {
      const lengthMm = Math.round(
        Math.hypot(
          selectedWall.endMm[0] - selectedWall.startMm[0],
          selectedWall.endMm[1] - selectedWall.startMm[1],
        ),
      );
      const typeLabel =
        selectedWall.type === 'window'
          ? '이중 샤시 창호'
          : selectedWall.type === 'door'
            ? '출입문'
            : '벽체';
      return (
        <aside className="sidebar right-panel">
          <div className="panel-header">
            <h2>벽체 실측 정보</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleShowInspector}
              title="속성 창 접기"
            >
              <ChevronRight size={14} />
            </button>
          </div>
          <div className="inspector-body">
            <div className="inspector-section">
              <div className="selected-title">{selectedWall.label ?? '선택된 벽체'}</div>
              <div className="model-code-pill">{typeLabel}</div>
            </div>
            <div className="inspector-section">
              <div className="section-title">실측 치수</div>
              <div className="spec-grid">
                <div>
                  <span className="spec-label">길이</span>
                  <strong>{formatMm(lengthMm)}</strong>
                </div>
                <div>
                  <span className="spec-label">높이</span>
                  <strong>{formatMm(selectedWall.heightMm)}</strong>
                </div>
                <div>
                  <span className="spec-label">두께</span>
                  <strong>{formatMm(selectedWall.thicknessMm)}</strong>
                </div>
              </div>
              <div className="clearance-summary">
                <span>미터 환산:</span>
                <strong>{(lengthMm / 1000).toFixed(2)} m</strong>
                <span>({(lengthMm / 10).toFixed(1)} cm)</span>
              </div>
            </div>
            <div className="inspector-section">
              <button
                type="button"
                className="small-btn"
                onClick={() => selectWall(null)}
              >
                벽체 선택 해제 (Esc)
              </button>
            </div>
          </div>
        </aside>
      );
    }

    return (
      <aside className="sidebar right-panel empty-inspector">
        <div className="panel-header">
          <h2>속성 인스펙터</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleShowInspector}
            title="속성 창 접기"
          >
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="empty-state">
          {focusedZone && focusedZone.name && (
            <div className="focused-zone-card">
              <div className="selected-title">{focusedZone.name}</div>
              <div className="spec-grid">
                <div>
                  <span className="spec-label">가로 (W)</span>
                  <strong>{formatMm(focusedZone.widthMm)}</strong>
                </div>
                <div>
                  <span className="spec-label">세로 (D)</span>
                  <strong>{formatMm(focusedZone.depthMm)}</strong>
                </div>
                <div>
                  <span className="spec-label">면적</span>
                  <strong>
                    {((focusedZone.widthMm * focusedZone.depthMm) / 1_000_000).toFixed(2)}㎡
                  </strong>
                </div>
              </div>
            </div>
          )}
          <p>3D/2D 캔버스에서 가구·가전 또는 <strong>벽면·창호</strong>를 클릭해 실측 치수를 확인하세요.</p>
          <ul>
            <li>벽면/창호 클릭: 길이(mm/m)·높이·두께 즉시 표시</li>
            <li>상단 방 선택: 해당 방 가로×세로 치수선 자동 표시</li>
            <li>가구 클릭: 좌표·회전·커스텀 크기·주변 이격 거리 확인</li>
          </ul>
        </div>
      </aside>
    );
  }

  const isReadOnly = isViewMode || Boolean(selected.locked);

  return (
    <aside className="sidebar right-panel">
      <div className="panel-header">
        <h2>속성 인스펙터</h2>
        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            disabled={isViewMode}
            onClick={() => updateItem(selected.uid, { locked: !selected.locked })}
            title={selected.locked ? '위치 잠금 해제' : '위치 잠금'}
          >
            {selected.locked ? <Lock size={14} /> : <Unlock size={14} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={isViewMode}
            onClick={() => duplicateItem(selected.uid)}
            title="복제"
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            disabled={isViewMode}
            onClick={() => removeItem(selected.uid)}
            title="삭제 (Del)"
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleShowInspector}
            title="속성 창 접기"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="inspector-body">
        {isViewMode && (
          <div className="view-mode-banner">
            <Eye size={14} />
            <span>보기 모드 (읽기 전용 · 이동 및 수정 불가)</span>
          </div>
        )}
        <div className="inspector-section">
          <div className="selected-title">{selectedCatalog.name}</div>
          {selectedCatalog.modelCode && (
            <div className="model-code-pill">
              {selectedCatalog.brand ? `${selectedCatalog.brand} · ` : ''}
              {selectedCatalog.modelCode}
            </div>
          )}
          {selectedCatalog.description && (
            <div className="selected-desc">{selectedCatalog.description}</div>
          )}
        </div>

        {selectedCatalog.expandable && (() => {
          const isExpanded = Boolean(expandedItemUids[selected.uid]);
          const eff = getEffectiveSizeMm(selected, selectedCatalog);
          const scaleZ = selectedCatalog.sizeMm.d > 0 ? eff.d / selectedCatalog.sizeMm.d : 1;
          const expandedD = Math.round(eff.d + selectedCatalog.expandable.extendZMm * scaleZ);
          return (
            <div className="inspector-section">
              <div className="section-title">슬라이드 펼침 상태</div>
              <button
                type="button"
                className={`expand-toggle-btn ${isExpanded ? 'expanded' : ''}`}
                onClick={() => toggleItemExpanded(selected.uid)}
              >
                {isExpanded
                  ? `접기 (${formatMm(eff.d)}로 복귀)`
                  : `펼치기 (${formatMm(expandedD)}로 확장)`}
              </button>
              <div className="selected-desc" style={{ marginTop: 6 }}>
                현재 길이: <strong>{formatMm(isExpanded ? expandedD : eff.d)}</strong>
                {isViewMode ? ' · 3D 화면에서 객체를 다시 클릭해도 토글됩니다.' : ''}
              </div>
            </div>
          );
        })()}

        {collision?.hasCollision && (
          <div className="collision-alert">
            <AlertTriangle size={15} />
            <span>
              다른 {collision.collidingWallIds.length > 0 ? '벽체' : ''}
              {collision.collidingWallIds.length > 0 && collision.collidingItemUids.length > 0
                ? ' 및 '
                : ''}
              {collision.collidingItemUids.length > 0 ? '가구' : ''}와 겹침(간섭)이 감지되었습니다.
            </span>
          </div>
        )}

        <div className="inspector-section">
          <div className="section-title">위치 및 회전 (mm / °)</div>
          <div className="field-grid">
            <label className="field">
              <span>X (좌우 mm)</span>
              <input
                type="number"
                step={10}
                disabled={isReadOnly}
                value={selected.xMm}
                onChange={(e) =>
                  updateItem(selected.uid, { xMm: Math.round(Number(e.target.value) || 0) })
                }
              />
            </label>
            <label className="field">
              <span>Z (앞뒤 mm)</span>
              <input
                type="number"
                step={10}
                disabled={isReadOnly}
                value={selected.zMm}
                onChange={(e) =>
                  updateItem(selected.uid, { zMm: Math.round(Number(e.target.value) || 0) })
                }
              />
            </label>
          </div>

          <label className="field">
            <span>설치 높이 Y (mm · 벽걸이/직렬 설치용)</span>
            <input
              type="number"
              step={50}
              min={0}
              disabled={isReadOnly}
              value={selected.elevationMm ?? selectedCatalog.elevationMm ?? 0}
              onChange={(e) =>
                updateItem(selected.uid, {
                  elevationMm: Math.max(0, Math.round(Number(e.target.value) || 0)),
                })
              }
            />
          </label>

          <div className="rotation-row">
            <label className="field">
              <span>회전 (°)</span>
              <input
                type="number"
                step={15}
                disabled={isReadOnly}
                value={selected.rotationDeg}
                onChange={(e) =>
                  updateItem(selected.uid, { rotationDeg: Number(e.target.value) || 0 })
                }
              />
            </label>
            <div className="rotation-btns">
              <button
                type="button"
                className="small-btn"
                disabled={isReadOnly}
                onClick={() => rotateItemBy(selected.uid, -90)}
                title="-90° 회전 (Shift+R)"
              >
                <RotateCcw size={14} />
                -90°
              </button>
              <button
                type="button"
                className="small-btn"
                disabled={isReadOnly}
                onClick={() => rotateItemBy(selected.uid, 90)}
                title="+90° 회전 (R)"
              >
                <RotateCw size={14} />
                +90°
              </button>
            </div>
          </div>
        </div>

        <div className="inspector-section">
          <div className="section-title-row">
            <span className="section-title">커스텀 크기 조정 (mm)</span>
            {selected.customSizeMm && (
              <button
                type="button"
                className="link-reset-btn"
                disabled={isReadOnly}
                onClick={() => updateItem(selected.uid, { customSizeMm: undefined })}
              >
                기본 치수 복원
              </button>
            )}
          </div>
          {(() => {
            const eff = getEffectiveSizeMm(selected, selectedCatalog);
            const patchSize = (key: 'w' | 'd' | 'h', raw: string) => {
              const num = Math.max(50, Math.round(Number(raw) || 0));
              updateItem(selected.uid, {
                customSizeMm: { ...eff, [key]: num },
              });
            };
            return (
              <div className="spec-input-grid">
                <label className="field">
                  <span>가로 (W)</span>
                  <input
                    type="number"
                    step={10}
                    min={50}
                    disabled={isReadOnly}
                    value={eff.w}
                    onChange={(e) => patchSize('w', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>깊이 (D)</span>
                  <input
                    type="number"
                    step={10}
                    min={20}
                    disabled={isReadOnly}
                    value={eff.d}
                    onChange={(e) => patchSize('d', e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>높이 (H)</span>
                  <input
                    type="number"
                    step={10}
                    min={50}
                    disabled={isReadOnly}
                    value={eff.h}
                    onChange={(e) => patchSize('h', e.target.value)}
                  />
                </label>
              </div>
            );
          })()}

          {selectedCatalog.clearanceMm && (
            <div className="clearance-summary">
              <span>필요 여유:</span>
              {selectedCatalog.clearanceMm.front ? (
                <span>정면 {selectedCatalog.clearanceMm.front}mm</span>
              ) : null}
              {selectedCatalog.clearanceMm.back ? (
                <span>뒷면 {selectedCatalog.clearanceMm.back}mm</span>
              ) : null}
              {selectedCatalog.clearanceMm.left ? (
                <span>좌 {selectedCatalog.clearanceMm.left}mm</span>
              ) : null}
              {selectedCatalog.clearanceMm.right ? (
                <span>우 {selectedCatalog.clearanceMm.right}mm</span>
              ) : null}
            </div>
          )}
        </div>

        <div className="inspector-section">
          <button
            type="button"
            className="delete-full-btn"
            disabled={isViewMode}
            onClick={() => removeItem(selected.uid)}
          >
            <Trash2 size={14} />
            <span>선택 객체 삭제 (Del)</span>
          </button>
        </div>

        <div className="inspector-section">
          <div className="section-title">주변 최소 이격 거리</div>
          {distances.length === 0 ? (
            <div className="muted-text">측정된 인접 벽/가구가 없습니다.</div>
          ) : (
            <div className="distance-list">
              {distances.map((d) => (
                <div key={d.id} className="distance-row">
                  <span className="dist-dir">{DIRECTION_LABEL[d.direction]}</span>
                  <span className="dist-target" title={d.targetLabel}>
                    {d.targetLabel}
                  </span>
                  <strong className={`dist-val ${d.targetType}`}>
                    {formatMm(d.distanceMm)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {selectedCatalog.modelPath && (
          <div className="inspector-section">
            <div className="section-title">GLB 모델 경로</div>
            <code className="model-path-code">{selectedCatalog.modelPath}</code>
          </div>
        )}
      </div>
    </aside>
  );
}
