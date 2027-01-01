import { create } from 'zustand';
import catalogData from '../data/catalog.json';
import defaultRoomData from '../data/defaultRoom.json';
import type {
  CatalogItem,
  InteractionMode,
  PlacedItem,
  PlannerExportData,
  RoomPlan,
  SnapGuide,
  SnapUnitMm,
  ViewMode,
} from '../types/planner';
import { getViewportCenterMm } from '../components/scene/CameraRig';
import { degToRad, getEffectiveSizeMm, normalizeDeg } from '../utils/units';

const STORAGE_KEY = 'planhouse-saved-layout';
const LEGACY_STORAGE_KEYS = ['planhouse-layout-101b-v7'];
const UI_PREFS_KEY = 'planhouse-ui-prefs-v1';
const MAX_HISTORY = 50;

const INITIAL_ITEMS: PlacedItem[] = [
  // 거실: LG 올레드 77형 벽걸이 TV + 한샘 유로 503 거실장 2000 + 한샘 바흐/스위브 4인 소파 + 유로 큐브 테이블
  {
    uid: 'init-tv-101b',
    catalogId: 'lg-oled-77g4',
    xMm: 6150,
    zMm: 120,
    elevationMm: 900,
    rotationDeg: 0,
  },
  {
    uid: 'init-tvcab-101b',
    catalogId: 'hanssem-tv-cabinet-2000',
    xMm: 6150,
    zMm: 330,
    rotationDeg: 0,
  },
  {
    uid: 'init-sofa-101b',
    catalogId: 'hanssem-sofa-4p',
    xMm: 6150,
    zMm: 3650,
    rotationDeg: 180,
  },
  {
    uid: 'init-coffee-101b',
    catalogId: 'hanssem-sofa-table',
    xMm: 6150,
    zMm: 2350,
    rotationDeg: 0,
  },
  // 주방/식당: 아일랜드 옆 6인 세라믹 식탁 + 도노 식탁 의자 4개 + 냉장고 2대 + 식기세척기
  {
    uid: 'init-dining-101b',
    catalogId: 'hanssem-dining-table-6p',
    xMm: 1950,
    zMm: 2250,
    rotationDeg: 0,
  },
  {
    uid: 'init-dchair-1',
    catalogId: 'hanssem-dining-chair',
    xMm: 1550,
    zMm: 1550,
    rotationDeg: 0,
  },
  {
    uid: 'init-dchair-2',
    catalogId: 'hanssem-dining-chair',
    xMm: 2350,
    zMm: 1550,
    rotationDeg: 0,
  },
  {
    uid: 'init-dchair-3',
    catalogId: 'hanssem-dining-chair',
    xMm: 1550,
    zMm: 2950,
    rotationDeg: 180,
  },
  {
    uid: 'init-dchair-4',
    catalogId: 'hanssem-dining-chair',
    xMm: 2350,
    zMm: 2950,
    rotationDeg: 180,
  },
  {
    uid: 'init-fridge-101b',
    catalogId: 'lg-dios-fridge-4d',
    xMm: -1640,
    zMm: 1940,
    rotationDeg: 90,
  },
  {
    uid: 'init-kimchi-101b',
    catalogId: 'lg-dios-kimchi-4d',
    xMm: -1680,
    zMm: 2860,
    rotationDeg: 90,
  },
  {
    uid: 'init-dishwasher-101b',
    catalogId: 'lg-dios-dishwasher',
    xMm: -100,
    zMm: 5490,
    rotationDeg: 180,
  },
  // 다용도실: LG 트롬 세탁기 25kg + LG 트롬 건조기 22kg (동측 단차 턱 위 직렬 설치)
  {
    uid: 'init-washer-101b',
    catalogId: 'lg-tromm-washer-25',
    xMm: 2510,
    zMm: 4610,
    elevationMm: 45,
    rotationDeg: -90,
  },
  {
    uid: 'init-dryer-101b',
    catalogId: 'lg-tromm-dryer-22',
    xMm: 2510,
    zMm: 4610,
    elevationMm: 1035,
    rotationDeg: -90,
  },
  // 안방: 한샘 유로 호텔침대 킹 (K)
  {
    uid: 'init-bed-king-101b',
    catalogId: 'hanssem-bed-king',
    xMm: 4820,
    zMm: -5040,
    rotationDeg: 0,
  },
  // 안방/드레스룸 입구: LG 스타일러 5벌 (드레스룸 ㄱ자 옷걸이와 간섭 없도록 배치)
  {
    uid: 'init-styler-101b',
    catalogId: 'lg-styler-5',
    xMm: 3340,
    zMm: -5820,
    rotationDeg: 0,
  },
  // 침실1: 한샘 유로 호텔침대 퀸 (Q)
  {
    uid: 'init-bed-queen-101b',
    catalogId: 'hanssem-bed-queen',
    xMm: -3350,
    zMm: 3750,
    rotationDeg: 180,
  },
  // 침실2: 한샘 조이 싱글 침대 (S) + 한샘 조이A 책상 1400
  {
    uid: 'init-bed-single-101b',
    catalogId: 'hanssem-bed-single',
    xMm: -7820,
    zMm: 3750,
    rotationDeg: 180,
  },
  {
    uid: 'init-desk-bed2-101b',
    catalogId: 'hanssem-desk-1400',
    xMm: -6250,
    zMm: 4520,
    rotationDeg: 180,
  },
  // 알파룸: 한샘 플렉스Z 컴퓨터 책상 + 메쉬 컴퓨터 의자 + 샘 3줄/2줄 책장
  {
    uid: 'init-comp-desk-alpha',
    catalogId: 'hanssem-computer-desk',
    xMm: 6200,
    zMm: -1920,
    rotationDeg: 0,
  },
  {
    uid: 'init-comp-chair-alpha',
    catalogId: 'hanssem-computer-chair',
    xMm: 6200,
    zMm: -1120,
    rotationDeg: 180,
  },
  {
    uid: 'init-shelf-800-alpha',
    catalogId: 'hanssem-bookshelf-800-3row',
    xMm: 7980,
    zMm: -580,
    rotationDeg: -90,
  },
  {
    uid: 'init-shelf-500-alpha',
    catalogId: 'hanssem-bookshelf-500-2row',
    xMm: 4650,
    zMm: -320,
    rotationDeg: 180,
  },
];

