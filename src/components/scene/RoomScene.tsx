import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Edges, Html, Line, MeshReflectorMaterial, useGLTF, useTexture } from '@react-three/drei';
import { usePlannerStore } from '../../store/usePlannerStore';
import type { BuiltInFixture, FloorplanOverlay, RoomZone, Wall } from '../../types/planner';
import { resolveAssetUrl } from '../../utils/assetUrl';
import {
  createBath2WallTileTexture,
  createBathFloorTileTexture,
  createBathWallTileTexture,
  createMarbleWallTexture,
  createPorcelainFloorTexture,
  createQuartzStoneTexture,
  createWoodFloorTexture,
} from '../../utils/surfaceTextures';
import { degToRad, formatMm, mmToM } from '../../utils/units';

const FLOOR_COLORS: Record<RoomZone['floorType'], string> = {
  wood: '#f4efe6',
  porcelain: '#f1f1ee',
  tile: '#e2e8f0',
  balcony: '#dde4ec',
  utility: '#d8e0e8',
};

/**
 * 거실·복도 면에만 단면 유광 마블 타일 패널을 부착할 벽체·문 인방 ID와 로컬 Z 법선 방향 (+1 | -1)
 * - 침실1/2 내부, 다용도실, 아파트 외벽, 알파룸, 안방 내부, 현관·욕실1·팬트리·PD 내부 면은 기본 벽체 유지
 */
const GLOSSY_MARBLE_WALL_SIDE: Record<string, 1 | -1> = {
  'int-alpha-living': 1,          // 거실 TV 아트월 (+Z=거실, -Z=알파룸)
  'ext-south-living-left': -1,    // 거실 남측 좌 (-Z=거실, +Z=외벽)
  'ext-south-living-right': -1,   // 거실 남측 우 (-Z=거실, +Z=외벽)
  'int-utility-north-wall': -1,   // 거실/식당 측 (-Z=거실/식당, +Z=다용도실)
  'int-bed1-north-right': -1,     // 복도 남측 (-Z=복도, +Z=침실1)
  'int-bed1-door': -1,            // 복도 남측 침실1 방문 상단 인방 (-Z=복도, +Z=침실1)
  'int-bed1-bed2-jamb': -1,       // 복도 남측 침실1·2 방문 사이 벽체 (-Z=복도, +Z=침실1·2 경계)
  'int-bed2-door': -1,            // 복도 남측 침실2 방문 상단 인방 (-Z=복도, +Z=침실2)
  'int-bed2-north-left': -1,      // 복도 남측 (-Z=복도, +Z=침실2)
  'int-kitchen-fridge-wing': -1,  // 복도 남측 (-Z=복도, +Z=냉장고장)
  'ext-eps-step': 1,              // 복도 북측 (+Z=복도, -Z=EPS/외벽)
  'int-bath1-south-left': 1,      // 복도 북측 욕실1 남측 좌 (+Z=복도, -Z=욕실1)
  'int-bath1-door': 1,            // 복도 북측 욕실1 방문 상단 인방 (+Z=복도, -Z=욕실1)
  'int-bath1-south-jamb': 1,      // 복도 북측 욕실1 남측 우 (+Z=복도, -Z=욕실1)
  'int-entrance-west-jamb': 1,    // 복도 북측 현관 좌측 벽 (+Z=복도, -Z=현관)
  'int-entrance-middle-door': 1,  // 복도 북측 현관 중문 상단 인방 (+Z=복도, -Z=현관)
  'int-entrance-shoe-jamb': 1,    // 복도 북측 현관 우측 벽 (+Z=복도, -Z=현관)
  'int-pantry-sliding-door': 1,   // 복도 북측 팬트리 상단 인방 (+Z=복도, -Z=팬트리)
  'int-pantry-south-right': 1,    // 복도 북측 팬트리 남측 우 (+Z=복도, -Z=팬트리)
  'int-pd-south': 1,              // 복도 북측 PD 남측 (+Z=복도, -Z=PD)
  'int-living-master-jamb-left': 1,  // 거실/복도 북측 안방 출입구 좌측 벽 (+Z=거실, -Z=안방)
  'int-living-master-door': 1,       // 거실/복도 북측 안방 방문 상단 인방 (+Z=거실, -Z=안방)
  'int-living-master-jamb-right': 1, // 거실/복도 북측 안방 출입구 우측 벽 (+Z=거실, -Z=안방)
  'ext-corridor-west': -1,        // 복도 서측 마감 (-Z=복도 동쪽면, +Z=외벽)
};

function getMarbleHorizontalOffsetM(
  centerX: number,
  centerZ: number,
  lengthM: number,
  rotationY: number,
  faceSign: 1 | -1,
): number {
  const isHorizontal = Math.abs(Math.sin(rotationY)) < 0.5;
  if (isHorizontal) {
    return faceSign === 1 ? centerX - lengthM / 2 : -(centerX + lengthM / 2);
  }
  return centerZ - lengthM / 2;
}

/**
 * 인터랙티브 3D 방문 컴포넌트
 * - 여닫이(hinged): 경첩(start/end) 기준 swingDir(+1/-1)으로 0°↔90° 부드럽게 개폐 + 바닥 스윙 반경 아크 표시
 * - 미닫이(sliding): 상부 레일 따라 slideDir(+1/-1)으로 부드럽게 슬라이딩 개폐
 * - 클릭 시 개별 개폐 토글
 */
function InteractiveDoor({
  wall,
  lengthM,
  thicknessM,
  heightM,
  centerX,
  centerZ,
  rotationY,
}: {
  wall: Wall;
  lengthM: number;
  thicknessM: number;
  heightM: number;
  centerX: number;
  centerZ: number;
  rotationY: number;
}) {
  const isOpen = usePlannerStore((s) => Boolean(s.openDoorIds[wall.id]));
  const toggleDoor = usePlannerStore((s) => s.toggleDoor);
  const { gl } = useThree();

  const pivotRef = useRef<THREE.Group | null>(null);
  const slideRef = useRef<THREE.Group | null>(null);
  const sashRef = useRef<THREE.Group | null>(null);
  const panel1Ref = useRef<THREE.Group | null>(null);
  const panel2Ref = useRef<THREE.Group | null>(null);

  const doorCfg = wall.door ?? { kind: 'hinged', hingeSide: 'start', swingDir: 1 };
  const isSlidingSash = doorCfg.kind === 'sliding-sash';
  const isSliding3 = doorCfg.kind === 'sliding-3';
  const isSliding = doorCfg.kind === 'sliding';

  const doorHeightM = isSlidingSash
    ? Math.min(2.26, heightM - 0.06)
    : Math.min(2.15, heightM - 0.12);
  const lintelHeightM = Math.max(0.06, heightM - doorHeightM);
  const leafThicknessM = 0.042;
  const jambW = 0.035;
  const leafW = Math.max(0.2, lengthM - jambW * 2);

  const hingeSide = doorCfg.hingeSide ?? 'start';
  const swingDir = doorCfg.swingDir ?? 1;
  const slideDir = doorCfg.slideDir ?? 1;

  // 여닫이 문 목표 각도 (0 ↔ ±90°)
  const targetAngle = isOpen
    ? (hingeSide === 'start' ? -swingDir : swingDir) * (Math.PI / 2)
    : 0;

  // 단일 미닫이 문 목표 이동 거리
  const targetSlideX = isOpen ? slideDir * (lengthM * 0.88) : 0;

  // 2짝 발코니 슬라이드 샤시 (한쪽 짝이 다른 짝 뒤로 겹쳐지며 1/2 개방)
  const sashW = leafW / 2 + 0.03;
  const sashClosedX = -slideDir * (leafW / 4);
  const sashFixedX = slideDir * (leafW / 4);
  const sashTargetX = isOpen ? sashFixedX - slideDir * 0.02 : sashClosedX;

  // 3연동 미닫이 중문: 3조각 패널 중 2조각이 나머지 1조각 쪽으로 겹쳐지며 2/3 개방
  const panel3W = leafW / 3 + 0.025;
  const step3 = leafW / 3;
  const p1ClosedX = -step3;
  const p2ClosedX = 0;
  const p3FixedX = step3;
  const p1TargetX = isOpen ? p3FixedX - 0.02 : p1ClosedX;
  const p2TargetX = isOpen ? p3FixedX - 0.01 : p2ClosedX;

  // 초기 마운트 시에만 슬라이딩 패널 X 위치 세팅 (재렌더 시 position 리셋으로 인한 깜빡임 방지)
  useEffect(() => {
    if (isSliding3) {
      if (panel1Ref.current) panel1Ref.current.position.x = p1ClosedX;
      if (panel2Ref.current) panel2Ref.current.position.x = p2ClosedX;
    }
    if (isSlidingSash && sashRef.current) {
      sashRef.current.position.x = sashClosedX;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, delta) => {
    const t = Math.min(1, delta * 9);
    if (!isSliding && !isSliding3 && !isSlidingSash && pivotRef.current) {
      pivotRef.current.rotation.y = THREE.MathUtils.lerp(
        pivotRef.current.rotation.y,
        targetAngle,
        t,
      );
    }
    if (isSliding && slideRef.current) {
      slideRef.current.position.x = THREE.MathUtils.lerp(
        slideRef.current.position.x,
        targetSlideX,
        t,
      );
    }
    if (isSlidingSash && sashRef.current) {
      sashRef.current.position.x = THREE.MathUtils.lerp(
        sashRef.current.position.x,
        sashTargetX,
        t,
      );
    }
    if (isSliding3) {
      if (panel1Ref.current) {
        panel1Ref.current.position.x = THREE.MathUtils.lerp(
          panel1Ref.current.position.x,
          p1TargetX,
          t,
        );
      }
      if (panel2Ref.current) {
        panel2Ref.current.position.x = THREE.MathUtils.lerp(
          panel2Ref.current.position.x,
          p2TargetX,
          t,
        );
      }
    }
  });

  // 바닥 여닫이 스윙 반경 아크 점 계산
  const swingArcPoints = useMemo(() => {
    if (isSliding || isSliding3 || isSlidingSash) return null;
    const pts: [number, number, number][] = [];
    const hingeX = hingeSide === 'start' ? -leafW / 2 : leafW / 2;
    const radius = leafW;
    const steps = 18;
    const y = 0.01;

    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      const localX =
        hingeSide === 'start'
          ? hingeX + Math.cos(a) * radius
          : hingeX - Math.cos(a) * radius;
      const localZ = swingDir * Math.sin(a) * radius;
      pts.push([localX, y, localZ]);
    }
    return pts;
  }, [isSliding, hingeSide, swingDir, leafW]);

  const doorColor =
    wall.id === 'ext-entrance-door' || wall.id === 'comm-stairs-door' ? '#475569' : '#f1ebe2';
  const frameColor = '#d6cfc4';
  const handleColor = '#94a3b8';

  const marbleFaceSign = GLOSSY_MARBLE_WALL_SIDE[wall.id] ?? null;
  const lintelMarbleTexture = useMemo(() => {
    if (!marbleFaceSign) return null;
    const offsetXM = getMarbleHorizontalOffsetM(
      centerX,
      centerZ,
      lengthM,
      rotationY,
      marbleFaceSign,
    );
    return createMarbleWallTexture(lengthM, lintelHeightM, offsetXM, doorHeightM);
  }, [marbleFaceSign, centerX, centerZ, lengthM, rotationY, lintelHeightM, doorHeightM]);

  useEffect(() => {
    return () => {
      lintelMarbleTexture?.dispose();
    };
  }, [lintelMarbleTexture]);

  const handleToggle = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    toggleDoor(wall.id);
  };

  return (
    <group position={[centerX, 0, centerZ]} rotation={[0, rotationY, 0]}>
      {/* 상단 인방(Lintel) */}
      <mesh
        position={[0, doorHeightM + lintelHeightM / 2, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[lengthM, lintelHeightM, thicknessM]} />
        <meshStandardMaterial color="#e5e7eb" roughness={0.85} />
      </mesh>

      {/* 거실·복도 측 상단 인방 유광 마블 타일 클래딩 */}
      {lintelMarbleTexture && marbleFaceSign && (
        <mesh
          position={[
            0,
            doorHeightM + lintelHeightM / 2,
            marbleFaceSign * (thicknessM / 2 + 0.003),
          ]}
          rotation={[0, marbleFaceSign === 1 ? 0 : Math.PI, 0]}
          receiveShadow
        >
          <planeGeometry args={[lengthM, lintelHeightM]} />
          <meshPhysicalMaterial
            map={lintelMarbleTexture}
            roughness={0.14}
            metalness={0.03}
            clearcoat={0.85}
            clearcoatRoughness={0.08}
            reflectivity={0.85}
          />
        </mesh>
      )}

      {/* 좌/우 문틀 (Jamb) */}
      <mesh position={[-lengthM / 2 + jambW / 2, doorHeightM / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[jambW, doorHeightM, thicknessM + 0.01]} />
        <meshStandardMaterial color={frameColor} roughness={0.75} />
      </mesh>
      <mesh position={[lengthM / 2 - jambW / 2, doorHeightM / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[jambW, doorHeightM, thicknessM + 0.01]} />
        <meshStandardMaterial color={frameColor} roughness={0.75} />
      </mesh>

      {/* 바닥 문턱 가이드 */}
      <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[lengthM, thicknessM]} />
        <meshBasicMaterial color="#94a3b8" transparent opacity={0.35} />
      </mesh>

      {isSlidingSash ? (
        <group>
          {/* 발코니 슬라이드 샤시 상/하부 이중 레일 프레임 (인방/문틀과 겹치지 않도록 내부 배치) */}
          <mesh position={[0, doorHeightM - 0.02, 0]} castShadow>
            <boxGeometry args={[leafW, 0.036, thicknessM + 0.004]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.4} metalness={0.12} />
            <Edges threshold={15} color="#cbd5e1" />
          </mesh>
          <mesh position={[0, 0.025, 0]} receiveShadow>
            <boxGeometry args={[leafW, 0.046, thicknessM + 0.004]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.45} metalness={0.15} />
            <Edges threshold={15} color="#cbd5e1" />
          </mesh>

          {/* 2짝 대형 유리 슬라이드 샤시 (좌측 가동짝 + 우측 고정짝) */}
          {[
            { key: 'sash-move', ref: sashRef, fixedX: null, zOff: 0.032 },
            { key: 'sash-fixed', ref: null, fixedX: sashFixedX, zOff: -0.032 },
          ].map((s) => {
            const frameT = 0.055;
            const sashD = 0.042;
            const sashH = doorHeightM - 0.092;
            return (
              <group
                key={s.key}
                ref={s.ref}
                position-x={s.fixedX ?? undefined}
                position-y={0.05}
                position-z={s.zOff}
              >
                {/* 대형 복층 투명 유리 (depthWrite=false로 겹침 깜빡임 방지) */}
                <mesh
                  position={[0, sashH / 2, 0]}
                  onClick={handleToggle}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    gl.domElement.style.cursor = 'pointer';
                  }}
                  onPointerOut={() => {
                    gl.domElement.style.cursor = 'auto';
                  }}
                >
                  <boxGeometry args={[sashW - frameT * 2, sashH - frameT * 2, 0.012]} />
                  <meshPhysicalMaterial
                    color="#bae6fd"
                    transparent
                    opacity={0.3}
                    roughness={0.08}
                    metalness={0.1}
                    depthWrite={false}
                  />
                </mesh>
                {/* 화이트 PVC 샤시 프레임 (상/하/좌/우) */}
                <mesh position={[0, sashH - frameT / 2, 0]} castShadow>
                  <boxGeometry args={[sashW, frameT, sashD]} />
                  <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.08} />
                  <Edges threshold={15} color="#cbd5e1" />
                </mesh>
                <mesh position={[0, frameT / 2, 0]} castShadow>
                  <boxGeometry args={[sashW, frameT, sashD]} />
                  <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.08} />
                  <Edges threshold={15} color="#cbd5e1" />
                </mesh>
                <mesh position={[-sashW / 2 + frameT / 2, sashH / 2, 0]} castShadow>
                  <boxGeometry args={[frameT, sashH - frameT * 2, sashD]} />
                  <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.08} />
                  <Edges threshold={15} color="#cbd5e1" />
                </mesh>
                <mesh position={[sashW / 2 - frameT / 2, sashH / 2, 0]} castShadow>
                  <boxGeometry args={[frameT, sashH - frameT * 2, sashD]} />
                  <meshStandardMaterial color="#f8fafc" roughness={0.35} metalness={0.08} />
                  <Edges threshold={15} color="#cbd5e1" />
                </mesh>
                {/* 샤시 세로 바 손잡이 */}
                <mesh position={[-slideDir * (sashW / 2 - frameT - 0.03), 1.02, sashD / 2 + 0.015]}>
                  <boxGeometry args={[0.022, 0.24, 0.025]} />
                  <meshStandardMaterial color="#64748b" roughness={0.28} metalness={0.75} />
                </mesh>
              </group>
            );
          })}
        </group>
      ) : isSliding3 ? (
        <group>
          {/* 3연동 상/하부 3레일 프레임 (상단 인방 아래·문틀 안쪽에 분리 배치하여 Z-fighting 완전 제거) */}
          <mesh position={[0, doorHeightM - 0.017, 0]}>
            <boxGeometry args={[leafW, 0.032, thicknessM + 0.004]} />
            <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.75} />
          </mesh>
          <mesh position={[0, 0.008, 0]}>
            <boxGeometry args={[leafW, 0.012, thicknessM + 0.004]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.3} metalness={0.7} />
          </mesh>

          {/* 3조각 슬림 프레임 유리 도어 패널 (Z 트랙 간격 확보 + depthWrite=false + X 비리셋) */}
          {[
            { key: 'p1', ref: panel1Ref, fixedX: null, zOff: 0.038, renderOrder: 3 },
            { key: 'p2', ref: panel2Ref, fixedX: null, zOff: 0, renderOrder: 2 },
            { key: 'p3', ref: null, fixedX: p3FixedX, zOff: -0.038, renderOrder: 1 },
          ].map((p) => {
            const frameT = 0.03;
            const pD = 0.022;
            const pH = doorHeightM - 0.054;
            return (
              <group
                key={p.key}
                ref={p.ref}
                position-x={p.fixedX ?? undefined}
                position-y={0.016}
                position-z={p.zOff}
              >
                {/* 투명/모루 강화유리 (depthWrite=false로 3장 겹침 깜빡임 완전 제거) */}
                <mesh
                  position={[0, pH / 2, 0]}
                  renderOrder={p.renderOrder}
                  onClick={handleToggle}
                  onPointerOver={(e) => {
                    e.stopPropagation();
                    gl.domElement.style.cursor = 'pointer';
                  }}
                  onPointerOut={() => {
                    gl.domElement.style.cursor = 'auto';
                  }}
                >
                  <boxGeometry args={[panel3W - frameT * 2, pH - frameT * 2, 0.008]} />
                  <meshStandardMaterial
                    color="#dbeafe"
                    transparent
                    opacity={0.28}
                    roughness={0.18}
                    metalness={0.08}
                    depthWrite={false}
                  />
                </mesh>
                {/* 슬림 알루미늄 프레임 (상/하/좌/우 — 코너 중복 없이 깔끔한 접합) */}
                <mesh position={[0, pH - frameT / 2, 0]} castShadow>
                  <boxGeometry args={[panel3W, frameT, pD]} />
                  <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.72} />
                </mesh>
                <mesh position={[0, frameT / 2, 0]} castShadow>
                  <boxGeometry args={[panel3W, frameT, pD]} />
                  <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.72} />
                </mesh>
                <mesh position={[-panel3W / 2 + frameT / 2, pH / 2, 0]} castShadow>
                  <boxGeometry args={[frameT, pH - frameT * 2, pD]} />
                  <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.72} />
                </mesh>
                <mesh position={[panel3W / 2 - frameT / 2, pH / 2, 0]} castShadow>
                  <boxGeometry args={[frameT, pH - frameT * 2, pD]} />
                  <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.72} />
                </mesh>
                <mesh position={[0, pH * 0.42, 0]}>
                  <boxGeometry args={[panel3W - frameT * 2, 0.018, pD * 0.7]} />
                  <meshStandardMaterial color="#475569" roughness={0.35} metalness={0.72} />
                </mesh>
              </group>
            );
          })}
        </group>
      ) : isSliding ? (
        <>
          {/* 미닫이 상부 슬라이딩 레일 */}
          <mesh
            position={[slideDir * (lengthM * 0.45), doorHeightM + 0.025, thicknessM / 2 + 0.025]}
            castShadow
          >
            <boxGeometry args={[lengthM * 1.9, 0.04, 0.03]} />
            <meshStandardMaterial color="#64748b" roughness={0.35} metalness={0.7} />
          </mesh>

          {/* 미닫이 문짝 */}
          <group ref={slideRef} position={[0, 0, thicknessM / 2 + leafThicknessM / 2 + 0.005]}>
            <mesh
              position={[0, doorHeightM / 2, 0]}
              castShadow
              receiveShadow
              onClick={handleToggle}
              onPointerOver={(e) => {
                e.stopPropagation();
                gl.domElement.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                gl.domElement.style.cursor = 'auto';
              }}
            >
              <boxGeometry args={[lengthM, doorHeightM, leafThicknessM]} />
              <meshStandardMaterial color="#ebe5dc" roughness={0.55} metalness={0.05} />
              <Edges threshold={15} color="#94a3b8" />
            </mesh>
            {/* 매립 슬라이딩 손잡이 (양면) */}
            <mesh position={[-slideDir * (lengthM / 2 - 0.1), 1.02, leafThicknessM / 2 + 0.006]}>
              <boxGeometry args={[0.032, 0.18, 0.014]} />
              <meshStandardMaterial color="#475569" roughness={0.3} metalness={0.75} />
            </mesh>
            <mesh position={[-slideDir * (lengthM / 2 - 0.1), 1.02, -leafThicknessM / 2 - 0.006]}>
              <boxGeometry args={[0.032, 0.18, 0.014]} />
              <meshStandardMaterial color="#475569" roughness={0.3} metalness={0.75} />
            </mesh>
          </group>
        </>
      ) : (
        <>
          {/* 여닫이 바닥 스윙 반경 아크 (CAD 스타일) */}
          {swingArcPoints && (
            <Line
              points={swingArcPoints}
              color="#64748b"
              lineWidth={1.1}
              dashed
              dashSize={0.06}
              gapSize={0.05}
            />
          )}

          {/* 여닫이 피벗 그룹 (경첩 기준 회전) */}
          <group
            ref={pivotRef}
            position={[hingeSide === 'start' ? -leafW / 2 : leafW / 2, 0, 0]}
          >
            <mesh
              position={[hingeSide === 'start' ? leafW / 2 : -leafW / 2, doorHeightM / 2, 0]}
              castShadow
              receiveShadow
              onClick={handleToggle}
              onPointerOver={(e) => {
                e.stopPropagation();
                gl.domElement.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                gl.domElement.style.cursor = 'auto';
              }}
            >
              <boxGeometry args={[leafW, doorHeightM - 0.01, leafThicknessM]} />
              <meshStandardMaterial color={doorColor} roughness={0.58} metalness={0.06} />
              <Edges threshold={15} color="#94a3b8" />
            </mesh>

            {/* 레버 손잡이 (양면) */}
            <mesh
              position={[
                hingeSide === 'start' ? leafW - 0.09 : -(leafW - 0.09),
                1.0,
                leafThicknessM / 2 + 0.025,
              ]}
            >
              <boxGeometry args={[0.11, 0.022, 0.04]} />
              <meshStandardMaterial color={handleColor} roughness={0.25} metalness={0.85} />
            </mesh>
            <mesh
              position={[
                hingeSide === 'start' ? leafW - 0.09 : -(leafW - 0.09),
                1.0,
                -(leafThicknessM / 2 + 0.025),
              ]}
            >
              <boxGeometry args={[0.11, 0.022, 0.04]} />
              <meshStandardMaterial color={handleColor} roughness={0.25} metalness={0.85} />
            </mesh>
          </group>
        </>
      )}
    </group>
  );
}

