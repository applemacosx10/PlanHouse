import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { Edges, Html, useGLTF } from '@react-three/drei';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem, ExpandableConfig, PlacedItem } from '../../types/planner';
import { computeSnappedPosition } from '../../utils/snapping';
import { isEmbeddedAsset, resolveAssetUrl } from '../../utils/assetUrl';
import { degToRad, getEffectiveSizeMm, mToMm, mmToM } from '../../utils/units';
import { ClearanceGuide } from './ClearanceGuide';

const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/**
 * Vite dev server는 존재하지 않는 파일에도 index.html(200 OK)을 반환할 수 있으므로
 * Content-Type이 HTML이 아닌 실제 바이너리(.glb)일 때만 useGLTF 로더를 활성화합니다.
 */
const glbAvailabilityCache = new Map<string, boolean>();

function useGlbAvailable(modelPath?: string): boolean {
  const [available, setAvailable] = useState<boolean>(() => {
    if (!modelPath) return false;
    if (isEmbeddedAsset(modelPath)) return true;
    return glbAvailabilityCache.get(modelPath) === true;
  });

  useEffect(() => {
    if (!modelPath) {
      setAvailable(false);
      return;
    }
    if (isEmbeddedAsset(modelPath)) {
      setAvailable(true);
      return;
    }
    if (glbAvailabilityCache.has(modelPath)) {
      setAvailable(glbAvailabilityCache.get(modelPath) === true);
      return;
    }

    let cancelled = false;
    fetch(modelPath, { method: 'HEAD' })
      .then((res) => {
        const contentType = res.headers.get('content-type') ?? '';
        const isGlb =
          res.ok &&
          !contentType.includes('text/html') &&
          !contentType.includes('text/plain');
        glbAvailabilityCache.set(modelPath, isGlb);
        if (!cancelled) setAvailable(isGlb);
      })
      .catch(() => {
        glbAvailabilityCache.set(modelPath, false);
        if (!cancelled) setAvailable(false);
      });

    return () => {
      cancelled = true;
    };
  }, [modelPath]);

  return available;
}

function LoadedGlbModel({
  modelPath,
  expectedSizeMm,
  expandable,
  isExpanded,
}: {
  modelPath: string;
  expectedSizeMm: CatalogItem['sizeMm'];
  expandable?: ExpandableConfig;
  isExpanded?: boolean;
}) {
  const resolvedUrl = resolveAssetUrl(modelPath);
  const { scene } = useGLTF(resolvedUrl);
  const cloned = useMemo(() => scene.clone(true), [scene]);
  const slidePartRef = useRef<THREE.Object3D | null>(null);
  const baseZRef = useRef<number>(0);

  useEffect(() => {
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    if (expandable) {
      const targetPart = cloned.getObjectByName(expandable.partName) ?? null;
      slidePartRef.current = targetPart;
      baseZRef.current = targetPart ? targetPart.position.z : 0;
    } else {
      slidePartRef.current = null;
      baseZRef.current = 0;
    }

    // 체크리스트 E: Box3 치수 검증 (±1mm 초과 오차 시 콘솔 경고)
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    box.getSize(size);
    const actualW = Math.round(size.x * 1000);
    const actualH = Math.round(size.y * 1000);
    const actualD = Math.round(size.z * 1000);

    if (
      Math.abs(actualW - expectedSizeMm.w) > 1 ||
      Math.abs(actualD - expectedSizeMm.d) > 1 ||
      Math.abs(actualH - expectedSizeMm.h) > 1
    ) {
      console.warn(
        `[GLB Size Check] ${modelPath}: Box3(${actualW}×${actualD}×${actualH}mm) vs catalog(${expectedSizeMm.w}×${expectedSizeMm.d}×${expectedSizeMm.h}mm)`,
      );
    }
  }, [cloned, expectedSizeMm, modelPath, expandable]);

  useFrame((_, delta) => {
    if (!expandable || !slidePartRef.current) return;
    const targetZ = baseZRef.current + (isExpanded ? mmToM(expandable.extendZMm) : 0);
    const curZ = slidePartRef.current.position.z;
    if (Math.abs(targetZ - curZ) > 0.0005) {
      slidePartRef.current.position.z = THREE.MathUtils.lerp(
        curZ,
        targetZ,
        Math.min(1, delta * 8),
      );
    } else if (curZ !== targetZ) {
      slidePartRef.current.position.z = targetZ;
    }
  });

  return <primitive object={cloned} />;
}

/**
 * .glb 모델이 아직 없을 때 sizeMm 실측 치수로 렌더링되는 프록시 메쉬
 * 정면(+Z) 방향 표시바를 포함해 문/서랍 방향을 직관적으로 확인할 수 있습니다.
 */