/**
 * 책상 위 거치 객체(surfaceMount === 'desk')의 바닥/책상 위 자동 높이(mm) 계산
 * - 책상 OBB 위에 있으면 해당 책상의 정확한 상판 높이(예: 플렉스Z 740, 조이A 720, 스크린데스크 상판 720 / 모니터선반 845) 반환
 * - 책상 밖이면 바닥(0mm) 반환
 */
function computeDeskSurfaceElevationMm(
  xMm: number,
  zMm: number,
  allItems: PlacedItem[],
  catalogList: CatalogItem[],
  excludeUid?: string,
): number {
  let bestHeight = 0;

  for (const other of allItems) {
    if (other.uid === excludeUid) continue;
    const otherCat = catalogList.find((c) => c.id === other.catalogId);
    if (!otherCat || !otherCat.id.includes('desk')) continue;

    const size = getEffectiveSizeMm(other, otherCat);
    const rad = degToRad(other.rotationDeg);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = xMm - other.xMm;
    const dz = zMm - other.zMm;
    // 월드 → 로컬 좌표 역변환
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    if (Math.abs(lx) <= size.w / 2 && Math.abs(lz) <= size.d / 2) {
      const baseElev = other.elevationMm ?? otherCat.elevationMm ?? 0;
      let surfaceY: number;
      if (otherCat.id === 'hanssem-screen-desk-1400') {
        const scaleH = otherCat.sizeMm.h > 0 ? size.h / otherCat.sizeMm.h : 1;
        const riserDepth = 230 * (otherCat.sizeMm.d > 0 ? size.d / otherCat.sizeMm.d : 1);
        // 스크린데스크 로컬 -Z가 후면(모니터 선반 845mm), 앞쪽은 메인 상판(720mm)
        surfaceY =
          lz <= -size.d / 2 + riserDepth
            ? Math.round(baseElev + 845 * scaleH)
            : Math.round(baseElev + 720 * scaleH);
      } else {
        surfaceY = Math.round(baseElev + size.h);
      }
      if (surfaceY > bestHeight) {
        bestHeight = surfaceY;
      }
    }
  }

  return bestHeight;
}