interface WallRenderBounds {
  startMm: [number, number];
  endMm: [number, number];
}

/**
 * 직교 벽체들의 L자 코너 및 T자 접합부를 자동으로 연장/절단하여
 * 2D 평면뷰와 3D 뷰 모두에서 코너 이빠짐·중복 겹침(Z-fighting) 없이 매끄럽게 이어지도록 보정합니다.
 */
function computeJoinedWallBounds(walls: Wall[]): Map<string, WallRenderBounds> {
  const result = new Map<string, WallRenderBounds>();

  const horizAll = walls
    .filter((w) => Math.abs(w.endMm[1] - w.startMm[1]) < 1)
    .map((w) => ({
      wall: w,
      z: w.startMm[1],
      xMin: Math.min(w.startMm[0], w.endMm[0]),
      xMax: Math.max(w.startMm[0], w.endMm[0]),
      halfT: w.thicknessMm / 2,
    }));

  const vertAll = walls
    .filter((w) => Math.abs(w.endMm[0] - w.startMm[0]) < 1)
    .map((w) => ({
      wall: w,
      x: w.startMm[0],
      zMin: Math.min(w.startMm[1], w.endMm[1]),
      zMax: Math.max(w.startMm[1], w.endMm[1]),
      halfT: w.thicknessMm / 2,
    }));

  for (const wall of walls) {
    if (wall.type !== 'wall') continue;

    const [x1, z1] = wall.startMm;
    const [x2, z2] = wall.endMm;
    const halfT = wall.thicknessMm / 2;

    if (Math.abs(z2 - z1) < 1) {
      // 수평 벽체: L자 코너는 수직 벽체 외곽면까지 연장, T자 스템은 수직 벽체 내측면까지 절단
      const z = z1;
      let xMin = Math.min(x1, x2);
      let xMax = Math.max(x1, x2);
      const origXMin = xMin;
      const origXMax = xMax;

      const hasLeftCollinear = horizAll.some(
        (h) =>
          h.wall.id !== wall.id &&
          Math.abs(h.z - z) <= 60 &&
          Math.abs(h.xMax - origXMin) <= 20,
      );
      const hasRightCollinear = horizAll.some(
        (h) =>
          h.wall.id !== wall.id &&
          Math.abs(h.z - z) <= 60 &&
          Math.abs(h.xMin - origXMax) <= 20,
      );

      for (const v of vertAll) {
        const reachesZ = v.zMin <= z + halfT + 15 && v.zMax >= z - halfT - 15;
        if (!reachesZ) continue;
        const passesThrough = v.zMin < z - halfT - 25 && v.zMax > z + halfT + 25;

        // 좌측 끝점 처리
        if (!hasLeftCollinear && Math.abs(v.x - origXMin) <= Math.max(v.halfT + 20, 60)) {
          if (passesThrough && v.wall.type === 'wall') {
            const inner = v.x + v.halfT;
            if (inner > xMin && inner < xMax - 20) xMin = inner;
          } else {
            const outer = v.x - v.halfT;
            if (outer < xMin) xMin = outer;
          }
        }
        // 우측 끝점 처리
        if (!hasRightCollinear && Math.abs(v.x - origXMax) <= Math.max(v.halfT + 20, 60)) {
          if (passesThrough && v.wall.type === 'wall') {
            const inner = v.x - v.halfT;
            if (inner < xMax && inner > xMin + 20) xMax = inner;
          } else {
            const outer = v.x + v.halfT;
            if (outer > xMax) xMax = outer;
          }
        }
      }

      if (x1 <= x2) {
        result.set(wall.id, { startMm: [xMin, z], endMm: [xMax, z] });
      } else {
        result.set(wall.id, { startMm: [xMax, z], endMm: [xMin, z] });
      }
    } else if (Math.abs(x2 - x1) < 1) {
      // 수직 벽체: 만나는 수평 벽체의 내측면에서 정확히 절단 (수평 창호/문과 L코너면 외곽면까지 연장)
      const x = x1;
      let zMin = Math.min(z1, z2);
      let zMax = Math.max(z1, z2);
      const origZMin = zMin;
      const origZMax = zMax;

      const hasTopCollinear = vertAll.some(
        (v) =>
          v.wall.id !== wall.id &&
          Math.abs(v.x - x) <= 60 &&
          Math.abs(v.zMax - origZMin) <= 20,
      );
      const hasBotCollinear = vertAll.some(
        (v) =>
          v.wall.id !== wall.id &&
          Math.abs(v.x - x) <= 60 &&
          Math.abs(v.zMin - origZMax) <= 20,
      );

      for (const h of horizAll) {
        const reachesX = h.xMin <= x + halfT + 15 && h.xMax >= x - halfT - 15;
        if (!reachesX) continue;

        // 상단(-Z) 끝점 처리
        if (!hasTopCollinear && Math.abs(h.z - origZMin) <= Math.max(h.halfT + 20, 60)) {
          if (h.wall.type === 'wall') {
            const inner = h.z + h.halfT;
            if (inner > zMin && inner < zMax - 20) zMin = inner;
          } else {
            const outer = h.z - h.halfT;
            if (outer < zMin) zMin = outer;
          }
        }
        // 하단(+Z) 끝점 처리
        if (!hasBotCollinear && Math.abs(h.z - origZMax) <= Math.max(h.halfT + 20, 60)) {
          if (h.wall.type === 'wall') {
            const inner = h.z - h.halfT;
            if (inner < zMax && inner > zMin + 20) zMax = inner;
          } else {
            const outer = h.z + h.halfT;
            if (outer > zMax) zMax = outer;
          }
        }
      }

      if (z1 <= z2) {
        result.set(wall.id, { startMm: [x, zMin], endMm: [x, zMax] });
      } else {
        result.set(wall.id, { startMm: [x, zMax], endMm: [x, zMin] });
      }
    }
  }

  return result;
}

