import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem } from '../../types/planner';
import { getOBBAABB, wallToOBB } from '../../utils/collision';
import { degToRad, getEffectiveSizeMm, mToMm, mmToM } from '../../utils/units';

/** 현재 사용자가 보고 있는 화면 중앙의 바닥 좌표(mm) — 카탈로그 '+' 추가 시 스폰 위치로 사용 */
const liveViewportCenterMm = { xMm: 0, zMm: 0 };

export function getViewportCenterMm(): { xMm: number; zMm: number } {
  return { xMm: liveViewportCenterMm.xMm, zMm: liveViewportCenterMm.zMm };
}

interface CameraGoal {
  target: THREE.Vector3;
  position: THREE.Vector3;
  orthoZoom: number;
}

const EYE_HEIGHT_M = 1.62;
const WALK_SPEED_MPS = 2.4;
const SPRINT_SPEED_MPS = 4.0;
const PLAYER_RADIUS_MM = 220;

const PERSP_FOV_DEG = 42;
// 3D 원근 시야 높이와 2D 직교 줌 간 대칭 변환 계수 (기울기 여백 1.15배 반영)
const PERSP_HEIGHT_FACTOR =
  2 * Math.tan(THREE.MathUtils.degToRad(PERSP_FOV_DEG) / 2) * 1.15;
const MIN_ORTHO_ZOOM = 20;
const MAX_ORTHO_ZOOM = 240;
const MIN_3D_DISTANCE = 1.8;
const MAX_3D_DISTANCE = 42;
const DEFAULT_3D_DISTANCE = Math.hypot(14.5, 13.5);
const DEFAULT_3D_POLAR = Math.atan2(13.5, 14.5);

interface SavedViewState {
  targetX: number;
  targetY: number;
  targetZ: number;
  distance3d: number;
  polar3d: number;
  azimuth3d: number;
  orthoZoom: number;
}

function distanceToOrthoZoom(distanceM: number, viewportHeightPx: number): number {
  const h = Math.max(viewportHeightPx, 200);
  const raw = h / (Math.max(distanceM, MIN_3D_DISTANCE) * PERSP_HEIGHT_FACTOR);
  return THREE.MathUtils.clamp(raw, MIN_ORTHO_ZOOM, MAX_ORTHO_ZOOM);
}

function orthoZoomToDistance(zoom: number, viewportHeightPx: number): number {
  const h = Math.max(viewportHeightPx, 200);
  const raw = h / (Math.max(zoom, MIN_ORTHO_ZOOM) * PERSP_HEIGHT_FACTOR);
  return THREE.MathUtils.clamp(raw, MIN_3D_DISTANCE, MAX_3D_DISTANCE);
}

function compute3dPositionFromState(s: SavedViewState): [number, number, number] {
  const polar = THREE.MathUtils.clamp(s.polar3d, 0.35, 1.32);
  const sinP = Math.sin(polar);
  const cosP = Math.cos(polar);
  return [
    s.targetX + s.distance3d * sinP * Math.sin(s.azimuth3d),
    s.targetY + s.distance3d * cosP,
    s.targetZ + s.distance3d * sinP * Math.cos(s.azimuth3d),
  ];
}

interface WalkObstacleOBB {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
}

function pointInsideExpandedOBB(
  px: number,
  pz: number,
  obs: WalkObstacleOBB,
  radiusMm: number,
): boolean {
  const dx = px - obs.cx;
  const dz = pz - obs.cz;
  const lx = dx * obs.cos - dz * obs.sin;
  const lz = dx * obs.sin + dz * obs.cos;
  return (
    Math.abs(lx) < obs.halfW + radiusMm &&
    Math.abs(lz) < obs.halfD + radiusMm
  );
}

/**
 * 1인칭 사람 시점 워크스루(둘러보기) 컨트롤러
 * - WASD / 방향키: 전후좌우 이동 (Shift: 빠르게 이동)
 * - Q / E 또는 마우스 좌클릭 드래그: 360° 시점 회전
 * - 벽체 + 배치된 가구/가전 + 기본 빌트인 2D OBB 충돌 슬라이딩
 * - 상단 방 선택 바 클릭 시 해당 방 중앙 눈높이로 즉시 이동
 */