function ProxyBoxModel({
  catalogItem,
  selected,
  hasCollision,
}: {
  catalogItem: CatalogItem;
  selected: boolean;
  hasCollision: boolean;
}) {
  const w = mmToM(catalogItem.sizeMm.w);
  const d = mmToM(catalogItem.sizeMm.d);
  const h = mmToM(catalogItem.sizeMm.h);

  const fillColor = hasCollision
    ? '#fca5a5'
    : selected
      ? '#bfdbfe'
      : catalogItem.color;

  const edgeColor = hasCollision
    ? '#dc2626'
    : selected
      ? '#2563eb'
      : '#475569';

  return (
    <group>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial
          color={fillColor}
          roughness={0.65}
          metalness={catalogItem.category === 'appliance' ? 0.25 : 0.05}
        />
        <Edges threshold={15} color={edgeColor} />
      </mesh>

      {/* 정면(+Z) 방향 표시 띠 */}
      <mesh position={[0, Math.min(h - 0.04, 0.06), d / 2 + 0.003]}>
        <boxGeometry args={[Math.min(w * 0.55, 0.48), 0.025, 0.006]} />
        <meshBasicMaterial color={hasCollision ? '#dc2626' : '#0284c7'} />
      </mesh>
    </group>
  );
}

interface FurnitureItemProps {
  item: PlacedItem;
  catalogItem: CatalogItem;
  catalogMap: Map<string, CatalogItem>;
  hasCollision: boolean;
}