function WallSegment({
  wall,
  joinedBounds,
}: {
  wall: Wall;
  joinedBounds?: WallRenderBounds;
}) {
  const selectedWallId = usePlannerStore((s) => s.selectedWallId);
  const selectWall = usePlannerStore((s) => s.selectWall);
  const viewMode = usePlannerStore((s) => s.viewMode);
  const { gl } = useThree();

  const isSelectedWall = selectedWallId === wall.id;
  const marbleFaceSign = GLOSSY_MARBLE_WALL_SIDE[wall.id] ?? null;

  const geometryData = useMemo(() => {
    const [ox1, oz1] = wall.startMm;
    const [ox2, oz2] = wall.endMm;
    const lengthMm = Math.round(Math.hypot(ox2 - ox1, oz2 - oz1));

    const [x1, z1] = joinedBounds ? joinedBounds.startMm : wall.startMm;
    const [x2, z2] = joinedBounds ? joinedBounds.endMm : wall.endMm;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lengthM = mmToM(Math.hypot(dx, dz));
    const thicknessM = mmToM(wall.thicknessMm);
    const heightM = mmToM(wall.heightMm);
    const centerX = mmToM((x1 + x2) / 2);
    const centerZ = mmToM((z1 + z2) / 2);
    const rotationY = Math.atan2(-dz, dx);

    return { lengthMm, lengthM, thicknessM, heightM, centerX, centerZ, rotationY };
  }, [wall, joinedBounds]);

  const { lengthMm, lengthM, thicknessM, heightM, centerX, centerZ, rotationY } = geometryData;

  const marbleTexture = useMemo(() => {
    if (!marbleFaceSign || wall.type === 'door' || wall.type === 'window') return null;
    const offsetXM = getMarbleHorizontalOffsetM(
      centerX,
      centerZ,
      lengthM,
      rotationY,
      marbleFaceSign,
    );
    return createMarbleWallTexture(lengthM, heightM, offsetXM, 0);
  }, [marbleFaceSign, wall.type, centerX, centerZ, lengthM, heightM, rotationY]);

  useEffect(() => {
    return () => {
      marbleTexture?.dispose();
    };
  }, [marbleTexture]);

  const handleWallClick = (e: { button: number; delta: number; stopPropagation: () => void }) => {
    if (viewMode === 'walk') return;
    if (e.button !== 0 || e.delta > 4 || usePlannerStore.getState().isDragging) return;
    e.stopPropagation();
    selectWall(isSelectedWall ? null : wall.id);
  };

  if (wall.type === 'door') {
    return (
      <InteractiveDoor
        wall={wall}
        lengthM={lengthM}
        thicknessM={thicknessM}
        heightM={heightM}
        centerX={centerX}
        centerZ={centerZ}
        rotationY={rotationY}
      />
    );
  }

  if (wall.type === 'window') {
    // 아파트 외벽 이중 샤시 (내창 + 외창 이중 레일 PVC 프레임 + 복층 투명 유리)
    const isFullHeight = wall.id === 'ext-east-living-window'; // 거실 동측 3.9x2.21 전면창
    const isTallBalcony = wall.id === 'ext-east-bal1-window' || wall.id === 'ext-east-ac-window';
    const sillHeightM = isFullHeight ? 0.12 : isTallBalcony ? 0.2 : 0.75;
    const headerHeightM = 0.2;
    const windowHeightM = Math.max(0.4, heightM - sillHeightM - headerHeightM);

    // 창폭에 따라 2짝 또는 3짝(거실 메인창 3.9m) 이중창 분할
    const paneCount = lengthM >= 3.2 ? 3 : 2;
    const outerFrameT = 0.048;
    const innerW = Math.max(0.2, lengthM - outerFrameT * 2);
    const innerH = Math.max(0.2, windowHeightM - outerFrameT * 2);
    const sashW = innerW / paneCount + 0.025;
    const sashFrameT = 0.042;
    const sashD = 0.032;

    // 이중 샤시 2개 레이어 (외창 + 내창)
    const layers = [
      { key: 'outer', baseZ: -thicknessM * 0.24 },
      { key: 'inner', baseZ: thicknessM * 0.24 },
    ];

    return (
      <group
        position={[centerX, 0, centerZ]}
        rotation={[0, rotationY, 0]}
        onClick={handleWallClick}
        onPointerOver={(e) => {
          if (viewMode === 'walk') return;
          e.stopPropagation();
          if (!usePlannerStore.getState().isDragging) gl.domElement.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (!usePlannerStore.getState().isDragging) gl.domElement.style.cursor = 'auto';
        }}
      >
        {/* 선택된 창호 길이 치수선 및 배지 */}
        {isSelectedWall && (
          <>
            <Line
              points={[
                [-lengthM / 2, heightM + 0.08, 0],
                [lengthM / 2, heightM + 0.08, 0],
              ]}
              color="#ea580c"
              lineWidth={2.5}
            />
            <Html
              position={[0, heightM + 0.22, 0]}
              center
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              <div className="wall-length-badge">
                {wall.label ? `${wall.label} · ` : ''}
                {formatMm(lengthMm)} ({(lengthMm / 1000).toFixed(2)}m)
              </div>
            </Html>
          </>
        )}
        {/* 하단 조적/콘크리트 턱 */}
        <mesh position={[0, sillHeightM / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[lengthM, sillHeightM, thicknessM]} />
          <meshStandardMaterial
            color={isSelectedWall ? '#fed7aa' : '#e2e8f0'}
            roughness={0.85}
          />
          <Edges threshold={20} color={isSelectedWall ? '#ea580c' : '#cbd5e1'} />
        </mesh>

        {/* 상단 인방 */}
        <mesh
          position={[0, sillHeightM + windowHeightM + headerHeightM / 2, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[lengthM, headerHeightM, thicknessM]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
          <Edges threshold={20} color="#cbd5e1" />
        </mesh>

        {/* 이중 샤시 외곽 마스터 프레임 (상/하/좌/우) */}
        <group position={[0, sillHeightM, 0]}>
          <mesh position={[0, outerFrameT / 2, 0]} receiveShadow>
            <boxGeometry args={[lengthM, outerFrameT, thicknessM + 0.012]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.4} metalness={0.1} />
            <Edges threshold={15} color="#cbd5e1" />
          </mesh>
          <mesh position={[0, windowHeightM - outerFrameT / 2, 0]} castShadow>
            <boxGeometry args={[lengthM, outerFrameT, thicknessM + 0.012]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.4} metalness={0.1} />
            <Edges threshold={15} color="#cbd5e1" />
          </mesh>
          <mesh position={[-lengthM / 2 + outerFrameT / 2, windowHeightM / 2, 0]} castShadow>
            <boxGeometry args={[outerFrameT, windowHeightM - outerFrameT * 2, thicknessM + 0.012]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.4} metalness={0.1} />
            <Edges threshold={15} color="#cbd5e1" />
          </mesh>
          <mesh position={[lengthM / 2 - outerFrameT / 2, windowHeightM / 2, 0]} castShadow>
            <boxGeometry args={[outerFrameT, windowHeightM - outerFrameT * 2, thicknessM + 0.012]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.4} metalness={0.1} />
            <Edges threshold={15} color="#cbd5e1" />
          </mesh>

          {/* 내창 · 외창 이중 샤시 짝 + 복층 유리 */}
          {layers.map((layer, lIdx) => (
            <group key={layer.key} position={[0, outerFrameT, layer.baseZ]}>
              {Array.from({ length: paneCount }, (_, idx) => {
                const px = -innerW / 2 + (innerW / paneCount) * (idx + 0.5);
                const zStagger = idx % 2 === 0 ? 0.016 : -0.016;
                return (
                  <group key={`${layer.key}-${idx}`} position={[px, 0, zStagger]}>
                    {/* 복층 투명 유리 */}
                    <mesh position={[0, innerH / 2, 0]}>
                      <boxGeometry args={[sashW - sashFrameT * 2, innerH - sashFrameT * 2, 0.008]} />
                      <meshStandardMaterial
                        color={lIdx === 0 ? '#93c5fd' : '#bae6fd'}
                        transparent
                        opacity={0.22}
                        roughness={0.12}
                        metalness={0.1}
                        depthWrite={false}
                      />
                    </mesh>
                    {/* 화이트 PVC 창짝 프레임 */}
                    <mesh position={[0, innerH - sashFrameT / 2, 0]}>
                      <boxGeometry args={[sashW, sashFrameT, sashD]} />
                      <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.06} />
                      <Edges threshold={15} color="#cbd5e1" />
                    </mesh>
                    <mesh position={[0, sashFrameT / 2, 0]}>
                      <boxGeometry args={[sashW, sashFrameT, sashD]} />
                      <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.06} />
                      <Edges threshold={15} color="#cbd5e1" />
                    </mesh>
                    <mesh position={[-sashW / 2 + sashFrameT / 2, innerH / 2, 0]}>
                      <boxGeometry args={[sashFrameT, innerH - sashFrameT * 2, sashD]} />
                      <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.06} />
                      <Edges threshold={15} color="#cbd5e1" />
                    </mesh>
                    <mesh position={[sashW / 2 - sashFrameT / 2, innerH / 2, 0]}>
                      <boxGeometry args={[sashFrameT, innerH - sashFrameT * 2, sashD]} />
                      <meshStandardMaterial color="#ffffff" roughness={0.35} metalness={0.06} />
                      <Edges threshold={15} color="#cbd5e1" />
                    </mesh>
                    {/* 내창 잠금 손잡이 */}
                    {lIdx === 1 && idx === 0 && (
                      <mesh position={[sashW / 2 - sashFrameT * 0.5, innerH * 0.45, sashD / 2 + 0.012]}>
                        <boxGeometry args={[0.02, 0.16, 0.022]} />
                        <meshStandardMaterial color="#64748b" roughness={0.3} metalness={0.75} />
                      </mesh>
                    )}
                  </group>
                );
              })}
            </group>
          ))}
        </group>
      </group>
    );
  }

  return (
    <group position={[centerX, 0, centerZ]} rotation={[0, rotationY, 0]}>
      <mesh
        position={[0, heightM / 2, 0]}
        castShadow
        receiveShadow
        onClick={handleWallClick}
        onPointerOver={(e) => {
          if (viewMode === 'walk') return;
          e.stopPropagation();
          if (!usePlannerStore.getState().isDragging) gl.domElement.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          if (!usePlannerStore.getState().isDragging) gl.domElement.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[lengthM, heightM, thicknessM]} />
        <meshStandardMaterial
          color={isSelectedWall ? '#ffedd5' : '#eef2f6'}
          roughness={0.88}
          metalness={0.02}
        />
        {(viewMode !== '2d' || isSelectedWall) && (
          <Edges threshold={20} color={isSelectedWall ? '#ea580c' : '#cbd5e1'} />
        )}
      </mesh>

      {/* 거실·복도 면에만 단면 유광 마블 타일 클래딩 부착 (방 내부·외벽·다용도실 면은 무광 유지) */}
      {marbleTexture && marbleFaceSign && !isSelectedWall && (
        <mesh
          position={[0, heightM / 2, marbleFaceSign * (thicknessM / 2 + 0.003)]}
          rotation={[0, marbleFaceSign === 1 ? 0 : Math.PI, 0]}
          receiveShadow
        >
          <planeGeometry args={[lengthM, heightM]} />
          <meshPhysicalMaterial
            map={marbleTexture}
            roughness={0.14}
            metalness={0.03}
            clearcoat={0.85}
            clearcoatRoughness={0.08}
            reflectivity={0.85}
          />
        </mesh>
      )}

      {/* 거실 TV 아트월 좌측 월패드·스위치·온도조절기 디테일 */}
      {wall.id === 'int-alpha-living' && (
        <group position={[-lengthM / 2 + 0.36, 1.38, thicknessM / 2 + 0.008]}>
          {/* 월패드 (블랙 글래스 터치스크린) */}
          <mesh castShadow>
            <boxGeometry args={[0.26, 0.17, 0.014]} />
            <meshStandardMaterial color="#181c24" roughness={0.16} metalness={0.35} />
          </mesh>
          {/* 하단 조명 스위치 & 온도조절기 */}
          <mesh position={[-0.04, -0.2, 0]}>
            <boxGeometry args={[0.13, 0.085, 0.012]} />
            <meshStandardMaterial color="#d8dde4" roughness={0.3} metalness={0.2} />
          </mesh>
          <mesh position={[0.09, -0.2, 0]}>
            <boxGeometry args={[0.075, 0.085, 0.012]} />
            <meshStandardMaterial color="#e2e6ec" roughness={0.3} metalness={0.15} />
          </mesh>
        </group>
      )}

      {isSelectedWall && (
        <>
          <Line
            points={[
              [-lengthM / 2, heightM + 0.08, 0],
              [lengthM / 2, heightM + 0.08, 0],
            ]}
            color="#ea580c"
            lineWidth={2.5}
          />
          <Html
            position={[0, heightM + 0.22, 0]}
            center
            style={{ pointerEvents: 'none', userSelect: 'none' }}
          >
            <div className="wall-length-badge">
              {wall.label ? `${wall.label} · ` : ''}
              {formatMm(lengthMm)} ({(lengthMm / 1000).toFixed(2)}m)
            </div>
          </Html>
        </>
      )}
    </group>
  );
}

function LoadedFixtureGlb({ modelPath }: { modelPath: string }) {
  const { scene } = useGLTF(resolveAssetUrl(modelPath));
  const cloned = useMemo(() => scene.clone(true), [scene]);
  useMemo(() => {
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }, [cloned]);
  return <primitive object={cloned} />;
}

/**
 * 성능 최적화 실시간 반사 거울 패널
 * - 카메라가 3D/둘러보기 모드에서 거울 근처(3.8m 이내)에 있을 때만 경량 실시간 평면 반사(256px)를 활성화합니다.
 * - 멀리 떨어져 있거나 2D 평면 뷰에서는 추가 렌더 패스 없이 밝은 은경 재질로 렌더링해 60fps 부드러운 이동을 유지합니다.
 */
function SmartMirrorPlane({
  width,
  height,
  position,
  rotation = [0, 0, 0],
  onClick,
}: {
  width: number;
  height: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  onClick?: (e: { button: number; delta: number; stopPropagation: () => void }) => void;
}) {
  const viewMode = usePlannerStore((s) => s.viewMode);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const worldPosRef = useRef(new THREE.Vector3());
  const isNearRef = useRef(false);
  const [liveReflect, setLiveReflect] = useState(false);

  useFrame(({ camera }) => {
    if (viewMode === '2d') {
      if (isNearRef.current) {
        isNearRef.current = false;
        setLiveReflect(false);
      }
      return;
    }
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.getWorldPosition(worldPosRef.current);
    const dist = camera.position.distanceTo(worldPosRef.current);
    // 히스테리시스(3.8m 진입 / 4.6m 해제)로 경계 떨림 방지
    if (!isNearRef.current && dist < 3.8) {
      isNearRef.current = true;
      setLiveReflect(true);
    } else if (isNearRef.current && dist > 4.6) {
      isNearRef.current = false;
      setLiveReflect(false);
    }
  });

  return (
    <mesh
      ref={meshRef}
      position={position}
      rotation={rotation}
      onClick={onClick}
    >
      <planeGeometry args={[width, height]} />
      {liveReflect ? (
        <MeshReflectorMaterial
          mirror={0.92}
          resolution={256}
          blur={[0, 0]}
          mixBlur={0}
          mixStrength={1.0}
          roughness={0.05}
          metalness={0.1}
          color="#eef4f9"
        />
      ) : (
        <meshStandardMaterial
          color="#dce6f0"
          roughness={0.12}
          metalness={0.35}
        />
      )}
    </mesh>
  );
}

/**
 * 현관 창고(전신거울 도어) · 현관 신발장(화이트 매트 도어)용 클릭 개폐 여닫이 도어
 */
function InteractiveCabinetDoor({
  doorId,
  hingePos,
  leafWidthZ,
  leafHeight,
  leafThicknessX = 0.022,
  leafOffsetZ,
  openAngleRad,
  facingX,
  variant,
}: {
  doorId: string;
  hingePos: [number, number, number];
  leafWidthZ: number;
  leafHeight: number;
  leafThicknessX?: number;
  leafOffsetZ: number;
  openAngleRad: number;
  facingX: 1 | -1;
  variant: 'mirror' | 'white-matte';
}) {
  const isOpen = usePlannerStore((s) => Boolean(s.openDoorIds[doorId]));
  const toggleDoor = usePlannerStore((s) => s.toggleDoor);
  const { gl } = useThree();
  const pivotRef = useRef<THREE.Group | null>(null);

  useFrame((_, delta) => {
    if (!pivotRef.current) return;
    const target = isOpen ? openAngleRad : 0;
    pivotRef.current.rotation.y = THREE.MathUtils.lerp(
      pivotRef.current.rotation.y,
      target,
      Math.min(1, delta * 8),
    );
  });

  const handleClick = (e: { button: number; delta: number; stopPropagation: () => void }) => {
    if (e.button !== 0 || e.delta > 5) return;
    e.stopPropagation();
    toggleDoor(doorId);
  };

  const handleEdgeZ = leafOffsetZ + (leafOffsetZ >= 0 ? leafWidthZ / 2 - 0.015 : -(leafWidthZ / 2 - 0.015));

  return (
    <group ref={pivotRef} position={hingePos}>
      {/* 도어 본체 */}
      <mesh
        position={[0, leafHeight / 2, leafOffsetZ]}
        castShadow
        receiveShadow
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          gl.domElement.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[leafThicknessX, leafHeight, leafWidthZ - 0.006]} />
        {variant === 'mirror' ? (
          <meshStandardMaterial color="#1f232a" roughness={0.38} metalness={0.45} />
        ) : (
          <meshStandardMaterial color="#f5f3ef" roughness={0.42} metalness={0.04} />
        )}
        <Edges threshold={15} color={variant === 'mirror' ? '#111827' : '#d4d4d8'} />
      </mesh>

      {/* 전신 거울 패널 (현관 창고 도어 외면 · 근접 시 실시간 평면 반사 거울) */}
      {variant === 'mirror' ? (
        <SmartMirrorPlane
          width={leafWidthZ - 0.036}
          height={leafHeight - 0.04}
          position={[facingX * (leafThicknessX / 2 + 0.003), leafHeight / 2, leafOffsetZ]}
          rotation={[0, facingX === -1 ? -Math.PI / 2 : Math.PI / 2, 0]}
          onClick={handleClick}
        />
      ) : (
        /* 신발장 도어 세로 블랙 찬넬 손잡이 몰딩 */
        <mesh
          position={[facingX * (leafThicknessX / 2 + 0.003), leafHeight / 2, handleEdgeZ]}
          onClick={handleClick}
        >
          <boxGeometry args={[0.008, leafHeight - 0.01, 0.022]} />
          <meshStandardMaterial color="#1f2329" roughness={0.35} metalness={0.55} />
        </mesh>
      )}
    </group>
  );
}

