import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { CatalogItem } from '../../types/planner';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { detectItemCollisions } from '../../utils/collision';
import { mToMm } from '../../utils/units';
import { CameraRig } from './CameraRig';
import { DistanceLines } from './DistanceLines';
import { FurnitureItem } from './FurnitureItem';
import { GridAndSnap } from './GridAndSnap';
import { RoomScene } from './RoomScene';
import { RoomFocusBar } from '../ui/RoomFocusBar';
import { RoomSpacePanel } from '../ui/RoomSpacePanel';
import { WalkStartPicker } from '../ui/WalkStartPicker';

function WalkFloorPickOverlay() {
  const isPickingWalkStart = usePlannerStore((s) => s.isPickingWalkStart);
  const startWalkAtPoint = usePlannerStore((s) => s.startWalkAtPoint);
  const zones = usePlannerStore((s) => s.room.zones);
  const { gl } = useThree();
  const [hoverPos, setHoverPos] = useState<[number, number] | null>(null);

  useEffect(() => {
    if (!isPickingWalkStart) {
      setHoverPos(null);
      return;
    }
    gl.domElement.style.cursor = 'crosshair';
    return () => {
      gl.domElement.style.cursor = 'auto';
    };
  }, [isPickingWalkStart, gl]);

  if (!isPickingWalkStart) return null;

  return (
    <group>
      <mesh
        position={[0, 0.025, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e) => {
          e.stopPropagation();
          setHoverPos([e.point.x, e.point.z]);
        }}
        onPointerOut={() => setHoverPos(null)}
        onClick={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          const xMm = mToMm(e.point.x);
          const zMm = mToMm(e.point.z);
          const matchedZone = zones?.find(
            (z) =>
              z.name &&
              Math.abs(xMm - z.xMm) <= z.widthMm / 2 &&
              Math.abs(zMm - z.zMm) <= z.depthMm / 2,
          );
          startWalkAtPoint(xMm, zMm, matchedZone?.name ?? '지정 위치');
        }}
      >
        <planeGeometry args={[40, 40]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {hoverPos && (
        <group position={[hoverPos[0], 0.03, hoverPos[1]]} rotation={[-Math.PI / 2, 0, 0]}>
          <mesh>
            <ringGeometry args={[0.18, 0.28, 32]} />
            <meshBasicMaterial color="#2563eb" transparent opacity={0.9} depthWrite={false} />
          </mesh>
          <mesh>
            <circleGeometry args={[0.08, 24]} />
            <meshBasicMaterial color="#2563eb" transparent opacity={0.65} depthWrite={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function PlannerCanvas() {
  const catalog = usePlannerStore((s) => s.catalog);
  const items = usePlannerStore((s) => s.items);
  const walls = usePlannerStore((s) => s.room.walls);
  const expandedItemUids = usePlannerStore((s) => s.expandedItemUids);
  const viewMode = usePlannerStore((s) => s.viewMode);
  const walkStartPoint = usePlannerStore((s) => s.walkStartPoint);
  const setViewMode = usePlannerStore((s) => s.setViewMode);
  const openWalkStartPicker = usePlannerStore((s) => s.openWalkStartPicker);
  const selectItem = usePlannerStore((s) => s.selectItem);
  const selectWall = usePlannerStore((s) => s.selectWall);

  const catalogMap = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const c of catalog) {
      map.set(c.id, c);
    }
    return map;
  }, [catalog]);

  useEffect(() => {
    for (const c of catalog) {
      if (c.modelPath) {
        useGLTF.preload(resolveAssetUrl(c.modelPath));
      }
    }
  }, [catalog]);

  const collisionMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const item of items) {
      const report = detectItemCollisions(item, items, catalogMap, walls, expandedItemUids);
      map.set(item.uid, report.hasCollision);
    }
    return map;
  }, [items, catalogMap, walls, expandedItemUids]);

  return (
    <div className="canvas-container">
      <RoomFocusBar />
      <RoomSpacePanel />
      <WalkStartPicker />
      {viewMode === 'walk' && (
        <div className="walk-hud">
          <span><strong>WASD / 방향키</strong> 이동</span>
          <span><strong>마우스 드래그 · Q/E</strong> 둘러보기</span>
          <span><strong>Shift</strong> 빠르게</span>
          <span><strong>문 클릭</strong> 열기/닫기</span>
          <button
            type="button"
            className="walk-change-btn"
            onClick={openWalkStartPicker}
          >
            시작 지점 ({walkStartPoint?.label ?? '거실'})
          </button>
          <button
            type="button"
            className="walk-exit-btn"
            onClick={() => setViewMode('3d')}
          >
            3D 뷰로
          </button>
        </div>
      )}
      <Canvas
        shadows
        dpr={[1, 2]}
        onPointerMissed={(e) => {
          if (e.button !== 0) return;
          if (!usePlannerStore.getState().isDragging) {
            selectItem(null);
            selectWall(null);
          }
        }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={['#f0f4f8']} />

        {/* 밝고 쾌적한 주간 실내 조명 설정 */}
        <ambientLight intensity={0.95} />
        <hemisphereLight args={['#ffffff', '#e2e8f0', 0.72]} />
        <directionalLight
          position={[10, 18, 12]}
          intensity={1.35}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
          shadow-camera-near={1}
          shadow-camera-far={45}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[-10, 14, -10]} intensity={0.42} />

        <CameraRig />
        <RoomScene />
        <GridAndSnap />
        <WalkFloorPickOverlay />

        {items.map((item) => {
          const cat = catalogMap.get(item.catalogId);
          if (!cat) return null;
          return (
            <FurnitureItem
              key={item.uid}
              item={item}
              catalogItem={cat}
              catalogMap={catalogMap}
              hasCollision={collisionMap.get(item.uid) ?? false}
            />
          );
        })}

        <DistanceLines catalogMap={catalogMap} />
      </Canvas>
    </div>
  );
}
