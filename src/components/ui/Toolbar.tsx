import { useRef } from 'react';
import {
  Box,
  CheckCircle2,
  DoorOpen,
  Download,
  Eye,
  Footprints,
  Grid3x3,
  Layers,
  Magnet,
  Map as MapIcon,
  PanelLeft,
  PanelRight,
  Pencil,
  PieChart,
  Redo2,
  RotateCcw,
  Ruler,
  Square,
  Undo2,
  Upload,
} from 'lucide-react';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { SnapUnitMm } from '../../types/planner';

const SNAP_OPTIONS: { value: SnapUnitMm; label: string }[] = [
  { value: 0, label: '자유' },
  { value: 10, label: '10mm' },
  { value: 50, label: '50mm' },
  { value: 100, label: '100mm' },
];

export function Toolbar() {
  const roomName = usePlannerStore((s) => s.room.name);
  const viewMode = usePlannerStore((s) => s.viewMode);
  const interactionMode = usePlannerStore((s) => s.interactionMode);
  const snapUnitMm = usePlannerStore((s) => s.snapUnitMm);
  const snapToWallsAndItems = usePlannerStore((s) => s.snapToWallsAndItems);
  const showClearance = usePlannerStore((s) => s.showClearance);
  const showDistances = usePlannerStore((s) => s.showDistances);
  const showGrid = usePlannerStore((s) => s.showGrid);
  const showFloorplan = usePlannerStore((s) => s.showFloorplan);
  const showCatalog = usePlannerStore((s) => s.showCatalog);
  const showInspector = usePlannerStore((s) => s.showInspector);
  const showSpacePanel = usePlannerStore((s) => s.showSpacePanel);
  const hasOpenDoor = usePlannerStore((s) =>
    Object.values(s.openDoorIds).some(Boolean),
  );
  const canUndo = usePlannerStore((s) => s.past.length > 0);
  const canRedo = usePlannerStore((s) => s.future.length > 0);

  const setViewMode = usePlannerStore((s) => s.setViewMode);
  const openWalkStartPicker = usePlannerStore((s) => s.openWalkStartPicker);
  const closeWalkStartPicker = usePlannerStore((s) => s.closeWalkStartPicker);
  const showWalkStartPicker = usePlannerStore((s) => s.showWalkStartPicker);
  const setInteractionMode = usePlannerStore((s) => s.setInteractionMode);
  const setSnapUnitMm = usePlannerStore((s) => s.setSnapUnitMm);
  const toggleSnapToWallsAndItems = usePlannerStore((s) => s.toggleSnapToWallsAndItems);
  const toggleShowClearance = usePlannerStore((s) => s.toggleShowClearance);
  const toggleShowDistances = usePlannerStore((s) => s.toggleShowDistances);
  const toggleShowGrid = usePlannerStore((s) => s.toggleShowGrid);
  const toggleShowFloorplan = usePlannerStore((s) => s.toggleShowFloorplan);
  const toggleShowCatalog = usePlannerStore((s) => s.toggleShowCatalog);
  const toggleShowInspector = usePlannerStore((s) => s.toggleShowInspector);
  const toggleShowSpacePanel = usePlannerStore((s) => s.toggleShowSpacePanel);
  const toggleAllDoors = usePlannerStore((s) => s.toggleAllDoors);
  const undo = usePlannerStore((s) => s.undo);
  const redo = usePlannerStore((s) => s.redo);
  const exportPlanJson = usePlannerStore((s) => s.exportPlanJson);
  const importPlanJson = usePlannerStore((s) => s.importPlanJson);
  const resetPlan = usePlannerStore((s) => s.resetPlan);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExport = () => {
    const json = exportPlanJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planhouse-layout-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const result = importPlanJson(text);
    if (!result.ok) {
      window.alert(result.error ?? '불러오기에 실패했습니다.');
    }
    e.target.value = '';
  };

  return (
    <header className="toolbar">
      <div className="toolbar-brand">
        <span className="brand-dot" />
        <div>
          <div className="brand-title">PlanHouse</div>
          <div className="brand-sub">{roomName}</div>
        </div>
      </div>

      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn ${interactionMode === 'edit' ? 'active' : ''}`}
          onClick={() => setInteractionMode('edit')}
          title="편집 모드: 좌클릭으로 객체 선택·이동·수정 (우클릭은 화면 이동)"
        >
          <Pencil size={14} />
          <span>편집</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${interactionMode === 'view' ? 'active view-active' : ''}`}
          onClick={() => setInteractionMode('view')}
          title="보기 모드: 객체 선택 및 치수 확인만 가능 (이동/수정 잠금)"
        >
          <Eye size={14} />
          <span>보기</span>
        </button>
      </div>

      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn ${viewMode === '2d' ? 'active' : ''}`}
          onClick={() => setViewMode('2d')}
          title="2D 평면도 뷰 (Orthographic Top)"
        >
          <Square size={15} />
          <span>2D 평면</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${viewMode === '3d' ? 'active' : ''}`}
          onClick={() => setViewMode('3d')}
          title="3D 투시 뷰 (Perspective)"
        >
          <Box size={15} />
          <span>3D 뷰</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${viewMode === 'walk' || showWalkStartPicker ? 'active walk-active' : ''}`}
          onClick={() => {
            if (showWalkStartPicker) {
              closeWalkStartPicker();
            } else {
              openWalkStartPicker();
            }
          }}
          title="1인칭 사람 시점 둘러보기 · 시작 지점(방 또는 바닥 위치) 선택"
        >
          <Footprints size={15} />
          <span>둘러보기</span>
        </button>
      </div>

      <div className="toolbar-group">
        <span className="toolbar-label">스냅</span>
        <select
          className="toolbar-select"
          value={snapUnitMm}
          onChange={(e) => setSnapUnitMm(Number(e.target.value) as SnapUnitMm)}
          aria-label="그리드 스냅 단위"
        >
          {SNAP_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={`tool-btn ${snapToWallsAndItems ? 'active' : ''}`}
          onClick={toggleSnapToWallsAndItems}
          title="벽면 및 인접 가구 면 자석 스냅"
        >
          <Magnet size={15} />
          <span>면 스냅</span>
        </button>
      </div>

      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn ${showClearance ? 'active' : ''}`}
          onClick={toggleShowClearance}
          title="문·서랍 열림 반경 및 이격 여유 표시"
        >
          <Layers size={15} />
          <span>간섭/여유</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${showDistances ? 'active' : ''}`}
          onClick={toggleShowDistances}
          title="선택 가구와 벽/타 가구 거리 치수선 표시"
        >
          <Ruler size={15} />
          <span>치수선</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${showGrid ? 'active' : ''}`}
          onClick={toggleShowGrid}
          title="바닥 1m/100mm 실측 그리드"
        >
          <Grid3x3 size={15} />
          <span>그리드</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${showFloorplan ? 'active' : ''}`}
          onClick={toggleShowFloorplan}
          title="원본 CAD 평면도 이미지 오버레이"
        >
          <MapIcon size={15} />
          <span>평면도</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${hasOpenDoor ? 'active' : ''}`}
          onClick={toggleAllDoors}
          title="모든 방문·미닫이문 일괄 열기/닫기 (개별 문 클릭으로도 개폐 가능)"
        >
          <DoorOpen size={15} />
          <span>문 열기</span>
        </button>
        <button
          type="button"
          className={`tool-btn ${showSpacePanel ? 'active' : ''}`}
          onClick={toggleShowSpacePanel}
          title="각 방별 여유 공간 퍼센티지 분석 창 열기/닫기"
        >
          <PieChart size={15} />
          <span>여유 공간</span>
        </button>
      </div>

      <div className="toolbar-group">
        <button
          type="button"
          className={`tool-btn icon-only ${showCatalog ? 'active' : ''}`}
          onClick={toggleShowCatalog}
          title="좌측 카탈로그 패널 열기/닫기"
        >
          <PanelLeft size={15} />
        </button>
        <button
          type="button"
          className={`tool-btn icon-only ${showInspector ? 'active' : ''}`}
          onClick={toggleShowInspector}
          title="우측 속성 패널 열기/닫기"
        >
          <PanelRight size={15} />
        </button>
      </div>

      <div className="toolbar-group">
        <span className="autosave-pill" title="배치한 가구와 치수가 브라우저에 자동 저장됩니다">
          <CheckCircle2 size={13} />
          <span>자동 저장</span>
        </span>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={undo}
          disabled={!canUndo || interactionMode === 'view'}
          title="실행 취소 (Ctrl+Z)"
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={redo}
          disabled={!canRedo || interactionMode === 'view'}
          title="다시 실행 (Ctrl+Y)"
        >
          <Redo2 size={15} />
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={handleExport}
          title="배치안 JSON 저장"
        >
          <Download size={15} />
          <span>저장</span>
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={() => fileInputRef.current?.click()}
          title="배치안 JSON 불러오기"
        >
          <Upload size={15} />
          <span>불러오기</span>
        </button>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={() => {
            if (window.confirm('기본 샘플 배치로 초기화할까요?')) {
              resetPlan();
            }
          }}
          title="기본 배치로 초기화"
        >
          <RotateCcw size={15} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          style={{ display: 'none' }}
          onChange={handleImportChange}
        />
      </div>
    </header>
  );
}