function BuiltInFixtureMesh({ fixture }: { fixture: BuiltInFixture }) {
  const w = mmToM(fixture.widthMm);
  const d = mmToM(fixture.depthMm);
  const h = mmToM(fixture.heightMm);
  const x = mmToM(fixture.xMm);
  const z = mmToM(fixture.zMm);
  const elev = mmToM(fixture.elevationMm ?? 0);
  const rotY = degToRad(fixture.rotationDeg ?? 0);

  const quartzTex = useMemo(() => {
    if (fixture.kind !== 'kitchen-counter' && fixture.kind !== 'kitchen-island') return null;
    return createQuartzStoneTexture(Math.max(w, d), 0.8);
  }, [fixture.kind, w, d]);

  useEffect(() => {
    return () => {
      quartzTex?.dispose();
    };
  }, [quartzTex]);

  if (fixture.modelPath) {
    return (
      <group position={[x, elev, z]} rotation={[0, rotY, 0]}>
        <Suspense fallback={null}>
          <LoadedFixtureGlb modelPath={fixture.modelPath} />
        </Suspense>
        {/* 대림바스 세면기 위 벽면 거울 (욕실1·2는 전용 와이드 미러 수납장 사용) */}
        {fixture.kind === 'vanity' &&
          fixture.id !== 'builtin-bath1-vanity' &&
          fixture.id !== 'builtin-bath2-vanity' && (
            <mesh position={[0, h + 0.48, -d / 2 + 0.02]} castShadow>
              <boxGeometry args={[w * 1.05, 0.72, 0.025]} />
              <meshStandardMaterial color="#bae6fd" roughness={0.08} metalness={0.75} />
              <Edges threshold={15} color="#94a3b8" />
            </mesh>
          )}
      </group>
    );
  }

  if (fixture.kind === 'bathtub') {
    const wallT = 0.065;
    return (
      <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
        {/* 욕조 외벽 4면 + 바닥 */}
        <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.12, d]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} metalness={0.05} />
        </mesh>
        <mesh position={[-w / 2 + wallT / 2, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[wallT, h, d]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} metalness={0.05} />
          <Edges threshold={20} color="#cbd5e1" />
        </mesh>
        <mesh position={[w / 2 - wallT / 2, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[wallT, h, d]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} metalness={0.05} />
          <Edges threshold={20} color="#cbd5e1" />
        </mesh>
        <mesh position={[0, h / 2, -d / 2 + wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[w - wallT * 2, h, wallT]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} metalness={0.05} />
        </mesh>
        <mesh position={[0, h / 2, d / 2 - wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[w - wallT * 2, h, wallT]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} metalness={0.05} />
        </mesh>
        {/* 욕조 내부 바닥 & 크롬 수전 */}
        <mesh position={[0, 0.14, 0]}>
          <boxGeometry args={[w - wallT * 2, 0.02, d - wallT * 2]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} />
        </mesh>
        <mesh position={[0, h + 0.05, -d / 2 + 0.06]} castShadow>
          <boxGeometry args={[0.16, 0.05, 0.08]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.88} />
        </mesh>
      </group>
    );
  }

  if (fixture.kind === 'vanity') {
    const counterY = h;
    return (
      <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
        {/* 하부 세면대 장 (벽부착형) */}
        <mesh position={[0, counterY - 0.24, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.44, d]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.35} metalness={0.05} />
          <Edges threshold={15} color="#cbd5e1" />
        </mesh>
        {/* 도기 세면볼 */}
        <mesh position={[0, counterY + 0.01, 0.02]}>
          <boxGeometry args={[w * 0.62, 0.03, d * 0.64]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.1} />
        </mesh>
        {/* 크롬 수전 */}
        <mesh position={[0, counterY + 0.08, -d / 2 + 0.07]} castShadow>
          <cylinderGeometry args={[0.014, 0.016, 0.14, 14]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.9} />
        </mesh>
        {/* 벽면 거울 */}
        <mesh position={[0, counterY + 0.52, -d / 2 + 0.02]} castShadow>
          <boxGeometry args={[w * 0.92, 0.72, 0.025]} />
          <meshStandardMaterial color="#bae6fd" roughness={0.08} metalness={0.75} />
          <Edges threshold={15} color="#94a3b8" />
        </mesh>
      </group>
    );
  }

  if (fixture.kind === 'toilet') {
    return (
      <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
        {/* 후면 물탱크 */}
        <mesh position={[0, 0.42, -d / 2 + 0.11]} castShadow receiveShadow>
          <boxGeometry args={[w * 0.9, 0.68, 0.2]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.18} metalness={0.05} />
          <Edges threshold={15} color="#cbd5e1" />
        </mesh>
        {/* 하부 받침대 */}
        <mesh position={[0, 0.18, 0.02]} castShadow receiveShadow>
          <cylinderGeometry args={[w * 0.34, w * 0.28, 0.36, 20]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.2} />
        </mesh>
        {/* 변좌(시트) */}
        <mesh position={[0, 0.38, 0.08]} castShadow receiveShadow>
          <cylinderGeometry args={[w * 0.46, w * 0.42, 0.08, 24]} />
          <meshStandardMaterial color="#ffffff" roughness={0.15} />
        </mesh>
      </group>
    );
  }

  if (fixture.kind === 'shower-booth') {
    return (
      <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
        {/* 샤워실 바닥 단차 트레이 */}
        <mesh position={[0, 0.015, 0]} receiveShadow>
          <boxGeometry args={[w, 0.03, d]} />
          <meshStandardMaterial color="#b0b5bc" roughness={0.55} />
        </mesh>
        {/* 북측 강화유리 파티션 + 출입문 (슬림 크롬 프레임 + 수평 도어 손잡이) */}
        <mesh position={[0, h / 2, -d / 2 + 0.015]}>
          <boxGeometry args={[w, h, 0.012]} />
          <meshPhysicalMaterial
            color="#e2f1f8"
            transparent
            opacity={0.24}
            roughness={0.06}
            metalness={0.1}
          />
          <Edges threshold={15} color="#94a3b8" />
        </mesh>
        {/* 상부·측면 크롬 슬림 프레임 바 */}
        <mesh position={[0, h, -d / 2 + 0.015]}>
          <boxGeometry args={[w, 0.022, 0.022]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.88} />
        </mesh>
        <mesh position={[0, h / 2, -d / 2 + 0.015]}>
          <boxGeometry args={[0.018, h, 0.022]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.88} />
        </mesh>
        {/* 유리 샤워부스 문 크롬 수평 손잡이 */}
        <mesh position={[w * 0.25, 1.02, -d / 2 - 0.02]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.01, 0.01, 0.34, 12]} />
          <meshStandardMaterial color="#d8dee6" roughness={0.18} metalness={0.92} />
        </mesh>
        {/* 서측 벽면 화이트 선반형 샤워 수전 + 샴푸 보틀 2개 + 하부 유리 선반 */}
        <group position={[-w / 2 + 0.08, 0, 0]}>
          <mesh position={[0.02, 0.92, 0]} castShadow>
            <boxGeometry args={[0.12, 0.075, 0.34]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.22} metalness={0.06} />
          </mesh>
          {[-0.06, 0.06].map((sz, i) => (
            <mesh key={`b2-shampoo-${i}`} position={[0.02, 1.03, sz]} castShadow>
              <cylinderGeometry args={[0.026, 0.028, 0.15, 12]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0.02, 0.68, 0]}>
            <boxGeometry args={[0.1, 0.014, 0.32]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.2} metalness={0.2} />
          </mesh>
          {/* 크롬 슬라이드바 & 핸드샤워기 */}
          <mesh position={[-0.01, 1.52, 0.02]} castShadow>
            <cylinderGeometry args={[0.011, 0.011, 0.92, 12]} />
            <meshStandardMaterial color="#d4dae2" roughness={0.18} metalness={0.9} />
          </mesh>
          <mesh position={[0.06, 1.82, 0.02]} rotation={[0, 0, -0.45]} castShadow>
            <cylinderGeometry args={[0.052, 0.02, 0.04, 16]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.88} />
          </mesh>
          {/* 상부 사각 해바라기 레인 샤워헤드 */}
          <mesh position={[0.18, 2.08, 0]} castShadow>
            <boxGeometry args={[0.24, 0.016, 0.24]} />
            <meshStandardMaterial color="#d8dee6" roughness={0.18} metalness={0.92} />
          </mesh>
        </group>
        {/* 샤워부스 구석 화이트 화분 & 그린 잎사귀 디테일 */}
        <group position={[-w / 2 + 0.16, 0.03, -d / 2 + 0.14]}>
          <mesh position={[0, 0.13, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.05, 0.26, 14]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.32, 0]}>
            <coneGeometry args={[0.11, 0.22, 8]} />
            <meshStandardMaterial color="#4d7c4f" roughness={0.75} />
          </mesh>
        </group>
      </group>
    );
  }

  if (fixture.kind === 'closet-rack') {
    const postCount = Math.max(2, Math.round(w / 0.65) + 1);
    const postXs = Array.from({ length: postCount }, (_, i) =>
      -w / 2 + 0.03 + (i * (w - 0.06)) / (postCount - 1),
    );
    const shelfYs = [0.12, 1.78, h - 0.03];
    const garmentColors = ['#94a3b8', '#cbd5e1', '#64748b', '#d6ccc2', '#475569'];
    const garmentCount = Math.max(3, Math.floor(w / 0.16));

    return (
      <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
        {/* 수직 오픈 프레임 기둥 */}
        {postXs.map((px, idx) => (
          <group key={`post-${idx}`} position={[px, 0, 0]}>
            <mesh position={[0, h / 2, -d / 2 + 0.02]} castShadow>
              <boxGeometry args={[0.026, h, 0.026]} />
              <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.75} />
            </mesh>
            <mesh position={[0, h / 2, d / 2 - 0.02]} castShadow>
              <boxGeometry args={[0.026, h, 0.026]} />
              <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.75} />
            </mesh>
          </group>
        ))}

        {/* 상/하부 우드 오픈 선반 */}
        {shelfYs.map((sy, idx) => (
          <mesh key={`shelf-${idx}`} position={[0, sy, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.024, d - 0.02]} />
            <meshStandardMaterial color="#d6c4ae" roughness={0.58} metalness={0.04} />
            <Edges threshold={20} color="#a8937c" />
          </mesh>
        ))}

        {/* 크롬 행거봉 */}
        <mesh position={[0, 1.68, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, w - 0.04, 16]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.9} />
        </mesh>

        {/* 걸려 있는 의류 실루엣 */}
        {Array.from({ length: garmentCount }, (_, i) => {
          const gx = -w / 2 + 0.12 + (i * (w - 0.24)) / Math.max(1, garmentCount - 1);
          const gH = 0.72 + (i % 3) * 0.14;
          return (
            <mesh key={`garment-${i}`} position={[gx, 1.65 - gH / 2, 0]} castShadow>
              <boxGeometry args={[0.045, gH, d * 0.72]} />
              <meshStandardMaterial
                color={garmentColors[i % garmentColors.length]}
                roughness={0.88}
              />
            </mesh>
          );
        })}
      </group>
    );
  }

  if (fixture.kind === 'entrance-pantry') {
    // 현관 좌측 대형 창고 (사진 84B 현관 창고 디자인 기반 · 101B 확장 규격)
    // 내부: 실버 알루미늄 수직 포스트 + ㄷ자 애쉬토프 우드 선반 + 하부 골프백 오픈 수납
    const shelfDepth = 0.28;
    const wallT = 0.028;
    const upperShelfYs = [1.26, 1.72, h - 0.04];
    const sideLowerShelfYs = [0.42, 0.84];
    const woodMat = '#c4b8ac';
    const frameWood = '#7d7168';
    const aluMat = '#c4cbd2';

    return (
      <group position={[x, 0, z]}>
        {/* 외부 애쉬토프 우드 문틀 (상단/좌/우 측판) */}
        <mesh position={[0, h - 0.022, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.044, d]} />
          <meshStandardMaterial color={frameWood} roughness={0.58} />
        </mesh>
        <mesh position={[0, h / 2, -d / 2 + wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[w, h, wallT]} />
          <meshStandardMaterial color={frameWood} roughness={0.58} />
        </mesh>
        <mesh position={[0, h / 2, d / 2 - wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[w, h, wallT]} />
          <meshStandardMaterial color={frameWood} roughness={0.58} />
        </mesh>
        {/* 후면(+X) 어두운 토프 마감벽 */}
        <mesh position={[w / 2 - 0.012, h / 2, 0]} receiveShadow>
          <boxGeometry args={[0.024, h, d - wallT * 2]} />
          <meshStandardMaterial color="#6e645c" roughness={0.75} />
        </mesh>

        {/* 실버 알루미늄 수직 시스템 포스트 (4개) */}
        {[-d * 0.22, d * 0.22].map((pz, idx) => (
          <group key={`pantry-post-${idx}`}>
            <mesh position={[w / 2 - shelfDepth, h / 2, pz]} castShadow>
              <boxGeometry args={[0.026, h - 0.04, 0.026]} />
              <meshStandardMaterial color={aluMat} roughness={0.28} metalness={0.82} />
            </mesh>
            <mesh position={[w / 2 - 0.035, h / 2, pz]} castShadow>
              <boxGeometry args={[0.022, h - 0.04, 0.022]} />
              <meshStandardMaterial color={aluMat} roughness={0.28} metalness={0.82} />
            </mesh>
          </group>
        ))}

        {/* 상부 ㄷ자 전체 시스템 선반 (후면 + 북측 + 남측 + 실버 코너 브라켓) */}
        {upperShelfYs.map((sy, i) => (
          <group key={`pantry-u-${i}`} position={[0, sy, 0]}>
            <mesh position={[w / 2 - shelfDepth / 2 - 0.02, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[shelfDepth, 0.024, d - wallT * 2]} />
              <meshStandardMaterial color={woodMat} roughness={0.52} />
            </mesh>
            <mesh
              position={[-shelfDepth / 2 + 0.01, 0, -d / 2 + wallT + shelfDepth / 2]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[w - shelfDepth - 0.02, 0.024, shelfDepth]} />
              <meshStandardMaterial color={woodMat} roughness={0.52} />
            </mesh>
            <mesh
              position={[-shelfDepth / 2 + 0.01, 0, d / 2 - wallT - shelfDepth / 2]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[w - shelfDepth - 0.02, 0.024, shelfDepth]} />
              <meshStandardMaterial color={woodMat} roughness={0.52} />
            </mesh>
            {/* 실버 엔드 브라켓 */}
            <mesh position={[-w / 2 + 0.05, -0.008, -d / 2 + wallT + shelfDepth - 0.02]}>
              <boxGeometry args={[0.07, 0.022, 0.04]} />
              <meshStandardMaterial color={aluMat} roughness={0.25} metalness={0.85} />
            </mesh>
            <mesh position={[-w / 2 + 0.05, -0.008, d / 2 - wallT - shelfDepth + 0.02]}>
              <boxGeometry args={[0.07, 0.022, 0.04]} />
              <meshStandardMaterial color={aluMat} roughness={0.25} metalness={0.85} />
            </mesh>
          </group>
        ))}

        {/* 하부 좌·우측 측면 선반 (중앙은 골프백 등 대형 용품 수납 위해 오픈) */}
        {sideLowerShelfYs.map((sy, i) => (
          <group key={`pantry-side-${i}`} position={[0, sy, 0]}>
            <mesh position={[0.02, 0, -d / 2 + wallT + 0.22]} castShadow receiveShadow>
              <boxGeometry args={[w - 0.06, 0.024, 0.42]} />
              <meshStandardMaterial color={woodMat} roughness={0.52} />
            </mesh>
            <mesh position={[0.02, 0, d / 2 - wallT - 0.22]} castShadow receiveShadow>
              <boxGeometry args={[w - 0.06, 0.024, 0.42]} />
              <meshStandardMaterial color={woodMat} roughness={0.52} />
            </mesh>
          </group>
        ))}

        {/* 수납 소품 디테일 (골프백 2개 + 캠핑 쿨러 + 캠핑 랜턴 2개 + 폼롤러) */}
        {/* 중앙 하부 골프백 2개 */}
        <group position={[w / 2 - 0.2, 0, -0.11]}>
          <mesh position={[0, 0.46, 0]} castShadow>
            <cylinderGeometry args={[0.085, 0.095, 0.9, 16]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.98, 0]}>
            <cylinderGeometry args={[0.045, 0.05, 0.16, 12]} />
            <meshStandardMaterial color="#1e293b" roughness={0.55} />
          </mesh>
        </group>
        <group position={[w / 2 - 0.2, 0, 0.11]}>
          <mesh position={[0, 0.48, 0]} castShadow>
            <cylinderGeometry args={[0.09, 0.1, 0.94, 16]} />
            <meshStandardMaterial color="#1c2026" roughness={0.48} />
          </mesh>
          <mesh position={[0, 1.0, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.16, 12]} />
            <meshStandardMaterial color="#991b1b" roughness={0.55} />
          </mesh>
        </group>
        {/* 상단 선반 딥그린·화이트 캠핑 아이스박스 */}
        <group position={[w / 2 - 0.16, 1.42, 0.46]}>
          <mesh castShadow>
            <boxGeometry args={[0.22, 0.26, 0.34]} />
            <meshStandardMaterial color="#145344" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.11, 0]}>
            <boxGeometry args={[0.23, 0.07, 0.35]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
        </group>
        {/* 중앙 선반 캠핑 랜턴 2개 */}
        {[-0.08, 0.08].map((lz, idx) => (
          <mesh key={`lantern-${idx}`} position={[w / 2 - 0.16, 1.37, lz]} castShadow>
            <cylinderGeometry args={[0.045, 0.05, 0.19, 14]} />
            <meshStandardMaterial color="#e7dec8" roughness={0.35} metalness={0.15} />
          </mesh>
        ))}
        {/* 우측 선반 그레이 폼롤러 */}
        <mesh position={[0.04, 0.93, d / 2 - 0.22]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.065, 0.065, 0.36, 16]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.65} />
        </mesh>

        {/* 현관 쪽(-X) 클릭 개폐식 전신거울 양개 도어 (사진 84B 현관 창고 거울 도어 반영) */}
        <InteractiveCabinetDoor
          doorId={fixture.id}
          hingePos={[-w / 2 + 0.012, 0.02, -d / 2 + 0.02]}
          leafWidthZ={(d - 0.04) / 2}
          leafHeight={h - 0.04}
          leafOffsetZ={(d - 0.04) / 4}
          openAngleRad={-Math.PI * 0.52}
          facingX={-1}
          variant="mirror"
        />
        <InteractiveCabinetDoor
          doorId={fixture.id}
          hingePos={[-w / 2 + 0.012, 0.02, d / 2 - 0.02]}
          leafWidthZ={(d - 0.04) / 2}
          leafHeight={h - 0.04}
          leafOffsetZ={-(d - 0.04) / 4}
          openAngleRad={Math.PI * 0.52}
          facingX={-1}
          variant="mirror"
        />
      </group>
    );
  }

  if (fixture.kind === 'pantry-shelves') {
    // 복도 팬트리 내부 ㄱ자 시스템 선반 (도면 기준: 북측 -Z 전체 + 동측 +X PD벽면 ㄱ자 배치, 서측은 진입 통로 오픈)
    const shelfDepth = 0.36;
    const shelfYs = [0.38, 0.78, 1.18, 1.58, 1.98];
    const shelfWood = '#ded3c5';
    const aluMat = '#c2c8d0';

    return (
      <group position={[x, 0, z]}>
        {/* 실버 알루미늄 수직 포스트 (ㄱ자 북측·동측 지지대) */}
        {[
          [-w / 2 + 0.04, -d / 2 + shelfDepth],
          [-0.08, -d / 2 + shelfDepth],
          [w / 2 - shelfDepth, -d / 2 + shelfDepth],
          [w / 2 - shelfDepth, 0.12],
          [w / 2 - shelfDepth, d / 2 - 0.06],
          [-w / 2 + 0.04, -d / 2 + 0.04],
          [w / 2 - 0.04, -d / 2 + 0.04],
          [w / 2 - 0.04, d / 2 - 0.06],
        ].map(([px, pz], idx) => (
          <mesh key={`cp-post-${idx}`} position={[px, h / 2, pz]} castShadow>
            <boxGeometry args={[0.026, h - 0.04, 0.026]} />
            <meshStandardMaterial color={aluMat} roughness={0.28} metalness={0.82} />
          </mesh>
        ))}

        {/* 5단 ㄱ자 애쉬오크 우드 선반 (북측 -Z + 동측 +X) */}
        {shelfYs.map((sy, idx) => (
          <group key={`cp-tier-${idx}`} position={[0, sy, 0]}>
            {/* 북측(-Z) 메인 선반 (전체 폭) */}
            <mesh position={[0, 0, -d / 2 + shelfDepth / 2]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.024, shelfDepth]} />
              <meshStandardMaterial color={shelfWood} roughness={0.5} />
            </mesh>
            {/* 동측(+X) 측면 선반 (하단 1단은 캐리어 수납을 위해 살짝 짧게) */}
            <mesh
              position={[
                w / 2 - shelfDepth / 2,
                0,
                idx === 0 ? shelfDepth / 2 - 0.2 : shelfDepth / 2,
              ]}
              castShadow
              receiveShadow
            >
              <boxGeometry
                args={[shelfDepth, 0.024, idx === 0 ? d - shelfDepth - 0.4 : d - shelfDepth]}
              />
              <meshStandardMaterial color={shelfWood} roughness={0.5} />
            </mesh>
          </group>
        ))}

        {/* 팬트리 수납 소품 디테일 (펠트 바스켓·식자재 박스·소스병·브레드박스·하단 캐리어) */}
        {/* 최상단 펠트 수납 바스켓 2개 */}
        {[-0.22, 0.24].map((bx, i) => (
          <mesh key={`basket-${i}`} position={[bx, 2.09, -d / 2 + 0.17]} castShadow>
            <boxGeometry args={[0.3, 0.18, 0.22]} />
            <meshStandardMaterial color="#d6dae0" roughness={0.85} />
          </mesh>
        ))}
        {/* 4단 스테인리스 브레드박스 & 화이트 메쉬 바구니 */}
        <mesh position={[w / 2 - 0.24, 1.67, -d / 2 + 0.17]} castShadow>
          <boxGeometry args={[0.28, 0.15, 0.2]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.85} />
        </mesh>
        <mesh position={[w / 2 - 0.17, 1.68, -0.05]} castShadow>
          <boxGeometry args={[0.22, 0.18, 0.28]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.65} />
        </mesh>
        {/* 3단 파스타 박스 & 토마토 소스 병 */}
        <mesh position={[-0.08, 1.29, -d / 2 + 0.17]} castShadow>
          <boxGeometry args={[0.24, 0.19, 0.14]} />
          <meshStandardMaterial color="#e5e7eb" roughness={0.6} />
        </mesh>
        {[0.14, 0.23].map((jx, i) => (
          <mesh key={`jar-${i}`} position={[jx, 1.27, -d / 2 + 0.17]} castShadow>
            <cylinderGeometry args={[0.035, 0.038, 0.17, 12]} />
            <meshStandardMaterial color="#991b1b" roughness={0.25} />
          </mesh>
        ))}
        {/* 우측 2단 민트 수납박스 */}
        <mesh position={[w / 2 - 0.17, 0.88, 0.15]} castShadow>
          <boxGeometry args={[0.2, 0.18, 0.22]} />
          <meshStandardMaterial color="#8fb8bc" roughness={0.55} />
        </mesh>
        {/* 우측 바닥 실버 하드캐리어 */}
        <mesh position={[w / 2 - 0.22, 0.34, d / 2 - 0.22]} castShadow>
          <boxGeometry args={[0.26, 0.66, 0.42]} />
          <meshStandardMaterial color="#64748b" roughness={0.32} metalness={0.55} />
        </mesh>
      </group>
    );
  }

  if (fixture.kind === 'shoe-cabinet') {
    // 현관 우측 붙박이 신발장 (사진 84B 현관 신발장 디자인 반영 · +X 정면 개방형)
    // 웜그레이-토프 애쉬우드 본체 + 다단 신발 선반 + 중앙 2단 서랍 + 좌측 우산꽂이/소화기 구역 + 중앙 실버 몰딩
    const wallT = 0.024;
    const bodyWood = '#857970';
    const shelfWood = '#9c9086';
    const drawerWood = '#a69a90';
    const shelfYs = [0.22, 0.56, 0.9, 1.32, 1.66, 1.98];

    return (
      <group position={[x, 0, z]}>
        {/* 하부 띄움 걸레받이 (간접조명 느낌) */}
        <mesh position={[-0.04, 0.07, 0]} receiveShadow>
          <boxGeometry args={[w - 0.08, 0.14, d - 0.04]} />
          <meshStandardMaterial color="#333840" roughness={0.7} />
        </mesh>
        {/* 상판·측판·후면판 (-X 벽면 쪽) */}
        <mesh position={[0, h - 0.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, 0.04, d]} />
          <meshStandardMaterial color={bodyWood} roughness={0.55} />
        </mesh>
        <mesh position={[0, h / 2 + 0.07, -d / 2 + wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[w, h - 0.14, wallT]} />
          <meshStandardMaterial color={bodyWood} roughness={0.55} />
        </mesh>
        <mesh position={[0, h / 2 + 0.07, d / 2 - wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[w, h - 0.14, wallT]} />
          <meshStandardMaterial color={bodyWood} roughness={0.55} />
        </mesh>
        <mesh position={[-w / 2 + 0.012, h / 2 + 0.07, 0]} receiveShadow>
          <boxGeometry args={[0.024, h - 0.14, d - wallT * 2]} />
          <meshStandardMaterial color="#6d635b" roughness={0.65} />
        </mesh>

        {/* 중앙 수직 칸막이 + 실버 알루미늄 센터 몰딩바 */}
        <mesh position={[0, h / 2 + 0.07, 0]} castShadow>
          <boxGeometry args={[w - 0.03, h - 0.16, 0.026]} />
          <meshStandardMaterial color={bodyWood} roughness={0.55} />
        </mesh>
        <mesh position={[w / 2 - 0.012, h / 2 + 0.07, 0]}>
          <boxGeometry args={[0.024, h - 0.16, 0.042]} />
          <meshStandardMaterial color="#6b7280" roughness={0.28} metalness={0.78} />
        </mesh>

        {/* 내부 다단 신발 선반 (좌/우 2열) */}
        {shelfYs.map((sy, idx) => (
          <group key={`shoe-shelf-${idx}`} position={[0, sy, 0]}>
            {/* 남측(+Z) 우측 베이 선반 */}
            <mesh position={[0, 0, d * 0.25]} castShadow receiveShadow>
              <boxGeometry args={[w - 0.04, 0.02, d * 0.46]} />
              <meshStandardMaterial color={shelfWood} roughness={0.52} />
            </mesh>
            {/* 북측(-Z) 좌측 베이: 상부 선반 + 우산꽂이 구역 분리 */}
            {sy >= 1.3 ? (
              <mesh position={[0, 0, -d * 0.25]} castShadow receiveShadow>
                <boxGeometry args={[w - 0.04, 0.02, d * 0.46]} />
                <meshStandardMaterial color={shelfWood} roughness={0.52} />
              </mesh>
            ) : (
              <mesh position={[0, 0, -d * 0.14]} castShadow receiveShadow>
                <boxGeometry args={[w - 0.04, 0.02, d * 0.24]} />
                <meshStandardMaterial color={shelfWood} roughness={0.52} />
              </mesh>
            )}
          </group>
        ))}

        {/* 우측(+Z) 베이 중앙 서랍장 2칸 (사진 속 서랍 디테일) */}
        <mesh position={[0.01, 1.11, d * 0.25]} castShadow receiveShadow>
          <boxGeometry args={[w - 0.05, 0.22, d * 0.45]} />
          <meshStandardMaterial color={drawerWood} roughness={0.48} />
          <Edges threshold={15} color="#6d635b" />
        </mesh>

        {/* 좌측(-Z) 하부 우산꽂이 프레임 & 미니 소화기 디테일 */}
        <mesh position={[0.02, 0.68, -d * 0.37]} castShadow>
          <boxGeometry args={[0.02, 0.92, 0.24]} />
          <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.6} />
        </mesh>
        <mesh position={[0.02, 0.36, -d * 0.29]} castShadow>
          <cylinderGeometry args={[0.042, 0.042, 0.28, 14]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.32} metalness={0.25} />
        </mesh>

        {/* 정면(+X) 클릭 개폐식 매트 화이트 3짝 도어 (사진 84B 현관 신발장 도어 반영) */}
        {/* 좌측(-Z) 도어 */}
        <InteractiveCabinetDoor
          doorId={`${fixture.id}-left`}
          hingePos={[w / 2 - 0.01, 0.14, -d / 2 + 0.015]}
          leafWidthZ={(d - 0.03) / 3}
          leafHeight={h - 0.16}
          leafOffsetZ={(d - 0.03) / 6}
          openAngleRad={Math.PI * 0.52}
          facingX={1}
          variant="white-matte"
        />
        {/* 중앙 도어 */}
        <InteractiveCabinetDoor
          doorId={`${fixture.id}-right`}
          hingePos={[w / 2 - 0.01, 0.14, -d / 2 + 0.015 + (d - 0.03) / 3]}
          leafWidthZ={(d - 0.03) / 3}
          leafHeight={h - 0.16}
          leafOffsetZ={(d - 0.03) / 6}
          openAngleRad={Math.PI * 0.52}
          facingX={1}
          variant="white-matte"
        />
        {/* 우측(+Z) 도어 */}
        <InteractiveCabinetDoor
          doorId={`${fixture.id}-right`}
          hingePos={[w / 2 - 0.01, 0.14, d / 2 - 0.015]}
          leafWidthZ={(d - 0.03) / 3}
          leafHeight={h - 0.16}
          leafOffsetZ={-(d - 0.03) / 6}
          openAngleRad={-Math.PI * 0.52}
          facingX={1}
          variant="white-matte"
        />
      </group>
    );
  }

  if (fixture.kind === 'fridge-overhead') {
    return (
      <group position={[x, elev, z]}>
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#ebe6de" roughness={0.55} metalness={0.05} />
          <Edges threshold={15} color="#cbd5e1" />
        </mesh>
      </group>
    );
  }

  if (fixture.kind === 'kitchen-island') {
    // 벽부착형 아일랜드 식탁 (사진 84B 주방 아일랜드 반영 · 남측 벽면 밀착 + 주방 쪽(-X) 하부 수납장 4도어 + 가전 서랍)
    const topH = 0.038;
    const kickH = 0.095;
    const bodyH = h - topH - kickH;
    const doorCount = 4;
    const doorW = (d - 0.06) / doorCount;
    const cabColor = '#dcd7cf';

    return (
      <group position={[x, 0, z]}>
        {/* 하부 걸레받이 */}
        <mesh position={[0, kickH / 2, 0]} receiveShadow>
          <boxGeometry args={[w - 0.1, kickH, d - 0.06]} />
          <meshStandardMaterial color="#475569" roughness={0.72} />
        </mesh>
        {/* 아일랜드 하부 수납 본체 */}
        <mesh position={[0, kickH + bodyH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w - 0.06, bodyH, d - 0.04]} />
          <meshStandardMaterial color={cabColor} roughness={0.46} metalness={0.04} />
          <Edges threshold={15} color="#c5bfb6" />
        </mesh>
        {/* 주방 측(-X) 상단 블랙 매립 C-찬넬 손잡이 홈 */}
        <mesh position={[-w / 2 + 0.028, h - topH - 0.014, 0]}>
          <boxGeometry args={[0.012, 0.024, d - 0.05]} />
          <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.35} />
        </mesh>
        {/* 주방 측(-X) 하부 수납장 4짝 도어 분할선 & 북단 가전 슬라이드 서랍 */}
        {Array.from({ length: doorCount }, (_, i) => {
          const dz = -d / 2 + 0.03 + (i + 0.5) * doorW;
          return (
            <group key={`island-door-${i}`} position={[-w / 2 + 0.024, kickH + bodyH / 2 - 0.012, dz]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[0.018, bodyH - 0.028, doorW - 0.008]} />
                <meshStandardMaterial color={cabColor} roughness={0.44} metalness={0.04} />
                <Edges threshold={15} color="#b8b2a8" />
              </mesh>
              {/* 북단(첫번째 칸) 밥솥/소형가전 오픈 슬라이드 트레이 디테일 */}
              {i === 0 && (
                <mesh position={[-0.01, 0.08, 0]}>
                  <boxGeometry args={[0.008, 0.14, doorW - 0.04]} />
                  <meshStandardMaterial color="#1e2228" roughness={0.3} />
                </mesh>
              )}
            </group>
          );
        })}
        {/* 거실/식당 측(+X) 매트 패널 마감 */}
        <mesh position={[w / 2 - 0.024, kickH + bodyH / 2, 0]} receiveShadow>
          <boxGeometry args={[0.016, bodyH, d - 0.04]} />
          <meshStandardMaterial color={cabColor} roughness={0.46} />
        </mesh>
        {/* 라이트 그레이 엔지니어드 스톤 상판 */}
        <mesh position={[0, h - topH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, topH, d]} />
          <meshStandardMaterial map={quartzTex} roughness={0.26} metalness={0.05} />
          <Edges threshold={15} color="#cbd5e1" />
        </mesh>
        {/* 상판 위 블랙 세라믹 화병 2개 소품 (사진 디테일) */}
        <mesh position={[-0.05, h + 0.16, -0.18]} castShadow>
          <cylinderGeometry args={[0.05, 0.065, 0.32, 16]} />
          <meshStandardMaterial color="#1f2226" roughness={0.45} />
        </mesh>
        <mesh position={[0.06, h + 0.1, 0.02]} castShadow>
          <cylinderGeometry args={[0.055, 0.05, 0.2, 16]} />
          <meshStandardMaterial color="#272a30" roughness={0.45} />
        </mesh>
      </group>
    );
  }

  // kitchen-counter (인덕션+후드+오븐 조리대 / 수전+상부장+주방TV 싱크대)
  const topH = 0.036;
  const kickH = 0.1;
  const bodyH = h - topH - kickH;
  const upperCabY = 1.48;
  const upperCabH = 0.85;
  const upperCabD = 0.37;

  return (
    <group position={[x, 0, z]}>
      {/* 하부 걸레받이 */}
      <mesh position={[0, kickH / 2, 0]} receiveShadow>
        <boxGeometry args={[w - 0.04, kickH, d - 0.04]} />
        <meshStandardMaterial color="#475569" roughness={0.75} />
      </mesh>
      {/* 하부장 본체 (매트 웜그레이지) */}
      <mesh position={[0, kickH + bodyH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w - 0.01, bodyH, d - 0.01]} />
        <meshStandardMaterial color="#dcd7cf" roughness={0.46} metalness={0.04} />
        <Edges threshold={15} color="#c5bfb6" />
      </mesh>
      {/* 라이트 그레이 엔지니어드 스톤 상판 */}
      <mesh position={[0, h - topH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, topH, d]} />
        <meshStandardMaterial map={quartzTex} roughness={0.28} metalness={0.05} />
        <Edges threshold={15} color="#cbd5e1" />
      </mesh>

      {/* 인덕션 + 빌트인 오븐 + 하부 수납장 도어 + 상부장 + 파세코 슬림 후드 */}
      {fixture.hasCooktop && (
        <group>
          {/* 정면(+X) 상단 블랙 매립 C-찬넬 손잡이 홈 */}
          <mesh position={[w / 2 - 0.002, h - topH - 0.014, 0]}>
            <boxGeometry args={[0.012, 0.024, d - 0.02]} />
            <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.35} />
          </mesh>
          {/* 정면(+X) 좌·우측 하부 수납장 도어 (코너 도어 + 오븐 옆 서랍장) */}
          {[-0.6, 0.6].map((dz, i) => (
            <mesh
              key={`cook-door-${i}`}
              position={[w / 2 - 0.002, kickH + bodyH / 2 - 0.012, dz]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.016, bodyH - 0.028, 0.56]} />
              <meshStandardMaterial color="#dcd7cf" roughness={0.44} metalness={0.04} />
              <Edges threshold={15} color="#b8b2a8" />
            </mesh>
          ))}

          {/* 서측(-X) 벽면 미드웨이 엔지니어드 스톤 백스플래시 (인덕션 구간은 후드 높이까지 연장) */}
          <mesh position={[-w / 2 + 0.012, h + 0.375, 0]} receiveShadow>
            <boxGeometry args={[0.022, 0.75, d]} />
            <meshStandardMaterial map={quartzTex} roughness={0.32} metalness={0.04} />
          </mesh>

          {/* 삼성 비스포크 스타일 화이트 3구 인덕션 */}
          <group position={[0.02, h + 0.006, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.52, 0.012, 0.62]} />
              <meshStandardMaterial color="#f8f8f6" roughness={0.14} metalness={0.08} />
              <Edges threshold={15} color="#cbd5e1" />
            </mesh>
            {[
              [-0.1, -0.15, 0.09],
              [-0.1, 0.14, 0.1],
              [0.1, 0.0, 0.08],
            ].map(([bx, bz, r], i) => (
              <mesh key={i} position={[bx, 0.007, bz]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[r - 0.008, r, 28]} />
                <meshBasicMaterial color="#94a3b8" />
              </mesh>
            ))}
            <mesh position={[0.21, 0.007, 0]}>
              <boxGeometry args={[0.045, 0.003, 0.34]} />
              <meshStandardMaterial color="#181c24" roughness={0.2} />
            </mesh>
          </group>

          {/* 하부장 빌트인 블랙 글래스 광파 오븐 (+X 정면, 다이얼·디스플레이·손잡이 포함) */}
          <group position={[w / 2 + 0.004, 0.48, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.02, 0.58, 0.6]} />
              <meshStandardMaterial color="#15181e" roughness={0.16} metalness={0.35} />
              <Edges threshold={15} color="#334155" />
            </mesh>
            {/* 상부 컨트롤 다이얼 2개 */}
            {[-0.2, 0.2].map((kz, i) => (
              <mesh key={`oven-knob-${i}`} position={[0.018, 0.23, kz]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.02, 0.02, 0.02, 14]} />
                <meshStandardMaterial color="#272b33" roughness={0.3} metalness={0.6} />
              </mesh>
            ))}
            {/* 중앙 블랙 투시창 프레임 */}
            <mesh position={[0.012, -0.04, 0]}>
              <boxGeometry args={[0.004, 0.34, 0.48]} />
              <meshStandardMaterial color="#232830" roughness={0.12} metalness={0.5} />
            </mesh>
            {/* 오븐 손잡이 바 */}
            <mesh position={[0.028, 0.14, 0]} castShadow>
              <boxGeometry args={[0.018, 0.022, 0.5]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.85} />
            </mesh>
          </group>

          {/* ㄱ자 연결 상부 수납장 (서측 -X 벽면):
              - 코너~중간 좌측(+Z) 구간: 하단 1.48m (낮은 단, 싱크대 우측 상부장과 ㄱ자로 직결)
              - 인덕션 직상부 우측(-Z) 구간: 하단 1.60m (120mm 높게 단차 적용 + 하부 파세코 슬림 후드) */}
          {/* 1) 코너 연결 좌측(+Z) 낮은 상부장 (Z 로컬: +0.40 ~ +1.645 -> 싱크대 남측 벽면까지 빈틈없이 ㄱ자 연결) */}
          <group position={[-w / 2 + upperCabD / 2, 0, 1.02]}>
            <mesh position={[0, upperCabY + upperCabH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[upperCabD, upperCabH, 1.25]} />
              <meshStandardMaterial color="#f2f0ec" roughness={0.44} metalness={0.03} />
              <Edges threshold={15} color="#d4d4d8" />
            </mesh>
            {/* 도어 분할선 */}
            <mesh position={[upperCabD / 2 + 0.002, upperCabY + upperCabH / 2, -0.18]}>
              <boxGeometry args={[0.004, upperCabH - 0.01, 0.005]} />
              <meshStandardMaterial color="#a1a1aa" roughness={0.5} />
            </mesh>
          </group>

          {/* 2) 인덕션 상부 우측(-Z) 높은 단차 상부장 (하단 1.60m, 높이 0.73m · 좌측보다 120mm 높음) */}
          <group position={[-w / 2 + upperCabD / 2, 0, -0.25]}>
            <mesh position={[0, 1.6 + 0.73 / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[upperCabD, 0.73, 1.3]} />
              <meshStandardMaterial color="#f2f0ec" roughness={0.44} metalness={0.03} />
              <Edges threshold={15} color="#d4d4d8" />
            </mesh>
            {/* 2도어 중앙 분할선 */}
            <mesh position={[upperCabD / 2 + 0.002, 1.6 + 0.73 / 2, 0]}>
              <boxGeometry args={[0.004, 0.72, 0.005]} />
              <meshStandardMaterial color="#a1a1aa" roughness={0.5} />
            </mesh>
          </group>

          {/* 3) 파세코 스타일 슬림 빌트인 레인지 후드 (높은 단차 상부장 하단 1.54~1.60m 부착) */}
          <group position={[-w / 2 + 0.27, 1.57, -0.25]}>
            {/* 본체 스테인리스 하우징 */}
            <mesh castShadow>
              <boxGeometry args={[0.5, 0.056, 1.18]} />
              <meshStandardMaterial color="#d4d8de" roughness={0.32} metalness={0.68} />
            </mesh>
            {/* 전면 블랙 글래스 터치 컨트롤 바 (+X 정면) */}
            <mesh position={[0.252, 0, 0]}>
              <boxGeometry args={[0.012, 0.058, 1.19]} />
              <meshStandardMaterial color="#14171c" roughness={0.14} metalness={0.35} />
            </mesh>
            {/* 하부 2구 알루미늄 메쉬 필터 그릴 */}
            {[-0.26, 0.26].map((fz, i) => (
              <mesh key={`hood-filter-${i}`} position={[-0.01, -0.029, fz]}>
                <boxGeometry args={[0.38, 0.005, 0.44]} />
                <meshStandardMaterial color="#bfc6ce" roughness={0.42} metalness={0.78} />
              </mesh>
            ))}
          </group>

          {/* 4) 코너 낮은 상부장 하단 블랙 2단 미드웨이 수납 선반 (사진 84B 코너 선반 디테일) */}
          <group position={[-w / 2 + 0.1, upperCabY - 0.17, 0.86]}>
            <mesh castShadow>
              <boxGeometry args={[0.18, 0.34, 0.68]} />
              <meshStandardMaterial color="#23262c" roughness={0.48} metalness={0.22} />
            </mesh>
            <mesh position={[0.01, 0, 0]}>
              <boxGeometry args={[0.16, 0.014, 0.66]} />
              <meshStandardMaterial color="#383c44" roughness={0.45} />
            </mesh>
            {/* 선반 위 오일병·양념통 디테일 */}
            {[0.18, 0.06, -0.08].map((bz, i) => (
              <mesh key={`spice-${i}`} position={[0.01, -0.08, bz]}>
                <cylinderGeometry args={[0.024, 0.026, 0.14, 10]} />
                <meshStandardMaterial color={i === 0 ? '#3f6212' : '#78350f'} roughness={0.35} />
              </mesh>
            ))}
          </group>
        </group>
      )}

      {/* 수전 싱크대 + 좌측 빌트인 식기세척기 + 하부 수납장 도어 + 상부장 + 주방 TV */}
      {fixture.hasSink && (
        <group>
          {/* 정면(-Z) 상단 블랙 매립 C-찬넬 손잡이 홈 */}
          <mesh position={[0, h - topH - 0.014, -d / 2 + 0.002]}>
            <boxGeometry args={[w - 0.02, 0.024, 0.012]} />
            <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.35} />
          </mesh>

          {/* 수전 좌측(+X, 다용도실 문 옆) 빌트인 식기세척기 (사진 84B 수전 좌측 하부 반영) */}
          <group position={[w / 2 - 0.34, kickH + bodyH / 2 - 0.012, -d / 2 - 0.004]}>
            {/* 식기세척기 전면 매트 웜그레이지 도어 */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[0.6, bodyH - 0.028, 0.018]} />
              <meshStandardMaterial color="#dcd7cf" roughness={0.42} metalness={0.05} />
              <Edges threshold={15} color="#b8b2a8" />
            </mesh>
            {/* 식기세척기 상단 브러시드 스테인리스 컨트롤 패널 바 */}
            <mesh position={[0, (bodyH - 0.028) / 2 - 0.05, -0.008]}>
              <boxGeometry args={[0.59, 0.095, 0.012]} />
              <meshStandardMaterial color="#9ea5ae" roughness={0.26} metalness={0.78} />
            </mesh>
          </group>

          {/* 수전 하부 및 우측(-X) 수납장 도어 3짝 */}
          {[0.18, -0.34, -0.88].map((dx, i) => (
            <mesh
              key={`sink-door-${i}`}
              position={[dx, kickH + bodyH / 2 - 0.012, -d / 2 - 0.002]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.5, bodyH - 0.028, 0.016]} />
              <meshStandardMaterial color="#dcd7cf" roughness={0.44} metalness={0.04} />
              <Edges threshold={15} color="#b8b2a8" />
            </mesh>
          ))}

          {/* 남측(+Z) 벽면 미드웨이 엔지니어드 스톤 백스플래시 */}
          <mesh position={[0, h + 0.31, d / 2 - 0.012]} receiveShadow>
            <boxGeometry args={[w, 0.62, 0.022]} />
            <meshStandardMaterial map={quartzTex} roughness={0.32} metalness={0.04} />
          </mesh>

          {/* 스테인리스 사각 싱크볼 + 크롬 구즈넥 수전 */}
          <group position={[0.02, h + 0.004, 0]}>
            <mesh>
              <boxGeometry args={[0.84, 0.008, 0.48]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.22} metalness={0.85} />
            </mesh>
            <mesh position={[0, 0.15, 0.27]} castShadow>
              <cylinderGeometry args={[0.015, 0.018, 0.3, 16]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.16} metalness={0.92} />
            </mesh>
            <mesh position={[0, 0.29, 0.19]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.012, 0.012, 0.17, 16]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.16} metalness={0.92} />
            </mesh>
          </group>

          {/* 창문 좌측(+X, 다용도실 문 쪽) 상부장 + 하단 빌트인 주방 TV */}
          <group position={[w / 2 - 0.34, 0, d / 2 - upperCabD / 2]}>
            <mesh position={[0, upperCabY + upperCabH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.68, upperCabH, upperCabD]} />
              <meshStandardMaterial color="#f2f0ec" roughness={0.44} metalness={0.03} />
              <Edges threshold={15} color="#d4d4d8" />
            </mesh>
            {/* 상부장 하단 주방 TV 모니터 */}
            <group position={[-0.08, upperCabY - 0.1, -0.06]}>
              <mesh castShadow>
                <boxGeometry args={[0.28, 0.18, 0.022]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, -0.012]}>
                <boxGeometry args={[0.24, 0.145, 0.004]} />
                <meshStandardMaterial color="#181c24" roughness={0.18} metalness={0.3} />
              </mesh>
            </group>
          </group>

          {/* 창문 우측(-X, 인덕션 벽면과 ㄱ자로 직결되는 코너 상부장 · 하단 1.48m 동일 높이) */}
          <group position={[-w / 2 + 0.365, 0, d / 2 - upperCabD / 2]}>
            <mesh position={[0, upperCabY + upperCabH / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.73, upperCabH, upperCabD]} />
              <meshStandardMaterial color="#f2f0ec" roughness={0.44} metalness={0.03} />
              <Edges threshold={15} color="#d4d4d8" />
            </mesh>
          </group>
        </group>
      )}
    </group>
  );
}