export function FurnitureItem({
  item,
  catalogItem,
  catalogMap,
  hasCollision,
}: FurnitureItemProps) {
  const selectedUid = usePlannerStore((s) => s.selectedUid);
  const showClearance = usePlannerStore((s) => s.showClearance);
  const viewMode = usePlannerStore((s) => s.viewMode);
  const interactionMode = usePlannerStore((s) => s.interactionMode);
  const selectItem = usePlannerStore((s) => s.selectItem);
  const moveItem = usePlannerStore((s) => s.moveItem);
  const commitHistorySnapshot = usePlannerStore((s) => s.commitHistorySnapshot);
  const setIsDragging = usePlannerStore((s) => s.setIsDragging);
  const setActiveSnapGuides = usePlannerStore((s) => s.setActiveSnapGuides);
  const isExpanded = usePlannerStore((s) => Boolean(s.expandedItemUids[item.uid]));
  const toggleItemExpanded = usePlannerStore((s) => s.toggleItemExpanded);

  const { gl } = useThree();
  const isSelected = selectedUid === item.uid;
  const glbAvailable = useGlbAvailable(catalogItem.modelPath);
  const wasSelectedOnDownRef = useRef(false);

  const dragStateRef = useRef<{
    active: boolean;
    offsetXMm: number;
    offsetZMm: number;
    startItems: PlacedItem[];
    moved: boolean;
  } | null>(null);

  const intersectionPoint = useMemo(() => new THREE.Vector3(), []);

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    // 1인칭 둘러보기 모드에서는 마우스 드래그가 시점 회전에 쓰이므로 객체 드래그 패스
    if (viewMode === 'walk') return;
    // 편집/보기 모드 모두 마우스 왼쪽 클릭(button === 0)에만 반응 (우클릭은 카메라 이동용으로 패스)
    if (e.button !== 0) return;

    e.stopPropagation();
    wasSelectedOnDownRef.current = isSelected;
    selectItem(item.uid);

    // 보기 모드이거나 잠긴 객체는 선택만 허용하고 드래그 이동 차단
    if (interactionMode === 'view' || item.locked) return;

    if (!e.ray.intersectPlane(FLOOR_PLANE, intersectionPoint)) return;

    const hitXMm = mToMm(intersectionPoint.x);
    const hitZMm = mToMm(intersectionPoint.z);

    dragStateRef.current = {
      active: true,
      offsetXMm: item.xMm - hitXMm,
      offsetZMm: item.zMm - hitZMm,
      startItems: usePlannerStore.getState().items,
      moved: false,
    };

    setIsDragging(true);
    gl.domElement.style.cursor = 'grabbing';
    (e.target as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active) return;

    e.stopPropagation();
    if (!e.ray.intersectPlane(FLOOR_PLANE, intersectionPoint)) return;

    const rawXMm = mToMm(intersectionPoint.x) + drag.offsetXMm;
    const rawZMm = mToMm(intersectionPoint.z) + drag.offsetZMm;

    const state = usePlannerStore.getState();
    const snapped = computeSnappedPosition(
      rawXMm,
      rawZMm,
      item,
      catalogItem,
      state.items,
      catalogMap,
      state.room.walls,
      state.snapUnitMm,
      state.snapToWallsAndItems,
    );

    if (snapped.xMm !== item.xMm || snapped.zMm !== item.zMm) {
      drag.moved = true;
      moveItem(item.uid, snapped.xMm, snapped.zMm, false);
    }
    setActiveSnapGuides(snapped.guides);
  };

  const endDrag = (e: ThreeEvent<PointerEvent>) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.active) return;

    e.stopPropagation();
    if (drag.moved) {
      commitHistorySnapshot(drag.startItems);
    }
    dragStateRef.current = null;
    setIsDragging(false);
    setActiveSnapGuides([]);
    gl.domElement.style.cursor = 'auto';
  };

  const posX = mmToM(item.xMm);
  const posZ = mmToM(item.zMm);
  const effectiveSize = getEffectiveSizeMm(item, catalogItem);
  const scaleX = catalogItem.sizeMm.w > 0 ? effectiveSize.w / catalogItem.sizeMm.w : 1;
  const scaleY = catalogItem.sizeMm.h > 0 ? effectiveSize.h / catalogItem.sizeMm.h : 1;
  const scaleZ = catalogItem.sizeMm.d > 0 ? effectiveSize.d / catalogItem.sizeMm.d : 1;
  const elevationMm = item.elevationMm ?? catalogItem.elevationMm ?? 0;
  const elevationM = mmToM(elevationMm);
  const rotY = degToRad(item.rotationDeg);
  const labelHeight =
    elevationM + mmToM(effectiveSize.h) + (viewMode === '2d' ? 0.05 : 0.12);
  const extraExtendM =
    isExpanded && catalogItem.expandable
      ? mmToM(catalogItem.expandable.extendZMm) * scaleZ
      : 0;

  return (
    <group
      position={[posX, 0, posZ]}
      rotation={[0, rotY, 0]}
      onClick={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        if (
          viewMode !== 'walk' &&
          interactionMode === 'view' &&
          catalogItem.expandable &&
          wasSelectedOnDownRef.current
        ) {
          toggleItemExpanded(item.uid);
          return;
        }
        selectItem(item.uid);
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (!usePlannerStore.getState().isDragging) {
          gl.domElement.style.cursor =
            interactionMode === 'view'
              ? 'pointer'
              : item.locked
                ? 'not-allowed'
                : 'grab';
        }
      }}
      onPointerOut={() => {
        if (!usePlannerStore.getState().isDragging) {
          gl.domElement.style.cursor = 'auto';
        }
      }}
    >
      <group position={[0, elevationM, 0]} scale={[scaleX, scaleY, scaleZ]}>
        {glbAvailable && catalogItem.modelPath ? (
          <Suspense
            fallback={
              <ProxyBoxModel
                catalogItem={catalogItem}
                selected={isSelected}
                hasCollision={hasCollision}
              />
            }
          >
            <LoadedGlbModel
              modelPath={catalogItem.modelPath}
              expectedSizeMm={catalogItem.sizeMm}
              expandable={catalogItem.expandable}
              isExpanded={isExpanded}
            />
          </Suspense>
        ) : (
          <ProxyBoxModel
            catalogItem={catalogItem}
            selected={isSelected}
            hasCollision={hasCollision}
          />
        )}
      </group>

      {/* 선택 바닥 링 / 하이라이트 */}
      {isSelected && (
        <mesh position={[0, 0.005, extraExtendM / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry
            args={[
              mmToM(effectiveSize.w) + 0.06,
              mmToM(effectiveSize.d) + extraExtendM + 0.06,
            ]}
          />
          <meshBasicMaterial
            color={hasCollision ? '#ef4444' : '#3b82f6'}
            transparent
            opacity={0.22}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* 문·서랍 열림 반경 및 벽 이격 가이드 (보기 모드에서는 숨김) */}
      {showClearance && interactionMode !== 'view' && (
        <ClearanceGuide
          sizeMm={effectiveSize}
          clearanceMm={catalogItem.clearanceMm}
          selected={isSelected}
        />
      )}

      {/* 3D 뷰에서 선택된 객체만 라벨 표시 (2D 평면뷰·1인칭 둘러보기에서는 숨김) */}
      {viewMode === '3d' && isSelected && (
        <Html
          position={[0, labelHeight, extraExtendM / 2]}
          center
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          <div
            className={`scene-item-badge ${isSelected ? 'selected' : ''} ${
              hasCollision ? 'collision' : ''
            }`}
          >
            <span>{item.label ?? catalogItem.name}</span>
            {isSelected && catalogItem.expandable && interactionMode === 'view' && (
              <span className="scene-item-subbadge">
                {isExpanded ? '펼침 · 클릭하여 접기' : '접힘 · 클릭하여 펼치기'}
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}