function FirstPersonWalkRig() {
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const walkStartPoint = usePlannerStore((s) => s.walkStartPoint);
  const zones = usePlannerStore((s) => s.room.zones);
  const walls = usePlannerStore((s) => s.room.walls);
  const builtIns = usePlannerStore((s) => s.room.builtIns);
  const items = usePlannerStore((s) => s.items);
  const catalog = usePlannerStore((s) => s.catalog);
  const { camera, gl } = useThree();

  const keysRef = useRef<Set<string>>(new Set());
  const yawRef = useRef<number>(Math.PI * 0.2); // 거실에서 주방/복도 쪽 바라보기
  const pitchRef = useRef<number>(-0.04);
  const lookDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // 벽체 충돌용 AABB (문 개구부는 통과 가능)
  const wallBoxes = useMemo(() => {
    return walls
      .filter((w) => w.type !== 'door')
      .map((w) => getOBBAABB(wallToOBB(w)));
  }, [walls]);

  // 배치된 가구·가전 + 기본 빌트인 충돌용 회전 OBB (머리 위 1,850mm 이상 상부장 제외)
  const objectObstacles = useMemo<WalkObstacleOBB[]>(() => {
    const catalogMap = new Map<string, CatalogItem>();
    for (const c of catalog) catalogMap.set(c.id, c);

    const list: WalkObstacleOBB[] = [];

    for (const item of items) {
      const cat = catalogMap.get(item.catalogId);
      if (!cat) continue;
      const elev = item.elevationMm ?? cat.elevationMm ?? 0;
      if (elev >= 1850) continue;
      const size = getEffectiveSizeMm(item, cat);
      const rad = degToRad(item.rotationDeg);
      list.push({
        cx: item.xMm,
        cz: item.zMm,
        halfW: size.w / 2,
        halfD: size.d / 2,
        cos: Math.cos(rad),
        sin: Math.sin(rad),
      });
    }

    for (const b of builtIns ?? []) {
      if ((b.elevationMm ?? 0) >= 1850) continue;
      const rad = degToRad(b.rotationDeg ?? 0);
      list.push({
        cx: b.xMm,
        cz: b.zMm,
        halfW: b.widthMm / 2,
        halfD: b.depthMm / 2,
        cos: Math.cos(rad),
        sin: Math.sin(rad),
      });
    }

    return list;
  }, [items, catalog, builtIns]);

  // 시작 위치(방 선택 또는 바닥 클릭) 변경 시 해당 지점 눈높이로 배치
  useEffect(() => {
    if (walkStartPoint) {
      camera.position.set(mmToM(walkStartPoint.xMm), EYE_HEIGHT_M, mmToM(walkStartPoint.zMm));
    } else {
      const zone = focusedZoneId ? zones?.find((z) => z.id === focusedZoneId) : undefined;
      if (zone) {
        camera.position.set(mmToM(zone.xMm), EYE_HEIGHT_M, mmToM(zone.zMm));
      } else {
        // 기본 시작점: 거실 중앙 부근
        camera.position.set(3.8, EYE_HEIGHT_M, 2.4);
      }
    }
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitchRef.current, yawRef.current, 0);
  }, [camera, walkStartPoint?.nonce]);

  // 둘러보기 도중 상단 방 선택 바(RoomFocusBar) 클릭 시 해당 방 중앙으로 이동
  const prevFocusedZoneRef = useRef(focusedZoneId);
  useEffect(() => {
    if (prevFocusedZoneRef.current === focusedZoneId) return;
    prevFocusedZoneRef.current = focusedZoneId;
    if (!focusedZoneId) return;
    const zone = zones?.find((z) => z.id === focusedZoneId);
    if (!zone) return;
    camera.position.set(mmToM(zone.xMm), EYE_HEIGHT_M, mmToM(zone.zMm));
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitchRef.current, yawRef.current, 0);
  }, [camera, focusedZoneId, zones]);

  // 키보드 & 마우스 드래그 시점 회전 이벤트 등록
  useEffect(() => {
    const dom = gl.domElement;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (
        [
          'w',
          'a',
          's',
          'd',
          'q',
          'e',
          'shift',
          'arrowup',
          'arrowdown',
          'arrowleft',
          'arrowright',
        ].includes(key)
      ) {
        keysRef.current.add(key);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
      lookDragRef.current.active = false;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      lookDragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!lookDragRef.current.active) return;
      const dx = e.clientX - lookDragRef.current.lastX;
      const dy = e.clientY - lookDragRef.current.lastY;
      lookDragRef.current.lastX = e.clientX;
      lookDragRef.current.lastY = e.clientY;

      yawRef.current -= dx * 0.0045;
      pitchRef.current = THREE.MathUtils.clamp(
        pitchRef.current - dy * 0.0035,
        -Math.PI * 0.38,
        Math.PI * 0.38,
      );
    };

    const onPointerUp = () => {
      lookDragRef.current.active = false;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('contextmenu', onContextMenu);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('contextmenu', onContextMenu);
    };
  }, [gl]);

  const isBlocked = (curXM: number, curZM: number, nextXM: number, nextZM: number): boolean => {
    const curX = curXM * 1000;
    const curZ = curZM * 1000;
    const px = nextXM * 1000;
    const pz = nextZM * 1000;

    // 1) 벽체 충돌 검사
    for (let i = 0; i < wallBoxes.length; i++) {
      const b = wallBoxes[i];
      if (
        px > b.minX - PLAYER_RADIUS_MM &&
        px < b.maxX + PLAYER_RADIUS_MM &&
        pz > b.minZ - PLAYER_RADIUS_MM &&
        pz < b.maxZ + PLAYER_RADIUS_MM
      ) {
        return true;
      }
    }

    // 2) 배치된 가구·가전 및 빌트인 충돌 검사
    // (이미 내부에 스폰된 경우에는 빠져나올 수 있도록 새로 진입할 때만 차단)
    for (let i = 0; i < objectObstacles.length; i++) {
      const obs = objectObstacles[i];
      if (
        pointInsideExpandedOBB(px, pz, obs, PLAYER_RADIUS_MM) &&
        !pointInsideExpandedOBB(curX, curZ, obs, PLAYER_RADIUS_MM)
      ) {
        return true;
      }
    }

    return false;
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const keys = keysRef.current;

    // Q/E 키로 좌우 시점 회전
    if (keys.has('q')) yawRef.current += dt * 1.6;
    if (keys.has('e')) yawRef.current -= dt * 1.6;

    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitchRef.current, yawRef.current, 0);

    let forwardInput = 0;
    let rightInput = 0;
    if (keys.has('w') || keys.has('arrowup')) forwardInput += 1;
    if (keys.has('s') || keys.has('arrowdown')) forwardInput -= 1;
    if (keys.has('d') || keys.has('arrowright')) rightInput += 1;
    if (keys.has('a') || keys.has('arrowleft')) rightInput -= 1;

    if (forwardInput !== 0 || rightInput !== 0) {
      const speed = keys.has('shift') ? SPRINT_SPEED_MPS : WALK_SPEED_MPS;
      const forwardX = -Math.sin(yawRef.current);
      const forwardZ = -Math.cos(yawRef.current);
      const rightX = Math.cos(yawRef.current);
      const rightZ = -Math.sin(yawRef.current);

      let moveX = forwardX * forwardInput + rightX * rightInput;
      let moveZ = forwardZ * forwardInput + rightZ * rightInput;
      const len = Math.hypot(moveX, moveZ);
      if (len > 0) {
        moveX = (moveX / len) * speed * dt;
        moveZ = (moveZ / len) * speed * dt;

        // X/Z 분리 충돌 체크로 벽면·가구 외곽 슬라이딩 지원
        const nextX = camera.position.x + moveX;
        if (!isBlocked(camera.position.x, camera.position.z, nextX, camera.position.z)) {
          camera.position.x = nextX;
        }
        const nextZ = camera.position.z + moveZ;
        if (!isBlocked(camera.position.x, camera.position.z, camera.position.x, nextZ)) {
          camera.position.z = nextZ;
        }
      }
    }

    camera.position.y = EYE_HEIGHT_M;
    // 둘러보기 모드에서는 시선 1.5m 앞 바닥을 현재 화면 중앙으로 기록
    const lookX = camera.position.x - Math.sin(yawRef.current) * 1.5;
    const lookZ = camera.position.z - Math.cos(yawRef.current) * 1.5;
    liveViewportCenterMm.xMm = Math.round(mToMm(lookX));
    liveViewportCenterMm.zMm = Math.round(mToMm(lookZ));
  });

  return null;
}