function FloorplanOverlayPlane({ overlay }: { overlay: FloorplanOverlay }) {
  const texture = useTexture(resolveAssetUrl(overlay.image));
  return (
    <mesh
      position={[mmToM(overlay.offsetXMm), 0.005, mmToM(overlay.offsetZMm)]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <planeGeometry args={[mmToM(overlay.widthMm), mmToM(overlay.depthMm)]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={0.52}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * 욕실1 고급 인테리어 디테일 (사진 84B 욕실1 디자인 반영)
 * - 600×300mm 라이트 그레이 스톤 벽타일 4면
 * - 다크그레이 스톤 하부벽 + 젠다이 선반 + 어메니티 소품
 * - 실시간 반사 와이드 2도어 거울 수납장 + 하부 간접조명
 * - 다크 차콜 세면대 하부장 + 발매트
 * - 욕조 선반형 샤워수전 + 크롬 슬라이드바 샤워기 + 매립 블랙 휴지걸이 + 수건걸이
 */
function Bathroom1Interior() {
  const wallH = 2.34;
  // 욕실1 내부 경계: X [-5.165, -2.785] (W=2.38m), Z [-1.72, -0.08] (D=1.64m)
  const minX = -5.165;
  const maxX = -2.785;
  const minZ = -1.72;
  const maxZ = -0.08;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const northTex = useMemo(() => createBathWallTileTexture(w, wallH), [w, wallH]);
  const sideTex = useMemo(() => createBathWallTileTexture(d, wallH), [d, wallH]);
  const southLeftTex = useMemo(() => createBathWallTileTexture(1.62, wallH), [wallH]);

  useEffect(() => {
    return () => {
      northTex.dispose();
      sideTex.dispose();
      southLeftTex.dispose();
    };
  }, [northTex, sideTex, southLeftTex]);

  return (
    <group name="bath1-interior-details">
      {/* 1) 욕실1 4면 라이트 그레이 스톤 타일 벽면 */}
      {/* 북측 벽 (-Z) */}
      <mesh position={[cx, wallH / 2, minZ + 0.004]} receiveShadow>
        <planeGeometry args={[w, wallH]} />
        <meshStandardMaterial map={northTex} roughness={0.48} metalness={0.04} />
      </mesh>
      {/* 서측 벽 (-X, 욕조 측) */}
      <mesh position={[minX + 0.004, wallH / 2, cz]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[d, wallH]} />
        <meshStandardMaterial map={sideTex} roughness={0.48} metalness={0.04} />
      </mesh>
      {/* 동측 벽 (+X, 변기·휴지걸이 측) */}
      <mesh position={[maxX - 0.004, wallH / 2, cz]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[d, wallH]} />
        <meshStandardMaterial map={sideTex} roughness={0.48} metalness={0.04} />
      </mesh>
      {/* 남측 좌측 벽 (+Z, 문 좌측 영역) */}
      <mesh position={[-4.35, wallH / 2, maxZ - 0.004]} rotation={[0, Math.PI, 0]} receiveShadow>
        <planeGeometry args={[1.62, wallH]} />
        <meshStandardMaterial map={southLeftTex} roughness={0.48} metalness={0.04} />
      </mesh>

      {/* 2) 북측 다크그레이 스톤 하부벽 + 젠다이 선반 (세면대·양변기 구간 X: -4.36 ~ -2.80) */}
      {/* 하부 다크 차콜 스톤 패널 */}
      <mesh position={[-3.58, 0.46, minZ + 0.045]} castShadow receiveShadow>
        <boxGeometry args={[1.56, 0.92, 0.08]} />
        <meshStandardMaterial color="#505459" roughness={0.36} metalness={0.08} />
      </mesh>
      {/* 젠다이 스톤 선반 상판 */}
      <mesh position={[-3.58, 0.935, minZ + 0.08]} castShadow receiveShadow>
        <boxGeometry args={[1.57, 0.036, 0.155]} />
        <meshStandardMaterial color="#767a80" roughness={0.32} metalness={0.08} />
        <Edges threshold={15} color="#52565c" />
      </mesh>
      {/* 젠다이 상부 미디엄 그레이 스톤 미드웨이 */}
      <mesh position={[-3.58, 1.135, minZ + 0.025]} receiveShadow>
        <boxGeometry args={[1.56, 0.37, 0.035]} />
        <meshStandardMaterial color="#83878d" roughness={0.42} metalness={0.05} />
      </mesh>

      {/* 젠다이 선반 위 어메니티 소품 (펌프 보틀 2개 + 블랙 캔들 + 디퓨저) */}
      {[-4.14, -4.05].map((bx, i) => (
        <group key={`bath-pump-${i}`} position={[bx, 0.953, minZ + 0.095]}>
          <mesh position={[0, 0.075, 0]} castShadow>
            <cylinderGeometry args={[0.028, 0.03, 0.15, 14]} />
            <meshStandardMaterial color="#cfc3b2" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0.165, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 0.03, 10]} />
            <meshStandardMaterial color="#1f2329" roughness={0.35} />
          </mesh>
        </group>
      ))}
      <mesh position={[-3.94, 1.005, minZ + 0.095]} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.09, 14]} />
        <meshStandardMaterial color="#1a1d22" roughness={0.3} />
      </mesh>
      {/* 우측 유리 디퓨저 & 화분 */}
      <mesh position={[-3.22, 1.03, minZ + 0.095]} castShadow>
        <cylinderGeometry args={[0.042, 0.042, 0.14, 14]} />
        <meshPhysicalMaterial color="#d8e3e6" transparent opacity={0.55} roughness={0.15} />
      </mesh>
      <mesh position={[-3.09, 1.0, minZ + 0.095]} castShadow>
        <cylinderGeometry args={[0.028, 0.032, 0.09, 14]} />
        <meshStandardMaterial color="#4a4036" roughness={0.25} />
      </mesh>

      {/* 3) 상부 와이드 2도어 전면 거울 수납장 (실시간 반사 거울) */}
      <group position={[-3.58, 1.77, minZ + 0.09]}>
        {/* 수납장 캐비닛 본체 */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.52, 0.9, 0.16]} />
          <meshStandardMaterial color="#d6d9dd" roughness={0.4} />
          <Edges threshold={15} color="#94a3b8" />
        </mesh>
        {/* 실시간 반사 전면 거울 (근접 시 활성화) */}
        <SmartMirrorPlane
          width={1.5}
          height={0.88}
          position={[0, 0, 0.082]}
        />
        {/* 2도어 중앙 미세 분할선 */}
        <mesh position={[0, 0, 0.084]}>
          <boxGeometry args={[0.005, 0.88, 0.003]} />
          <meshStandardMaterial color="#64748b" roughness={0.4} />
        </mesh>
        {/* 하부 은은한 간접 LED 바 */}
        <mesh position={[0, -0.452, 0.01]}>
          <boxGeometry args={[1.44, 0.008, 0.024]} />
          <meshBasicMaterial color="#fff8e8" />
        </mesh>
      </group>

      {/* 4) 세면대 다크 차콜 하부장 + 바닥 화이트 발매트 (builtin-bath1-vanity 위치: -3.95, -1.50) */}
      <mesh position={[-3.95, 0.45, -1.51]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.56, 0.42]} />
        <meshStandardMaterial color="#2f3237" roughness={0.38} metalness={0.12} />
        <Edges threshold={15} color="#1f2226" />
      </mesh>
      <mesh position={[-3.95, 0.008, -1.11]} receiveShadow>
        <boxGeometry args={[0.58, 0.014, 0.38]} />
        <meshStandardMaterial color="#f5f5f3" roughness={0.92} />
      </mesh>

      {/* 5) 욕조 측 화이트 선반형 샤워 수전 & 크롬 슬라이드바 샤워기 (X=-4.76, Z=-1.60) */}
      <group position={[-4.76, 0, minZ + 0.06]}>
        {/* 화이트 선반형 수전 본체 + 샴푸 보틀 2개 */}
        <mesh position={[0, 0.72, 0.05]} castShadow>
          <boxGeometry args={[0.32, 0.065, 0.12]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.22} metalness={0.08} />
        </mesh>
        {[-0.06, 0.05].map((sx, i) => (
          <mesh key={`shampoo-${i}`} position={[sx, 0.83, 0.05]} castShadow>
            <cylinderGeometry args={[0.026, 0.028, 0.15, 12]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.35} />
          </mesh>
        ))}
        {/* 크롬 슬라이드바 & 샤워헤드 */}
        <mesh position={[0.02, 1.48, 0.02]} castShadow>
          <cylinderGeometry args={[0.011, 0.011, 0.92, 12]} />
          <meshStandardMaterial color="#d4dae2" roughness={0.18} metalness={0.9} />
        </mesh>
        <mesh position={[0.02, 1.88, 0.09]} rotation={[0.45, 0, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.022, 0.04, 16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.88} />
        </mesh>
      </group>

      {/* 6) 동측 벽면 매립 블랙 글래스 휴지걸이 (변기 우측) */}
      <group position={[maxX - 0.018, 0.74, -1.16]}>
        <mesh castShadow>
          <boxGeometry args={[0.026, 0.22, 0.24]} />
          <meshStandardMaterial color="#181b20" roughness={0.18} metalness={0.4} />
        </mesh>
        <mesh position={[-0.032, 0.01, 0]}>
          <boxGeometry args={[0.05, 0.02, 0.14]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.9} />
        </mesh>
        <mesh position={[-0.035, -0.045, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.042, 0.042, 0.11, 14]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.85} />
        </mesh>
      </group>

      {/* 7) 남측 벽면 크롬 수건걸이 (전면 거울에 반사되는 디테일) */}
      <group position={[-4.25, 1.38, maxZ - 0.05]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.01, 0.01, 0.52, 12]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.9} />
        </mesh>
        <mesh position={[0, -0.14, 0.01]} castShadow>
          <boxGeometry args={[0.32, 0.28, 0.022]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.9} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * 안방 욕실(욕실2) 고급 인테리어 디테일 (사진 84B 욕실2 디자인 반영)
 * - 600×300mm 밝은 화이트 마블 스톤 벽타일 4면
 * - 서측 벽면 다크그레이 스톤 하부벽 + 젠다이 선반 (블랙 화분 2개 + 디퓨저 + 우드 디스펜서 2개)
 * - 서측 상부 와이드 2도어 전면 거울 수납장 (근접 시 실시간 반사) + 하부 간접 LED
 * - 다크 차콜 세면대 하부장 + 화이트 발매트
 * - 북측 벽면 블랙 글래스 매립 휴지걸이 + 상단 무선 비데 리모컨
 * - 동측 벽면 크롬 수건걸이 (화이트·차콜 타월)
 */