function createUid(): string {
  return `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadSavedItems(): PlacedItem[] {
  const validCatalogIds = new Set((catalogData as CatalogItem[]).map((c) => c.id));
  const keysToTry = [STORAGE_KEY, ...LEGACY_STORAGE_KEYS];

  for (const key of keysToTry) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<PlannerExportData>;
      if (Array.isArray(parsed.items)) {
        const allCatalog = catalogData as CatalogItem[];
        const filtered = parsed.items.filter(
          (i) => i && typeof i.catalogId === 'string' && validCatalogIds.has(i.catalogId),
        );
        const normalized = filtered.map((item) => {
          const cat = allCatalog.find((c) => c.id === item.catalogId);
          if (cat?.surfaceMount === 'desk') {
            return {
              ...item,
              elevationMm: computeDeskSurfaceElevationMm(
                item.xMm,
                item.zMm,
                filtered,
                allCatalog,
                item.uid,
              ),
            };
          }
          return item;
        });
        if (key !== STORAGE_KEY) {
          persistItems(defaultRoomData as RoomPlan, normalized);
        }
        return normalized;
      }
    } catch {
      // ignore storage errors
    }
  }
  return INITIAL_ITEMS;
}

interface UiPrefs {
  showCatalog: boolean;
  showInspector: boolean;
  showSpacePanel: boolean;
}

function loadUiPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UiPrefs>;
      return {
        showCatalog: parsed.showCatalog ?? true,
        showInspector: parsed.showInspector ?? true,
        showSpacePanel: parsed.showSpacePanel ?? false,
      };
    }
  } catch {
    // ignore
  }
  return { showCatalog: true, showInspector: true, showSpacePanel: false };
}

function saveUiPrefs(prefs: UiPrefs) {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function persistItems(room: RoomPlan, items: PlacedItem[]): string {
  const exportedAt = new Date().toISOString();
  try {
    const payload: PlannerExportData = {
      version: 1,
      exportedAt,
      room,
      items,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
  return exportedAt;
}

export interface WalkStartPoint {
  xMm: number;
  zMm: number;
  label: string;
  zoneId?: string | null;
  nonce: number;
}

export interface PlannerState {
  room: RoomPlan;
  catalog: CatalogItem[];
  items: PlacedItem[];
  selectedUid: string | null;
  selectedWallId: string | null;

  viewMode: ViewMode;
  interactionMode: InteractionMode;
  focusedZoneId: string | null;
  snapUnitMm: SnapUnitMm;
  snapToWallsAndItems: boolean;
  showClearance: boolean;
  showDistances: boolean;
  showGrid: boolean;
  showFloorplan: boolean;
  showCatalog: boolean;
  showInspector: boolean;
  showSpacePanel: boolean;
  lastSavedAt: string | null;
  openDoorIds: Record<string, boolean>;
  expandedItemUids: Record<string, boolean>;
  walkStartPoint: WalkStartPoint | null;
  showWalkStartPicker: boolean;
  isPickingWalkStart: boolean;

  isDragging: boolean;
  activeSnapGuides: SnapGuide[];

  past: PlacedItem[][];
  future: PlacedItem[][];

  // Actions
  selectItem: (uid: string | null) => void;
  selectWall: (wallId: string | null) => void;
  addItem: (catalogId: string, position?: { xMm: number; zMm: number }) => void;
  moveItem: (uid: string, xMm: number, zMm: number, recordHistory?: boolean) => void;
  commitHistorySnapshot: (previousItems: PlacedItem[]) => void;
  rotateItem: (uid: string, rotationDeg: number) => void;
  rotateItemBy: (uid: string, deltaDeg: number) => void;
  updateItem: (uid: string, patch: Partial<PlacedItem>) => void;
  removeItem: (uid: string) => void;
  duplicateItem: (uid: string) => void;

  setViewMode: (mode: ViewMode) => void;
  setInteractionMode: (mode: InteractionMode) => void;
  setFocusedZoneId: (zoneId: string | null) => void;
  setSnapUnitMm: (unit: SnapUnitMm) => void;
  toggleSnapToWallsAndItems: () => void;
  toggleShowClearance: () => void;
  toggleShowDistances: () => void;
  toggleShowGrid: () => void;
  toggleShowFloorplan: () => void;
  toggleShowCatalog: () => void;
  toggleShowInspector: () => void;
  toggleShowSpacePanel: () => void;
  toggleDoor: (wallId: string) => void;
  toggleAllDoors: () => void;
  toggleItemExpanded: (uid: string) => void;
  openWalkStartPicker: () => void;
  closeWalkStartPicker: () => void;
  setIsPickingWalkStart: (picking: boolean) => void;
  startWalkAtZone: (zoneId: string | null) => void;
  startWalkAtPoint: (xMm: number, zMm: number, label?: string) => void;

  setIsDragging: (dragging: boolean) => void;
  setActiveSnapGuides: (guides: SnapGuide[]) => void;

  undo: () => void;
  redo: () => void;
  exportPlanJson: () => string;
  importPlanJson: (jsonText: string) => { ok: boolean; error?: string };
  resetPlan: () => void;
}

const catalogList = catalogData as CatalogItem[];
const defaultRoom = defaultRoomData as RoomPlan;
const initialUiPrefs = loadUiPrefs();

export const usePlannerStore = create<PlannerState>((set, get) => ({
  room: defaultRoom,
  catalog: catalogList,
  items: loadSavedItems(),
  selectedUid: null,
  selectedWallId: null,

  viewMode: '3d',
  interactionMode: 'view',
  focusedZoneId: null,
  snapUnitMm: 50,
  snapToWallsAndItems: true,
  showClearance: true,
  showDistances: true,
  showGrid: true,
  showFloorplan: false,
  showCatalog: initialUiPrefs.showCatalog,
  showInspector: initialUiPrefs.showInspector,
  showSpacePanel: initialUiPrefs.showSpacePanel,
  lastSavedAt: null,
  openDoorIds: {},
  expandedItemUids: {},
  walkStartPoint: null,
  showWalkStartPicker: false,
  isPickingWalkStart: false,

  isDragging: false,
  activeSnapGuides: [],

  past: [],
  future: [],

  selectItem: (uid) =>
    set((s) => ({
      selectedUid: uid,
      selectedWallId: uid ? null : s.selectedWallId,
    })),

  selectWall: (wallId) =>
    set({
      selectedWallId: wallId,
      selectedUid: wallId ? null : null,
    }),

  addItem: (catalogId, position) => {
    const state = get();
    if (state.interactionMode === 'view') return;
    const cat = state.catalog.find((c) => c.id === catalogId);
    if (!cat) return;

    const viewCenter = getViewportCenterMm();
    const spawnX = position ? Math.round(position.xMm) : Math.round(viewCenter.xMm);
    const spawnZ = position ? Math.round(position.zMm) : Math.round(viewCenter.zMm);
    const spawnElev =
      cat.surfaceMount === 'desk'
        ? computeDeskSurfaceElevationMm(spawnX, spawnZ, state.items, state.catalog)
        : (cat.elevationMm ?? 0);

    const newItem: PlacedItem = {
      uid: createUid(),
      catalogId,
      xMm: spawnX,
      zMm: spawnZ,
      elevationMm: spawnElev,
      rotationDeg: 0,
    };

    const nextItems = [...state.items, newItem];
    const nextPast = [...state.past.slice(-(MAX_HISTORY - 1)), state.items];
    const lastSavedAt = persistItems(state.room, nextItems);

    set({
      items: nextItems,
      selectedUid: newItem.uid,
      past: nextPast,
      future: [],
      lastSavedAt,
    });
  },

  moveItem: (uid, xMm, zMm, recordHistory = false) => {
    const state = get();
    if (state.interactionMode === 'view') return;
    const rx = Math.round(xMm);
    const rz = Math.round(zMm);
    const nextItems = state.items.map((item) => {
      if (item.uid !== uid) return item;
      const cat = state.catalog.find((c) => c.id === item.catalogId);
      if (cat?.surfaceMount === 'desk') {
        const autoElev = computeDeskSurfaceElevationMm(
          rx,
          rz,
          state.items,
          state.catalog,
          uid,
        );
        return { ...item, xMm: rx, zMm: rz, elevationMm: autoElev };
      }
      return { ...item, xMm: rx, zMm: rz };
    });
    const lastSavedAt = persistItems(state.room, nextItems);

    if (recordHistory) {
      set({
        items: nextItems,
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
        future: [],
        lastSavedAt,
      });
    } else {
      set({ items: nextItems, lastSavedAt });
    }
  },

  commitHistorySnapshot: (previousItems) => {
    const state = get();
    set({
      past: [...state.past.slice(-(MAX_HISTORY - 1)), previousItems],
      future: [],
    });
  },

  rotateItem: (uid, rotationDeg) => {
    const state = get();
    if (state.interactionMode === 'view') return;
    const target = state.items.find((i) => i.uid === uid);
    if (!target || target.locked) return;

    const nextItems = state.items.map((item) =>
      item.uid === uid ? { ...item, rotationDeg: normalizeDeg(rotationDeg) } : item,
    );
    persistItems(state.room, nextItems);
    set({
      items: nextItems,
      past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
      future: [],
    });
  },

  rotateItemBy: (uid, deltaDeg) => {
    const state = get();
    const target = state.items.find((i) => i.uid === uid);
    if (!target || target.locked) return;
    state.rotateItem(uid, target.rotationDeg + deltaDeg);
  },

  updateItem: (uid, patch) => {
    const state = get();
    if (state.interactionMode === 'view') return;
    const nextItems = state.items.map((item) =>
      item.uid === uid
        ? {
            ...item,
            ...patch,
            rotationDeg:
              patch.rotationDeg !== undefined
                ? normalizeDeg(patch.rotationDeg)
                : item.rotationDeg,
          }
        : item,
    );
    persistItems(state.room, nextItems);
    set({
      items: nextItems,
      past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
      future: [],
    });
  },

  removeItem: (uid) => {
    const state = get();
    if (state.interactionMode === 'view') return;
    const target = state.items.find((i) => i.uid === uid);
    if (!target) return;

    const nextItems = state.items.filter((i) => i.uid !== uid);
    persistItems(state.room, nextItems);
    set({
      items: nextItems,
      selectedUid: state.selectedUid === uid ? null : state.selectedUid,
      past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
      future: [],
    });
  },

  duplicateItem: (uid) => {
    const state = get();
    if (state.interactionMode === 'view') return;
    const target = state.items.find((i) => i.uid === uid);
    if (!target) return;

    const nextX = target.xMm + 300;
    const nextZ = target.zMm + 300;
    const targetCat = state.catalog.find((c) => c.id === target.catalogId);
    const copy: PlacedItem = {
      ...target,
      uid: createUid(),
      xMm: nextX,
      zMm: nextZ,
      elevationMm:
        targetCat?.surfaceMount === 'desk'
          ? computeDeskSurfaceElevationMm(nextX, nextZ, state.items, state.catalog)
          : target.elevationMm,
      locked: false,
    };
    const nextItems = [...state.items, copy];
    persistItems(state.room, nextItems);
    set({
      items: nextItems,
      selectedUid: copy.uid,
      past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
      future: [],
    });
  },

  setViewMode: (viewMode) =>
    set((s) => ({
      viewMode,
      interactionMode: viewMode === 'walk' ? 'view' : s.interactionMode,
      showWalkStartPicker: false,
      isPickingWalkStart: false,
      isDragging: false,
      activeSnapGuides: [],
    })),
  setInteractionMode: (interactionMode) =>
    set({ interactionMode, isDragging: false, activeSnapGuides: [] }),
  setFocusedZoneId: (focusedZoneId) => set({ focusedZoneId }),
  setSnapUnitMm: (snapUnitMm) => set({ snapUnitMm }),
  toggleSnapToWallsAndItems: () =>
    set((s) => ({ snapToWallsAndItems: !s.snapToWallsAndItems })),
  toggleShowClearance: () => set((s) => ({ showClearance: !s.showClearance })),
  toggleShowDistances: () => set((s) => ({ showDistances: !s.showDistances })),
  toggleShowGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleShowFloorplan: () => set((s) => ({ showFloorplan: !s.showFloorplan })),
  toggleShowCatalog: () =>
    set((s) => {
      const next = !s.showCatalog;
      saveUiPrefs({
        showCatalog: next,
        showInspector: s.showInspector,
        showSpacePanel: s.showSpacePanel,
      });
      return { showCatalog: next };
    }),
  toggleShowInspector: () =>
    set((s) => {
      const next = !s.showInspector;
      saveUiPrefs({
        showCatalog: s.showCatalog,
        showInspector: next,
        showSpacePanel: s.showSpacePanel,
      });
      return { showInspector: next };
    }),
  toggleShowSpacePanel: () =>
    set((s) => {
      const next = !s.showSpacePanel;
      saveUiPrefs({
        showCatalog: s.showCatalog,
        showInspector: s.showInspector,
        showSpacePanel: next,
      });
      return { showSpacePanel: next };
    }),
  toggleDoor: (wallId) =>
    set((s) => ({
      openDoorIds: {
        ...s.openDoorIds,
        [wallId]: !s.openDoorIds[wallId],
      },
    })),
  toggleAllDoors: () =>
    set((s) => {
      const doorWalls = s.room.walls.filter((w) => w.type === 'door');
      const anyClosed = doorWalls.some((w) => !s.openDoorIds[w.id]);
      const next: Record<string, boolean> = {};
      for (const w of doorWalls) {
        next[w.id] = anyClosed;
      }
      return { openDoorIds: next };
    }),
  toggleItemExpanded: (uid) =>
    set((s) => ({
      expandedItemUids: {
        ...s.expandedItemUids,
        [uid]: !s.expandedItemUids[uid],
      },
    })),
  openWalkStartPicker: () =>
    set({
      showWalkStartPicker: true,
      isPickingWalkStart: false,
    }),
  closeWalkStartPicker: () =>
    set({
      showWalkStartPicker: false,
      isPickingWalkStart: false,
    }),
  setIsPickingWalkStart: (picking) =>
    set((s) => ({
      isPickingWalkStart: picking,
      showWalkStartPicker: false,
      // 둘러보기 상태에서 바닥 클릭으로 위치를 고를 때는 3D 시점으로 전환해 바닥을 클릭할 수 있게 함
      viewMode: picking && s.viewMode === 'walk' ? '3d' : s.viewMode,
      isDragging: false,
      activeSnapGuides: [],
    })),
  startWalkAtZone: (zoneId) =>
    set((s) => {
      const zone = zoneId ? s.room.zones?.find((z) => z.id === zoneId) : undefined;
      const xMm = zone ? Math.round(zone.xMm) : 3800;
      const zMm = zone ? Math.round(zone.zMm) : 2400;
      const label = zone?.name || '거실';
      return {
        viewMode: 'walk',
        interactionMode: 'view',
        focusedZoneId: zone ? zone.id : null,
        walkStartPoint: {
          xMm,
          zMm,
          label,
          zoneId: zone ? zone.id : null,
          nonce: Date.now(),
        },
        showWalkStartPicker: false,
        isPickingWalkStart: false,
        isDragging: false,
        activeSnapGuides: [],
      };
    }),
  startWalkAtPoint: (xMm, zMm, label = '지정 위치') =>
    set({
      viewMode: 'walk',
      interactionMode: 'view',
      focusedZoneId: null,
      walkStartPoint: {
        xMm: Math.round(xMm),
        zMm: Math.round(zMm),
        label,
        zoneId: null,
        nonce: Date.now(),
      },
      showWalkStartPicker: false,
      isPickingWalkStart: false,
      isDragging: false,
      activeSnapGuides: [],
    }),

  setIsDragging: (isDragging) =>
    set(isDragging ? { isDragging } : { isDragging, activeSnapGuides: [] }),
  setActiveSnapGuides: (activeSnapGuides) => set({ activeSnapGuides }),

  undo: () => {
    const state = get();
    if (state.past.length === 0) return;
    const previous = state.past[state.past.length - 1];
    const nextPast = state.past.slice(0, -1);
    persistItems(state.room, previous);
    set({
      items: previous,
      past: nextPast,
      future: [state.items, ...state.future].slice(0, MAX_HISTORY),
      selectedUid: previous.some((i) => i.uid === state.selectedUid)
        ? state.selectedUid
        : null,
    });
  },

  redo: () => {
    const state = get();
    if (state.future.length === 0) return;
    const next = state.future[0];
    const nextFuture = state.future.slice(1);
    persistItems(state.room, next);
    set({
      items: next,
      past: [...state.past, state.items].slice(-MAX_HISTORY),
      future: nextFuture,
      selectedUid: next.some((i) => i.uid === state.selectedUid)
        ? state.selectedUid
        : null,
    });
  },

  exportPlanJson: () => {
    const state = get();
    const payload: PlannerExportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      room: state.room,
      items: state.items,
    };
    return JSON.stringify(payload, null, 2);
  },

  importPlanJson: (jsonText) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<PlannerExportData>;
      if (!Array.isArray(parsed.items)) {
        return { ok: false, error: '유효한 배치안 JSON 형식이 아닙니다 (items 배열 누락).' };
      }
      const state = get();
      const nextRoom = parsed.room?.walls ? parsed.room : state.room;
      persistItems(nextRoom, parsed.items);
      set({
        room: nextRoom,
        items: parsed.items,
        selectedUid: null,
        past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
        future: [],
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'JSON 파싱에 실패했습니다.',
      };
    }
  },

  resetPlan: () => {
    const state = get();
    persistItems(defaultRoom, INITIAL_ITEMS);
    set({
      room: defaultRoom,
      items: INITIAL_ITEMS,
      selectedUid: null,
      past: [...state.past.slice(-(MAX_HISTORY - 1)), state.items],
      future: [],
    });
  },
}));
