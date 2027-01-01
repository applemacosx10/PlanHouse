export type Category = 'furniture' | 'appliance';

export type ViewMode = '2d' | '3d' | 'walk';

export type InteractionMode = 'edit' | 'view';

export type SnapUnitMm = 0 | 10 | 50 | 100;

export interface SizeMm {
  /** 가로 (X축, mm) */
  w: number;
  /** 깊이 (Z축, mm) */
  d: number;
  /** 높이 (Y축, mm) */
  h: number;
}

export interface ClearanceMm {
  /** 정면(+Z) 문·서랍 열림 및 사용 여유 공간 (mm) */
  front?: number;
  /** 뒷면(-Z) 벽 이격 / 배선·방열 여유 공간 (mm) */
  back?: number;
  /** 좌측(-X) 이격 공간 (mm) */
  left?: number;
  /** 우측(+X) 이격 공간 (mm) */
  right?: number;
}

export interface ExpandableConfig {
  /** GLB 내부에서 슬라이드 이동할 파츠 노드 이름 (예: Ceragem_Slide) */
  partName: string;
  /** 펼쳤을 때 로컬 +Z 방향으로 늘어나는 길이 (mm) */
  extendZMm: number;
  labelFolded?: string;
  labelExpanded?: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  brand?: string;
  modelCode?: string;
  category: Category;
  /** public/ 기준 경로 (예: /models/appliances/lg-dios-fridge-4d.glb). 미존재 시 sizeMm 프록시 박스로 렌더링 */
  modelPath?: string;
  /** 선택: 카탈로그 썸네일 이미지 경로 (미지정 시 /thumbnails/{id}.png 자동 참조) */
  thumbnailPath?: string;
  sizeMm: SizeMm;
  clearanceMm?: ClearanceMm;
  /** 선택: 보기 모드에서 클릭 시 한쪽으로 슬라이드 펼침 가능한 확장형 기기 설정 */
  expandable?: ExpandableConfig;
  /** 바닥으로부터의 기본 설치 높이 (mm, 예: 벽걸이 TV 900mm, 책상 위 모니터 720mm) */
  elevationMm?: number;
  /** 선택: 책상 상판 등 가구 위에 올려 배치하는 객체 여부 (책상 OBB 간섭 제외) */
  surfaceMount?: 'desk';
  /** 프록시 박스 및 카탈로그 스와치 색상 */
  color: string;
  description?: string;
}

export interface PlacedItem {
  uid: string;
  catalogId: string;
  /** 바닥 평면 X 좌표 (mm, 방 중앙 기준 0) */
  xMm: number;
  /** 바닥 평면 Z 좌표 (mm, 방 중앙 기준 0) */
  zMm: number;
  /** 바닥으로부터의 설치 높이 Y (mm, 벽걸이/직렬 설치용) */
  elevationMm?: number;
  /** 사용자 커스텀 치수 (mm). 미지정 시 catalogItem.sizeMm 사용 */
  customSizeMm?: SizeMm;
  /** Y축 바닥 회전 각도 (deg, 0 = +Z 정면) */
  rotationDeg: number;
  locked?: boolean;
  label?: string;
}

export interface DoorConfig {
  /** 'hinged' (여닫이) | 'sliding' (미닫이) | 'sliding-3' (3연동 중문) | 'sliding-sash' (2짝 발코니 슬라이드 샤시) */
  kind: 'hinged' | 'sliding' | 'sliding-3' | 'sliding-sash';
  /** 여닫이 경첩 위치: 'start' (startMm 쪽) | 'end' (endMm 쪽) */
  hingeSide?: 'start' | 'end';
  /** 여닫이 열리는 방향 (start->end 기준 로컬 Z): 1 (+Z 쪽) | -1 (-Z 쪽) */
  swingDir?: 1 | -1;
  /** 미닫이 열리는 방향 (start->end 기준 로컬 X): 1 (end 쪽) | -1 (start 쪽) */
  slideDir?: 1 | -1;
}

export interface Wall {
  id: string;
  label?: string;
  /** 시작점 [xMm, zMm] */
  startMm: [number, number];
  /** 끝점 [xMm, zMm] */
  endMm: [number, number];
  thicknessMm: number;
  heightMm: number;
  type?: 'wall' | 'window' | 'door';
  door?: DoorConfig;
}

export interface RoomZone {
  id: string;
  name: string;
  /** 중심 X 좌표 (mm) */
  xMm: number;
  /** 중심 Z 좌표 (mm) */
  zMm: number;
  widthMm: number;
  depthMm: number;
  floorType: 'wood' | 'porcelain' | 'tile' | 'balcony' | 'utility';
}

export interface FloorplanOverlay {
  image: string;
  widthMm: number;
  depthMm: number;
  offsetXMm: number;
  offsetZMm: number;
}

export interface BuiltInFixture {
  id: string;
  label: string;
  kind:
    | 'shoe-cabinet'
    | 'entrance-pantry'
    | 'pantry-shelves'
    | 'kitchen-counter'
    | 'kitchen-island'
    | 'fridge-overhead'
    | 'bathtub'
    | 'vanity'
    | 'toilet'
    | 'shower-booth'
    | 'closet-rack';
  /** 중심 X, Z (mm) */
  xMm: number;
  zMm: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  /** 선택: 대림바스 등 전용 .glb 모델 경로 */
  modelPath?: string;
  /** Y축 회전 각도 (deg, 기본 0 = +Z 정면) */
  rotationDeg?: number;
  /** 바닥으로부터의 높이 (mm, 상부장 등) */
  elevationMm?: number;
  /** 세부 옵션 (싱크볼 / 쿡탑 위치 등) */
  hasSink?: boolean;
  hasCooktop?: boolean;
}

export interface RoomPlan {
  id: string;
  name: string;
  widthMm: number;
  depthMm: number;
  ceilingHeightMm: number;
  /** 선택: 평면도 가이드 이미지 (public/floorplans/...) */
  floorplanImage?: string;
  /** 선택: 캘리브레이션된 평면도 오버레이 설정 */
  floorplanOverlay?: FloorplanOverlay;
  /** 선택: Blender에서 내보낸 방 전체 .glb 경로 */
  modelPath?: string;
  /** 공간별 바닥 재질 및 라벨 구역 */
  zones?: RoomZone[];
  /** 기본 빌트인 가구 (현관 신발장, 싱크대, 아일랜드 식탁 등) */
  builtIns?: BuiltInFixture[];
  walls: Wall[];
}

export interface SnapGuide {
  axis: 'x' | 'z';
  /** 가이드선 위치 (mm) */
  positionMm: number;
  /** 가이드선 시작/끝 (mm) */
  fromMm: number;
  toMm: number;
  source: 'wall' | 'item';
}

export interface DistanceMeasurement {
  id: string;
  fromMm: [number, number];
  toMm: [number, number];
  distanceMm: number;
  direction: 'left' | 'right' | 'front' | 'back';
  targetType: 'wall' | 'item';
  targetLabel?: string;
}

export interface PlannerExportData {
  version: 1;
  exportedAt: string;
  room: RoomPlan;
  items: PlacedItem[];
}