function Bathroom2Interior() {
  const wallH = 2.34;
  // 욕실2 내부 경계 (도면 실측: 서측 X=1.19, 동측 X=2.85 / 북측 Z=-3.585, 남측 Z=-1.285)
  const minX = 1.19;
  const maxX = 2.85;
  const minZ = -3.585;
  const maxZ = -1.285;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const ledgeMinZ = -3.57;
  const ledgeMaxZ = -2.26;
  const ledgeD = ledgeMaxZ - ledgeMinZ;
  const ledgeCenterZ = (ledgeMinZ + ledgeMaxZ) / 2;

  const sideTex = useMemo(() => createBath2WallTileTexture(d, wallH), [d, wallH]);
  const endTex = useMemo(() => createBath2WallTileTexture(w, wallH), [w, wallH]);
  const northLeftTex = useMemo(() => createBath2WallTileTexture(0.81, wallH), [wallH]);

  useEffect(() => {
    return () => {
      sideTex.dispose();
      endTex.dispose();
      northLeftTex.dispose();
    };
  }, [sideTex, endTex, northLeftTex]);

  return (
    <group name="bath2-interior-details">
      {/* 1) 욕실2 4면 밝은 화이트 마블 스톤 타일 벽면 */}
      {/* 서측 벽 (-X, 변기·세면대·샤워기 측) */}
      <mesh position={[minX + 0.004, wallH / 2, cz]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[d, wallH]} />
        <meshStandardMaterial map={sideTex} roughness={0.42} metalness={0.04} />
      </mesh>
      {/* 동측 벽 (+X, 수건걸이 측) */}
      <mesh position={[maxX - 0.004, wallH / 2, cz]} rotation={[0, -Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[d, wallH]} />
        <meshStandardMaterial map={sideTex} roughness={0.42} metalness={0.04} />
      </mesh>
      {/* 남측 벽 (+Z, 샤워부스 안쪽) */}
      <mesh position={[cx, wallH / 2, maxZ - 0.004]} rotation={[0, Math.PI, 0]} receiveShadow>
        <planeGeometry args={[w, wallH]} />
        <meshStandardMaterial map={endTex} roughness={0.42} metalness={0.04} />
      </mesh>
      {/* 북측 좌측 벽 (-Z, 문 좌측·휴지걸이 측) */}
      <mesh position={[minX + 0.405, wallH / 2, minZ + 0.004]} receiveShadow>
        <planeGeometry args={[0.81, wallH]} />
        <meshStandardMaterial map={northLeftTex} roughness={0.42} metalness={0.04} />
      </mesh>

      {/* 2) 서측 다크그레이 스톤 하부벽 + 젠다이 선반 (Z: -3.57 ~ -2.26) */}
      <mesh position={[minX + 0.045, 0.46, ledgeCenterZ]} castShadow receiveShadow>
        <boxGeometry args={[0.08, 0.92, ledgeD]} />
        <meshStandardMaterial color="#505459" roughness={0.36} metalness={0.08} />
      </mesh>
      <mesh position={[minX + 0.08, 0.935, ledgeCenterZ]} castShadow receiveShadow>
        <boxGeometry args={[0.155, 0.036, ledgeD + 0.01]} />
        <meshStandardMaterial color="#767a80" roughness={0.32} metalness={0.08} />
        <Edges threshold={15} color="#52565c" />
      </mesh>
      <mesh position={[minX + 0.025, 1.135, ledgeCenterZ]} receiveShadow>
        <boxGeometry args={[0.035, 0.37, ledgeD]} />
        <meshStandardMaterial color="#83878d" roughness={0.42} metalness={0.05} />
      </mesh>

      {/* 젠다이 선반 위 소품: 블랙 화분 2개 + 디퓨저 + 우드 사각 디스펜서 2개 */}
      {[-3.42, -3.26].map((pz, i) => (
        <group key={`b2-plant-${i}`} position={[minX + 0.095, 0.953, pz]}>
          <mesh position={[0, 0.055, 0]} castShadow>
            <cylinderGeometry args={[0.042, 0.035, 0.11, 14]} />
            <meshStandardMaterial color="#1a1d22" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.14, 0]}>
            <sphereGeometry args={[0.075, 10, 8]} />
            <meshStandardMaterial color="#2f5a32" roughness={0.82} />
          </mesh>
        </group>
      ))}
      {/* 유리 디퓨저 */}
      <mesh position={[minX + 0.095, 0.995, -2.68]} castShadow>
        <cylinderGeometry args={[0.028, 0.03, 0.085, 12]} />
        <meshStandardMaterial color="#3c342e" roughness={0.25} />
      </mesh>
      {/* 우드 사각 펌프 디스펜서 2개 */}
      {[-2.52, -2.42].map((dz, i) => (
        <group key={`b2-woodpump-${i}`} position={[minX + 0.095, 0.953, dz]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <boxGeometry args={[0.065, 0.12, 0.065]} />
            <meshStandardMaterial color="#c99b66" roughness={0.48} />
          </mesh>
          <mesh position={[0, 0.135, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 0.03, 10]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.88} />
          </mesh>
        </group>
      ))}

      {/* 3) 서측 상부 와이드 2도어 전면 거울 수납장 (근접 시 실시간 반사) */}
      <group position={[minX + 0.09, 1.77, ledgeCenterZ]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.9, 1.24]} />
          <meshStandardMaterial color="#d6d9dd" roughness={0.4} />
          <Edges threshold={15} color="#94a3b8" />
        </mesh>
        <SmartMirrorPlane
          width={1.22}
          height={0.88}
          position={[0.082, 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <mesh position={[0.084, 0, 0]}>
          <boxGeometry args={[0.003, 0.88, 0.005]} />
          <meshStandardMaterial color="#64748b" roughness={0.4} />
        </mesh>
        <mesh position={[0.01, -0.452, 0]}>
          <boxGeometry args={[0.024, 0.008, 1.18]} />
          <meshBasicMaterial color="#fff8e8" />
        </mesh>
      </group>

      {/* 4) 다크 차콜 세면대 하부장 + 바닥 화이트 발매트 (builtin-bath2-vanity 위치: 1.56, -2.60) */}
      <mesh position={[1.55, 0.45, -2.6]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.56, 0.56]} />
        <meshStandardMaterial color="#2f3237" roughness={0.38} metalness={0.12} />
        <Edges threshold={15} color="#1f2226" />
      </mesh>
      <mesh position={[1.98, 0.008, -2.6]} receiveShadow>
        <boxGeometry args={[0.38, 0.014, 0.58]} />
        <meshStandardMaterial color="#f5f5f3" roughness={0.92} />
      </mesh>

      {/* 5) 북측 벽면 블랙 글래스 매립 휴지걸이 + 무선 비데 리모컨 (변기 좌측) */}
      <group position={[1.64, 0.78, minZ + 0.018]}>
        <mesh castShadow>
          <boxGeometry args={[0.24, 0.34, 0.026]} />
          <meshStandardMaterial color="#181b20" roughness={0.16} metalness={0.4} />
        </mesh>
        {/* 휴지걸이 크롬 커버 & 두루마리 */}
        <mesh position={[0, -0.05, 0.032]}>
          <boxGeometry args={[0.14, 0.02, 0.05]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.9} />
        </mesh>
        <mesh position={[0, -0.1, 0.035]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.04, 0.04, 0.11, 14]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.85} />
        </mesh>
        {/* 상단 화이트 무선 비데 리모컨 */}
        <mesh position={[0, 0.24, 0.015]} castShadow>
          <boxGeometry args={[0.26, 0.075, 0.022]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
      </group>

      {/* 6) 동측 벽면 크롬 수건걸이 + 화이트/차콜 타월 (거울에 반사되는 디테일) */}
      <group position={[maxX - 0.05, 1.38, -2.65]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.01, 0.01, 0.54, 12]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.9} />
        </mesh>
        <mesh position={[-0.012, -0.14, -0.08]} castShadow>
          <boxGeometry args={[0.02, 0.28, 0.26]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.9} />
        </mesh>
        <mesh position={[-0.012, -0.16, 0.14]} castShadow>
          <boxGeometry args={[0.02, 0.3, 0.18]} />
          <meshStandardMaterial color="#3f434a" roughness={0.9} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * 다용도실 고급 디테일 (101B 실측 ㄱ자형 다용도실 · 남동측 PD 반영)
 * - 300×300mm 미디엄 그레이 타일 바닥 + 동측 세탁기/건조기 구역 단차 턱(스테인리스 몰딩·배수 유가)
 * - 서측 남단 벽걸이 화이트 콘덴싱 보일러 + 하부 화이트 배관 커버 함 + 급수/배수구·스위치
 * - 창가 하단 라탄 빨래바구니(수건 포함) + 북측 벽면 접이식 수납 보드
 */
function UtilityRoomInterior() {
  // 다용도실 실측 내부 경계 (ㄱ자 형태: 남동측 PD X[2.02..3.02], Z[5.24..5.97] 제외)
  const minX = 0.665;
  const maxX = 2.98;
  const southMaxX = 2.02;
  const minZ = 4.08;
  const midMaxZ = 5.24;
  const maxZ = 5.87;
  const stepX = 2.02; // 동측 세탁기·건조기 단차 턱 경계 (X: 2.02 ~ 2.98, Z: 4.08 ~ 5.24)
  const stepW = maxX - stepX;
  const stepD = midMaxZ - minZ;

  const stepTileTex = useMemo(() => createBathFloorTileTexture(stepW, stepD), [stepW, stepD]);
  useEffect(() => {
    return () => {
      stepTileTex.dispose();
    };
  }, [stepTileTex]);

  return (
    <group name="utility-room-interior">
      {/* 1) 세탁기·건조기 구역 단차 턱 (약 45mm 높이 타일 단 + 스테인리스 엣지 몰딩) */}
      <mesh position={[stepX + stepW / 2, 0.022, (minZ + midMaxZ) / 2]} receiveShadow>
        <boxGeometry args={[stepW, 0.044, stepD]} />
        <meshStandardMaterial map={stepTileTex} roughness={0.54} metalness={0.04} />
      </mesh>
      {/* 단차 턱 경계 스테인리스 코너 몰딩바 */}
      <mesh position={[stepX, 0.045, (minZ + midMaxZ) / 2]} receiveShadow>
        <boxGeometry args={[0.028, 0.008, stepD]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.85} />
      </mesh>
      {/* 세탁 구역 바닥 스테인리스 배수구 유가 */}
      <mesh position={[stepX + 0.14, 0.046, minZ + 0.24]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.11, 0.11]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.3} metalness={0.85} />
      </mesh>

      {/* 벽면 하단 그레이 타일 걸레받이 (ㄱ자 둘레: 북/동상/PD북/PD서/남하) */}
      <mesh position={[(minX + maxX) / 2, 0.055, minZ + 0.008]} receiveShadow>
        <boxGeometry args={[maxX - minX, 0.11, 0.016]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.55} />
      </mesh>
      <mesh position={[maxX - 0.008, 0.055, (minZ + midMaxZ) / 2]} receiveShadow>
        <boxGeometry args={[0.016, 0.11, midMaxZ - minZ]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.55} />
      </mesh>
      <mesh position={[(southMaxX + maxX) / 2, 0.055, midMaxZ - 0.008]} receiveShadow>
        <boxGeometry args={[maxX - southMaxX, 0.11, 0.016]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.55} />
      </mesh>
      <mesh position={[southMaxX - 0.008, 0.055, (midMaxZ + maxZ) / 2]} receiveShadow>
        <boxGeometry args={[0.016, 0.11, maxZ - midMaxZ]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.55} />
      </mesh>
      <mesh position={[(minX + southMaxX) / 2, 0.055, maxZ - 0.008]} receiveShadow>
        <boxGeometry args={[southMaxX - minX, 0.11, 0.016]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.55} />
      </mesh>

      {/* 2) 벽걸이 화이트 콘덴싱 보일러 + 하부 배관 커버 함 (서측 남단 벽면 X=0.815, Z=5.55) */}
      <group position={[minX + 0.15, 0, 5.55]}>
        {/* 하부 화이트 배관 커버 캐비닛 */}
        <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.26, 1.12, 0.42]} />
          <meshStandardMaterial color="#f1f3f5" roughness={0.38} metalness={0.1} />
          <Edges threshold={15} color="#cbd5e1" />
        </mesh>
        {/* 상부 콘덴싱 가스 보일러 본체 */}
        <mesh position={[0.01, 1.54, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.28, 0.74, 0.44]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} metalness={0.12} />
          <Edges threshold={15} color="#cbd5e1" />
        </mesh>
        {/* 보일러 전면 디지털 표시창 & 상부 연도 배기관 */}
        <mesh position={[0.152, 1.38, 0.06]}>
          <boxGeometry args={[0.006, 0.08, 0.13]} />
          <meshStandardMaterial color="#1e293b" roughness={0.22} />
        </mesh>
        <mesh position={[0, 2.08, 0]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 0.36, 14]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.82} />
        </mesh>
      </group>

      {/* 서측 벽면 조명 스위치 & 급수/배수 캡 (보일러 옆) */}
      <mesh position={[minX + 0.01, 1.28, 5.14]}>
        <boxGeometry args={[0.016, 0.09, 0.09]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.35} />
      </mesh>
      {[5.12, 5.24].map((pz, i) => (
        <mesh key={`util-valve-${i}`} position={[minX + 0.03, 0.36, pz]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.026, 0.026, 0.055, 12]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.3} metalness={0.5} />
        </mesh>
      ))}

      {/* 3) 남측 창가 하단 라탄 빨래바구니 + 걸친 흰 수건 */}
      <group position={[1.46, 0, maxZ - 0.24]}>
        <mesh position={[0, 0.27, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 0.54, 0.32]} />
          <meshStandardMaterial color="#9c6b43" roughness={0.85} />
          <Edges threshold={15} color="#784f2e" />
        </mesh>
        <mesh position={[0, 0.42, -0.165]} castShadow>
          <boxGeometry args={[0.24, 0.3, 0.02]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.9} />
        </mesh>
      </group>

      {/* 4) 북측 벽면 접이식 벽부착 다림판/수납 보드 */}
      <mesh position={[1.38, 1.48, minZ + 0.03]} castShadow>
        <boxGeometry args={[0.42, 0.62, 0.045]} />
        <meshStandardMaterial color="#bfb5a8" roughness={0.65} />
        <Edges threshold={15} color="#94a3b8" />
      </mesh>
    </group>
  );
}