/**
 * 2D Orthographic(Top) ↔ 3D Perspective ↔ 1인칭 둘러보기(Walk) 카메라 리그
 * - 3D ↔ 2D 전환 시 현재 보고 있는 위치(target)와 확대 배율을 그대로 유지
 */
export function CameraRig() {
  const viewMode = usePlannerStore((s) => s.viewMode);
  const isDragging = usePlannerStore((s) => s.isDragging);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const walkStartPoint = usePlannerStore((s) => s.walkStartPoint);
  const zones = usePlannerStore((s) => s.room.zones);

  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const goalRef = useRef<CameraGoal | null>(null);
  const { camera, size } = useThree();
  const viewportHeightRef = useRef(size.height);
  viewportHeightRef.current = size.height;

  const savedViewRef = useRef<SavedViewState>({
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    distance3d: DEFAULT_3D_DISTANCE,
    polar3d: DEFAULT_3D_POLAR,
    azimuth3d: 0,
    orthoZoom: 46,
  });
  const appliedModeRef = useRef(viewMode);
  const prevFocusedZoneRef = useRef(focusedZoneId);

  // 1) 뷰 모드(2D ↔ 3D ↔ Walk) 전환 시 직전 시점(위치·배율)을 새 카메라에 즉시 동기화
  useEffect(() => {
    if (viewMode === 'walk') {
      goalRef.current = null;
      appliedModeRef.current = 'walk';
      return;
    }

    const isOrtho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
    const isPersp = (camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    // 새 카메라 인스턴스가 아직 마운트되기 전이라면 다음 렌더에서 적용
    if (viewMode === '2d' && !isOrtho) return;
    if (viewMode === '3d' && !isPersp) return;

    const controls = controlsRef.current;
    if (!controls) return;

    // 1인칭 둘러보기에서 빠져나온 경우: 시선 앞 바닥 위치로 자연스럽게 착지
    if (appliedModeRef.current === 'walk') {
      savedViewRef.current.targetX = mmToM(liveViewportCenterMm.xMm);
      savedViewRef.current.targetY = 0.25;
      savedViewRef.current.targetZ = mmToM(liveViewportCenterMm.zMm);
      savedViewRef.current.distance3d = 5.5;
      savedViewRef.current.orthoZoom = distanceToOrthoZoom(5.5, viewportHeightRef.current);
    }

    const s = savedViewRef.current;
    goalRef.current = null;

    if (viewMode === '2d') {
      const ortho = camera as THREE.OrthographicCamera;
      controls.target.set(s.targetX, 0, s.targetZ);
      ortho.position.set(s.targetX, 26, s.targetZ);
      ortho.zoom = THREE.MathUtils.clamp(s.orthoZoom, MIN_ORTHO_ZOOM, MAX_ORTHO_ZOOM);
      ortho.updateProjectionMatrix();
      controls.update();
    } else {
      const [px, py, pz] = compute3dPositionFromState(s);
      controls.target.set(s.targetX, s.targetY, s.targetZ);
      camera.position.set(px, py, pz);
      controls.update();
    }

    appliedModeRef.current = viewMode;
  }, [viewMode, camera]);

  // 2) 상단 공간 선택 바(RoomFocusBar)에서 방을 변경하거나 '전체 보기'를 누른 경우에만 이동
  useEffect(() => {
    if (prevFocusedZoneRef.current === focusedZoneId) return;
    prevFocusedZoneRef.current = focusedZoneId;

    if (viewMode === 'walk') {
      goalRef.current = null;
      return;
    }

    const zone = focusedZoneId ? zones?.find((z) => z.id === focusedZoneId) : undefined;

    if (zone) {
      const cx = mmToM(zone.xMm);
      const cz = mmToM(zone.zMm);
      const spanM = Math.max(mmToM(zone.widthMm), mmToM(zone.depthMm), 2.4);

      if (viewMode === '2d') {
        const targetZoom = Math.min(200, Math.max(70, Math.round(460 / spanM)));
        goalRef.current = {
          target: new THREE.Vector3(cx, 0, cz),
          position: new THREE.Vector3(cx, 26, cz),
          orthoZoom: targetZoom,
        };
      } else {
        const dist = Math.max(3.6, spanM * 1.15);
        goalRef.current = {
          target: new THREE.Vector3(cx, 0.4, cz),
          position: new THREE.Vector3(cx + dist * 0.25, dist * 1.05, cz + dist * 0.95),
          orthoZoom: distanceToOrthoZoom(dist, size.height),
        };
      }
    } else {
      if (viewMode === '2d') {
        goalRef.current = {
          target: new THREE.Vector3(0, 0, 0),
          position: new THREE.Vector3(0, 26, 0),
          orthoZoom: 46,
        };
      } else {
        goalRef.current = {
          target: new THREE.Vector3(0, 0, 0),
          position: new THREE.Vector3(0, 14.5, 13.5),
          orthoZoom: 46,
        };
      }
    }
  }, [focusedZoneId, viewMode, zones, size.height]);

  useFrame((_, delta) => {
    if (viewMode === 'walk') return;
    const controls = controlsRef.current;
    if (!controls) return;

    const goal = goalRef.current;
    if (goal) {
      const alpha = Math.min(1, delta * 7);
      controls.target.lerp(goal.target, alpha);
      camera.position.lerp(goal.position, alpha);

      let zoomDone = true;
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const ortho = camera as THREE.OrthographicCamera;
        ortho.zoom = THREE.MathUtils.lerp(ortho.zoom, goal.orthoZoom, alpha);
        ortho.updateProjectionMatrix();
        zoomDone = Math.abs(ortho.zoom - goal.orthoZoom) < 0.35;
      }

      controls.update();

      if (
        controls.target.distanceTo(goal.target) < 0.02 &&
        camera.position.distanceTo(goal.position) < 0.04 &&
        zoomDone
      ) {
        controls.target.copy(goal.target);
        camera.position.copy(goal.position);
        if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
          const ortho = camera as THREE.OrthographicCamera;
          ortho.zoom = goal.orthoZoom;
          ortho.updateProjectionMatrix();
        }
        controls.update();
        goalRef.current = null;
      }
    }

    liveViewportCenterMm.xMm = Math.round(mToMm(controls.target.x));
    liveViewportCenterMm.zMm = Math.round(mToMm(controls.target.z));

    // 현재 카메라 모드가 동기화 완료된 상태에서만 실시간 시점 저장
    if (appliedModeRef.current === viewMode) {
      const s = savedViewRef.current;
      s.targetX = controls.target.x;
      s.targetZ = controls.target.z;

      if (viewMode === '2d' && (camera as THREE.OrthographicCamera).isOrthographicCamera) {
        const ortho = camera as THREE.OrthographicCamera;
        s.orthoZoom = ortho.zoom;
        s.distance3d = orthoZoomToDistance(ortho.zoom, size.height);
      } else if (viewMode === '3d' && (camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        s.targetY = controls.target.y;
        const dx = camera.position.x - controls.target.x;
        const dy = camera.position.y - controls.target.y;
        const dz = camera.position.z - controls.target.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > 0.05) {
          s.distance3d = THREE.MathUtils.clamp(dist, MIN_3D_DISTANCE, MAX_3D_DISTANCE);
          s.polar3d = Math.acos(THREE.MathUtils.clamp(dy / dist, -1, 1));
          s.azimuth3d = Math.atan2(dx, dz);
          s.orthoZoom = distanceToOrthoZoom(s.distance3d, size.height);
        }
      }
    }
  });

  if (viewMode === 'walk') {
    const initX = walkStartPoint ? mmToM(walkStartPoint.xMm) : 3.8;
    const initZ = walkStartPoint ? mmToM(walkStartPoint.zMm) : 2.4;
    return (
      <>
        <PerspectiveCamera
          makeDefault
          position={[initX, EYE_HEIGHT_M, initZ]}
          fov={62}
          near={0.08}
          far={120}
        />
        <FirstPersonWalkRig />
      </>
    );
  }

  const initSaved = savedViewRef.current;
  const init3dPos = compute3dPositionFromState(initSaved);

  return (
    <>
      {viewMode === '2d' ? (
        <OrthographicCamera
          makeDefault
          position={[initSaved.targetX, 26, initSaved.targetZ]}
          zoom={THREE.MathUtils.clamp(initSaved.orthoZoom, MIN_ORTHO_ZOOM, MAX_ORTHO_ZOOM)}
          near={0.1}
          far={120}
        />
      ) : (
        <PerspectiveCamera
          makeDefault
          position={init3dPos}
          fov={PERSP_FOV_DEG}
          near={0.1}
          far={150}
        />
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enabled={!isDragging}
        enableRotate={viewMode === '3d'}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={viewMode === '3d' ? Math.PI / 2 - 0.04 : 0}
        minPolarAngle={0}
        minDistance={MIN_3D_DISTANCE}
        maxDistance={MAX_3D_DISTANCE}
        minZoom={MIN_ORTHO_ZOOM}
        maxZoom={MAX_ORTHO_ZOOM}
        onStart={() => {
          goalRef.current = null;
        }}
      />
    </>
  );
}