/**
 * 공용부 코어 3D 디테일 (현관 바깥쪽 ELEV.홀 · 엘리베이터 2기 · 계단실 UP/DN)
 * - 엘리베이터 1·2호기: 브러시드 스테인리스 삼방틀·양개 슬라이딩 도어·층수 표시기·호출 버튼·점자블록
 * - 계단실: 동측 참 + 하행(DN)·상행(UP) 7단 콘크리트 계단·논슬립 줄눈·중앙 난간 및 스테인리스 핸드레일
 */
function CommonCoreInterior() {
  const elevators = [
    { key: 'elev-1', cx: -5.1 },
    { key: 'elev-2', cx: -2.55 },
  ];
  const doorZ = -4.825;
  const doorW = 1.1;
  const doorH = 2.15;
  const jambW = 0.07;
  const jambH = 0.07;
  const jambD = 0.216;
  const innerW = doorW - jambW * 2 - 0.006;
  const innerH = doorH - jambH - 0.006;
  const stepCount = 7;
  const tread = 0.27;
  const riser = 0.175;

  return (
    <group name="common-core-interior">
      {/* 1) 엘리베이터 1·2호기 (장애인/비상/화물겸용) */}
      {elevators.map((ev) => (
        <group key={ev.key} position={[ev.cx, 0, doorZ]}>
          {/* 상부 인방 벽체 (개구부 내측, 도어 프레임 위 ~ 천장 2.35m · 벽체와 겹침 방지) */}
          <mesh position={[0, doorH + 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[doorW - 0.004, 0.196, 0.2]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.8} />
          </mesh>
          {/* 브러시드 스테인리스 삼방틀 (개구부 안쪽에 정확히 배치하여 인접 벽체 Z-fighting 완전 제거) */}
          <mesh
            position={[-doorW / 2 + jambW / 2 + 0.002, (doorH - jambH) / 2, 0]}
            castShadow
          >
            <boxGeometry args={[jambW, doorH - jambH, jambD]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.82} />
            <Edges threshold={15} color="#94a3b8" />
          </mesh>
          <mesh
            position={[doorW / 2 - jambW / 2 - 0.002, (doorH - jambH) / 2, 0]}
            castShadow
          >
            <boxGeometry args={[jambW, doorH - jambH, jambD]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.82} />
            <Edges threshold={15} color="#94a3b8" />
          </mesh>
          <mesh position={[0, doorH - jambH / 2, 0]} castShadow>
            <boxGeometry args={[doorW - 0.004, jambH, jambD]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.82} />
            <Edges threshold={15} color="#94a3b8" />
          </mesh>
          {/* 중앙 개폐 2짝 엘리베이터 도어 패널 */}
          <mesh position={[-innerW / 4 - 0.002, innerH / 2 + 0.003, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[innerW / 2 - 0.004, innerH, 0.04]} />
            <meshStandardMaterial color="#b8c2ce" roughness={0.24} metalness={0.84} />
            <Edges threshold={15} color="#64748b" />
          </mesh>
          <mesh position={[innerW / 4 + 0.002, innerH / 2 + 0.003, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[innerW / 2 - 0.004, innerH, 0.04]} />
            <meshStandardMaterial color="#b8c2ce" roughness={0.24} metalness={0.84} />
            <Edges threshold={15} color="#64748b" />
          </mesh>
          {/* 상부 블랙 글래스 층수 표시기 + LED */}
          <mesh position={[0, doorH + 0.1, 0.112]}>
            <boxGeometry args={[0.28, 0.085, 0.018]} />
            <meshStandardMaterial color="#0f172a" roughness={0.18} metalness={0.3} />
          </mesh>
          <mesh position={[0, doorH + 0.1, 0.123]}>
            <boxGeometry args={[0.11, 0.032, 0.004]} />
            <meshBasicMaterial color="#fbbf24" />
          </mesh>
          {/* 승강기 내부 암실 샤프트 바닥 */}
          <mesh position={[0, 0.006, -1.12]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.1, 2.0]} />
            <meshStandardMaterial color="#334155" roughness={0.9} />
          </mesh>
          {/* 엘리베이터 앞 바닥 점자블록 (도면 실측 위치 Z = -4.35) */}
          <group position={[0, 0.006, 0.48]}>
            <mesh receiveShadow>
              <boxGeometry args={[0.64, 0.008, 0.34]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.5} metalness={0.35} />
              <Edges threshold={15} color="#64748b" />
            </mesh>
          </group>
        </group>
      ))}

      {/* 엘리베이터 1·2호기 사이 홀 호출 버튼 패널 */}
      <group position={[-3.825, 1.05, doorZ + 0.11]}>
        <mesh castShadow>
          <boxGeometry args={[0.12, 0.28, 0.022]} />
          <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.55} />
        </mesh>
        <mesh position={[0, 0.045, 0.013]}>
          <cylinderGeometry args={[0.018, 0.018, 0.006, 16]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
        <mesh position={[0, -0.045, 0.013]}>
          <cylinderGeometry args={[0.018, 0.018, 0.006, 16]} />
          <meshBasicMaterial color="#e2e8f0" />
        </mesh>
      </group>

      {/* 2) 계단실 (서측 2개 계단참: 남측 하행 DN + 북측 상행 UP) */}
      <group name="stairwell-flights">
        {/* 중앙 계단 분리벽 (Z = -6.35, X = -9.90 ~ -8.00) */}
        <mesh position={[-8.95, 0.52, -6.35]} castShadow receiveShadow>
          <boxGeometry args={[1.9, 1.04, 0.14]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.78} />
          <Edges threshold={15} color="#94a3b8" />
        </mesh>
        {/* 중앙 스테인리스 핸드레일 바 */}
        <mesh position={[-8.95, 1.1, -6.35]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 1.94, 12]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.88} />
        </mesh>

        {/* 북측 상행(UP) 7단 콘크리트 계단 (X=-8.00 → -9.89 상승, Z=-7.38 ~ -6.42) */}
        {Array.from({ length: stepCount }, (_, i) => {
          const sx = -8.02 - (i + 0.5) * tread;
          const sh = (i + 1) * riser;
          return (
            <group key={`stair-up-${i}`}>
              <mesh position={[sx, sh / 2, -6.9]} castShadow receiveShadow>
                <boxGeometry args={[tread, sh, 0.96]} />
                <meshStandardMaterial color="#d8dde4" roughness={0.82} />
                <Edges threshold={20} color="#94a3b8" />
              </mesh>
              {/* 계단 끝 논슬립 바 */}
              <mesh position={[sx + tread / 2 - 0.02, sh + 0.003, -6.9]}>
                <boxGeometry args={[0.032, 0.004, 0.92]} />
                <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.4} />
              </mesh>
            </group>
          );
        })}

        {/* 남측 하행(DN) 7단 계단 디딤판 표시 (X=-8.00 → -9.89 하강, Z=-6.28 ~ -4.95) */}
        {Array.from({ length: stepCount }, (_, i) => {
          const sx = -8.02 - (i + 0.5) * tread;
          const shade = 212 - i * 11;
          const hex = `#${shade.toString(16).padStart(2, '0')}${(shade + 4).toString(16).padStart(2, '0')}${(shade + 10).toString(16).padStart(2, '0')}`;
          return (
            <group key={`stair-dn-${i}`}>
              <mesh position={[sx, 0.006 - i * 0.0005, -5.61]} receiveShadow>
                <boxGeometry args={[tread - 0.006, 0.012, 1.32]} />
                <meshStandardMaterial color={hex} roughness={0.85} />
                <Edges threshold={15} color="#94a3b8" />
              </mesh>
              <mesh position={[sx + tread / 2 - 0.02, 0.013, -5.61]}>
                <boxGeometry args={[0.028, 0.003, 1.28]} />
                <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.4} />
              </mesh>
            </group>
          );
        })}

        {/* 남측 벽면 스테인리스 핸드레일 */}
        <mesh position={[-8.95, 0.92, -4.98]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.018, 0.018, 1.88, 12]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.88} />
        </mesh>
      </group>
    </group>
  );
}

function ZoneFloorMesh({
  zone,
  zw,
  zd,
  zoneIdx,
  onClearSelect,
}: {
  zone: RoomZone;
  zw: number;
  zd: number;
  zoneIdx: number;
  onClearSelect: () => void;
}) {
  const cxM = mmToM(zone.xMm);
  const czM = mmToM(zone.zMm);

  const floorTex = useMemo(() => {
    if (zone.floorType === 'porcelain') {
      return createPorcelainFloorTexture(zw, zd, cxM, czM);
    }
    if (zone.floorType === 'wood') {
      return createWoodFloorTexture(zw, zd, cxM, czM);
    }
    if (
      zone.id === 'zone-bath1' ||
      zone.id === 'zone-bath2' ||
      zone.id === 'zone-utility' ||
      zone.id === 'zone-utility-south'
    ) {
      return createBathFloorTileTexture(zw, zd);
    }
    return null;
  }, [zone.floorType, zone.id, zw, zd, cxM, czM]);

  useEffect(() => {
    return () => {
      floorTex?.dispose();
    };
  }, [floorTex]);

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, -0.001, 0]}
      receiveShadow
      onClick={(e) => {
        if (e.button !== 0 || e.delta > 4 || usePlannerStore.getState().isDragging) return;
        e.stopPropagation();
        onClearSelect();
      }}
    >
      <planeGeometry args={[zw, zd]} />
      {floorTex ? (
        <meshStandardMaterial
          map={floorTex}
          roughness={
            zone.id === 'zone-bath1' ||
            zone.id === 'zone-bath2' ||
            zone.id === 'zone-utility' ||
            zone.id === 'zone-utility-south'
              ? 0.52
              : zone.floorType === 'wood'
                ? 0.62
                : 0.34
          }
          metalness={0.04}
          polygonOffset
          polygonOffsetFactor={-1 - zoneIdx}
          polygonOffsetUnits={-1}
          side={THREE.DoubleSide}
        />
      ) : (
        <meshStandardMaterial
          color={FLOOR_COLORS[zone.floorType]}
          roughness={zone.floorType === 'wood' ? 0.88 : 0.72}
          side={THREE.DoubleSide}
        />
      )}
    </mesh>
  );
}

export function RoomScene() {
  const room = usePlannerStore((s) => s.room);
  const showFloorplan = usePlannerStore((s) => s.showFloorplan);
  const focusedZoneId = usePlannerStore((s) => s.focusedZoneId);
  const viewMode = usePlannerStore((s) => s.viewMode);
  const selectItem = usePlannerStore((s) => s.selectItem);
  const selectWall = usePlannerStore((s) => s.selectWall);

  const floorW = mmToM(room.widthMm);
  const floorD = mmToM(room.depthMm);
  const joinedWallBoundsMap = useMemo(
    () => computeJoinedWallBounds(room.walls),
    [room.walls],
  );

  return (
    <group name="room-scene">
      {/* 전체 클릭 해제용 베이스 평면 */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.015, 0]}
        receiveShadow
        onClick={(e) => {
          if (e.button !== 0 || e.delta > 4 || usePlannerStore.getState().isDragging) return;
          e.stopPropagation();
          selectItem(null);
          selectWall(null);
        }}
      >
        <planeGeometry args={[floorW + 10, floorD + 8]} />
        <meshStandardMaterial
          color="#dde3eb"
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 공간별 실측 바닥 구역 및 룸 라벨 */}
      {room.zones?.map((zone, zoneIdx) => {
        const isFocused = focusedZoneId === zone.id;
        const zw = mmToM(zone.widthMm);
        const zd = mmToM(zone.depthMm);
        return (
          <group key={zone.id} position={[mmToM(zone.xMm), 0, mmToM(zone.zMm)]}>
            <ZoneFloorMesh
              zone={zone}
              zw={zw}
              zd={zd}
              zoneIdx={zoneIdx}
              onClearSelect={() => selectItem(null)}
            />

            {/* 선택된 단일 공간 포커스 테두리 + 가로/세로 길이 치수 배지 */}
            {isFocused && (
              <>
                <Line
                  points={[
                    [-zw / 2, 0.018, -zd / 2],
                    [zw / 2, 0.018, -zd / 2],
                    [zw / 2, 0.018, zd / 2],
                    [-zw / 2, 0.018, zd / 2],
                    [-zw / 2, 0.018, -zd / 2],
                  ]}
                  color="#2563eb"
                  lineWidth={2.5}
                />
                {viewMode !== 'walk' && (
                  <>
                    <Html
                      position={[0, 0.04, -zd / 2]}
                      center
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                      <div className="room-dim-badge">
                        가로 {formatMm(zone.widthMm)} ({(zone.widthMm / 1000).toFixed(2)}m)
                      </div>
                    </Html>
                    <Html
                      position={[-zw / 2, 0.04, 0]}
                      center
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                      <div className="room-dim-badge">
                        세로 {formatMm(zone.depthMm)} ({(zone.depthMm / 1000).toFixed(2)}m)
                      </div>
                    </Html>
                  </>
                )}
              </>
            )}

            {zone.name && viewMode !== 'walk' && (
              <Html
                position={[0, 0.015, 0]}
                center
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                <div className={`room-zone-label ${isFocused ? 'focused' : ''}`}>
                  <div>{zone.name}</div>
                  {(viewMode === '2d' || isFocused) && (
                    <div className="room-zone-dims">
                      {(zone.widthMm / 1000).toFixed(2)} × {(zone.depthMm / 1000).toFixed(2)}m
                    </div>
                  )}
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* 원본 CAD 평면도 오버레이 (토글) */}
      {showFloorplan && room.floorplanOverlay && (
        <Suspense fallback={null}>
          <FloorplanOverlayPlane overlay={room.floorplanOverlay} />
        </Suspense>
      )}

      {/* 욕실1·욕실2(안방 욕실)·다용도실 및 현관 외부 공용부(ELEV.홀·계단실) 인테리어 디테일 */}
      <Bathroom1Interior />
      <Bathroom2Interior />
      <UtilityRoomInterior />
      <CommonCoreInterior />

      {/* 기본 빌트인 가구 (현관 신발장, 싱크대, 아일랜드 식탁 등) */}
      {room.builtIns?.map((fixture) => (
        <BuiltInFixtureMesh key={fixture.id} fixture={fixture} />
      ))}

      {/* 절차적 벽체 / 창호 / 인터랙티브 방문 */}
      {room.walls.map((wall) => (
        <WallSegment
          key={wall.id}
          wall={wall}
          joinedBounds={joinedWallBoundsMap.get(wall.id)}
        />
      ))}
    </group>
  );
}
