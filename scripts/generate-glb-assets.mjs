/**
 * LG전자 공식 실측 규격 기반 가전 7종 + 아파트 가구 6종의
 * 실제 제품과 유사한 다중 파트 PBR 3D 모델을 .glb로 생성하는 스크립트.
 *
 * 좌표계 규약 (Blender +Y Up 내보내기 및 PlanHouse 앱과 100% 일치):
 * - 1 unit = 1m (1mm = 0.001)
 * - 원점(Origin): 바닥면 중앙 (X=0, Y=0, Z=0)
 * - 정면(도어/화면 방향): +Z
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Node.js 환경에서 GLTFExporter(binary: true)용 최소 FileReader 폴리필
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (typeof this.onloadend === 'function') this.onloadend({ target: this });
        if (typeof this.onload === 'function') this.onload({ target: this });
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (typeof this.onloadend === 'function') this.onloadend({ target: this });
        if (typeof this.onload === 'function') this.onload({ target: this });
      });
    }
  };
}

const mm = (v) => v * 0.001;

function mat(color, roughness = 0.5, metalness = 0.1, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...extra,
  });
}

function addBox(parent, w, h, d, x, y, z, material, name = '') {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function addCylinder(parent, rt, rb, h, segs, x, y, z, rx, ry, rz, material, name = '') {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function addTube(parent, p1, p2, r1, r2, material, name = '') {
  const v1 = new THREE.Vector3(...p1);
  const v2 = new THREE.Vector3(...p2);
  const dir = new THREE.Vector3().subVectors(v2, v1);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, 14), material);
  mesh.position.copy(v1).add(v2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function addWheel(parent, cx, cy, cz, tireMat, rimMat, hubMat, rotorMat, name = '') {
  const wheel = new THREE.Group();
  wheel.position.set(cx, cy, cz);
  if (name) wheel.name = name;

  // 700x28c 타이어 (외경 ~680mm -> 중심 반경 326mm, 튜브 반경 14mm)
  const tire = new THREE.Mesh(new THREE.TorusGeometry(mm(326), mm(14), 14, 48), tireMat);
  tire.rotation.y = Math.PI / 2;
  wheel.add(tire);

  // Roval Rapide 딥섹션 카본 림 (림 높이 ~55mm)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(mm(296), mm(20), 12, 48), rimMat);
  rim.rotation.y = Math.PI / 2;
  wheel.add(rim);

  // 허브 & 디스크 브레이크 로터
  addCylinder(wheel, mm(18), mm(18), mm(100), 18, 0, 0, 0, 0, 0, Math.PI / 2, hubMat);
  addCylinder(wheel, mm(80), mm(80), mm(3), 24, -mm(32), 0, 0, 0, 0, Math.PI / 2, rotorMat);

  // 8개 에어로 스포크
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    addTube(
      wheel,
      [0, 0, 0],
      [0, Math.sin(a) * mm(290), Math.cos(a) * mm(290)],
      mm(2),
      mm(2),
      hubMat,
    );
  }

  parent.add(wheel);
  return wheel;
}

/**
 * 생성된 그룹의 바운딩 박스(Box3)를 정확히 목표 치수(W×H×D) 및
 * 바닥면 중앙(X=0, Y=0, Z=0)에 맞춥니다.
 */
function normalizeToBounds(group, targetWMm, targetDMm, targetHMm) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // 바닥(min.y = 0) & XZ 중앙 정렬
  group.position.set(-center.x, -box.min.y, -center.z);
  const wrapper = new THREE.Group();
  wrapper.add(group);
  wrapper.updateMatrixWorld(true);

  const sx = size.x > 1e-6 ? mm(targetWMm) / size.x : 1;
  const sy = size.y > 1e-6 ? mm(targetHMm) / size.y : 1;
  const sz = size.z > 1e-6 ? mm(targetDMm) / size.z : 1;
  wrapper.scale.set(sx, sy, sz);

  const root = new THREE.Group();
  root.add(wrapper);
  root.updateMatrixWorld(true);
  return root;
}

// ============================================================================
// 1. LG전자 가전 7종 (lge.co.kr 실측 규격)
// ============================================================================

/** 1) LG 올레드 evo AI 벽걸이 TV 77형 (OLED77G4KNA/G5KNA): 1712 x 25 x 982 mm */
function buildLgOledTv77() {
  const g = new THREE.Group();
  const W = mm(1712), H = mm(982), D = mm(25);
  const frameMat = mat('#1e293b', 0.35, 0.75);
  const backMat = mat('#111827', 0.65, 0.2);
  const screenMat = mat('#090d16', 0.08, 0.15);
  const silverMat = mat('#94a3b8', 0.25, 0.85);
  const accentMat = mat('#38bdf8', 0.2, 0.3, { emissive: '#0c4a6e', emissiveIntensity: 0.45 });

  // 후면 초슬림 벽걸이 브라켓 & 본체 백커버
  addBox(g, W - mm(4), H - mm(4), D * 0.65, 0, H / 2, -D * 0.175, backMat, 'TV_Back');
  // 갤러리 메탈 베젤 프레임
  const bezel = mm(8);
  addBox(g, W, bezel, D, 0, H - bezel / 2, 0, frameMat, 'Bezel_Top');
  addBox(g, W, bezel * 1.4, D, 0, (bezel * 1.4) / 2, 0, frameMat, 'Bezel_Bottom');
  addBox(g, bezel, H, D, -W / 2 + bezel / 2, H / 2, 0, frameMat, 'Bezel_Left');
  addBox(g, bezel, H, D, W / 2 - bezel / 2, H / 2, 0, frameMat, 'Bezel_Right');
  // OLED 글래스 패널 (+Z 정면)
  addBox(g, W - bezel * 2, H - bezel * 2.4, mm(4), 0, H / 2 + bezel * 0.2, D / 2 - mm(2), screenMat, 'OLED_Panel');
  // 하단 IR 수신부 & LG 로고 바
  addBox(g, mm(120), mm(6), mm(3), 0, bezel * 0.7, D / 2 - mm(1), silverMat, 'Logo_Bar');
  addBox(g, mm(14), mm(3), mm(2), 0, bezel * 0.35, D / 2, accentMat, 'Standby_LED');

  return normalizeToBounds(g, 1712, 25, 982);
}

/** 1-2) LG 나노셀 AI 벽걸이 TV 86형 (86NANO80AEA): 1927 x 60 x 1104 mm (스탠드 제외 59.9mm) */
function buildLgNanoTv86() {
  const g = new THREE.Group();
  const W = mm(1927), H = mm(1104), D = mm(60);
  const frameMat = mat('#1e2430', 0.38, 0.65);
  const backMat = mat('#11161f', 0.68, 0.18);
  const bracketMat = mat('#334155', 0.45, 0.72);
  const screenMat = mat('#0a0f18', 0.1, 0.14);
  const silverMat = mat('#94a3b8', 0.25, 0.85);
  const accentMat = mat('#38bdf8', 0.2, 0.3, { emissive: '#0c4a6e', emissiveIntensity: 0.45 });

  // 후면 VESA 600x400 벽걸이 브라켓 플레이트 & 메인 백커버 (깊이 59.9mm)
  const frontD = mm(24);
  const backD = D - frontD;
  addBox(g, W - mm(48), H - mm(44), backD, 0, H / 2, -D / 2 + backD / 2, backMat, 'TV_Rear_Housing');
  addBox(g, mm(620), mm(420), mm(12), 0, H / 2, -D / 2 + mm(6), bracketMat, 'VESA_Bracket');

  // 전면 슬림 메탈 베젤 프레임 (3면 슬림 + 하단 베젤)
  const bezel = mm(11);
  const bottomBezel = mm(18);
  const frontZ = D / 2 - frontD / 2;
  addBox(g, W, bezel, frontD, 0, H - bezel / 2, frontZ, frameMat, 'Bezel_Top');
  addBox(g, W, bottomBezel, frontD, 0, bottomBezel / 2, frontZ, frameMat, 'Bezel_Bottom');
  addBox(g, bezel, H, frontD, -W / 2 + bezel / 2, H / 2, frontZ, frameMat, 'Bezel_Left');
  addBox(g, bezel, H, frontD, W / 2 - bezel / 2, H / 2, frontZ, frameMat, 'Bezel_Right');

  // 나노셀 4K 패널 (+Z 정면)
  const screenH = H - bezel - bottomBezel;
  addBox(g, W - bezel * 2, screenH, mm(5), 0, bottomBezel + screenH / 2, D / 2 - mm(2.5), screenMat, 'NanoCell_Panel');

  // 하단 IR 수신부 & LG 로고 바
  addBox(g, mm(135), mm(6), mm(3), 0, bottomBezel * 0.52, D / 2 - mm(1), silverMat, 'Logo_Bar');
  addBox(g, mm(16), mm(3), mm(2), 0, bottomBezel * 0.25, D / 2, accentMat, 'Standby_LED');

  return normalizeToBounds(g, 1927, 60, 1104);
}

/** 2) LG 디오스 오브제컬렉션 4도어 냉장고 870L (T875/M875): 914 x 918 x 1787 mm */
function buildLgDiosFridge4D() {
  const g = new THREE.Group();
  const W = mm(914), D = mm(918), H = mm(1787);
  const bodyMat = mat('#334155', 0.55, 0.35);
  const upperDoorMat = mat('#e7e2d8', 0.32, 0.08); // 오브제 미스트 베이지
  const lowerDoorMat = mat('#cfd6d2', 0.38, 0.12); // 오브제 클레이 민트/실버
  const knockOnGlassMat = mat('#111827', 0.08, 0.25);
  const grooveMat = mat('#1e293b', 0.5, 0.4);
  const chromeMat = mat('#cbd5e1', 0.2, 0.85);

  const doorD = mm(85);
  const bodyD = D - doorD;
  const footH = mm(25);

  // 본체 캐비닛
  addBox(g, W - mm(6), H - footH, bodyD, 0, footH + (H - footH) / 2, -doorD / 2, bodyMat, 'Body');
  // 하부 발판
  addBox(g, W - mm(40), footH, bodyD - mm(40), 0, footH / 2, -doorD / 2, grooveMat, 'Feet');

  // 4도어 (상단 냉장 좌/우 + 하단 냉동 좌/우)
  const gap = mm(8);
  const doorW = (W - gap) / 2;
  const upperH = mm(1040);
  const lowerH = H - footH - upperH - mm(28);
  const doorZ = D / 2 - doorD / 2;

  // 상좌 도어
  addBox(g, doorW, upperH, doorD, -(doorW + gap) / 2, H - upperH / 2, doorZ, upperDoorMat, 'Door_Upper_Left');
  // 상우 도어 (노크온 매직스페이스 글래스 포함)
  addBox(g, doorW, upperH, doorD, (doorW + gap) / 2, H - upperH / 2, doorZ, upperDoorMat, 'Door_Upper_Right');
  addBox(g, doorW - mm(54), upperH - mm(110), mm(8), (doorW + gap) / 2, H - upperH / 2 + mm(10), D / 2 - mm(2), knockOnGlassMat, 'KnockOn_Glass');
  // 노크온 메탈 프레임 라인
  addBox(g, doorW - mm(46), mm(5), mm(6), (doorW + gap) / 2, H - mm(52), D / 2 - mm(1), chromeMat);

  // 중앙 매립 포켓 핸들 영역
  addBox(g, W - mm(12), mm(26), doorD - mm(15), 0, footH + lowerH + mm(14), doorZ - mm(6), grooveMat, 'Pocket_Handle');
  addBox(g, W - mm(16), mm(4), mm(6), 0, footH + lowerH + mm(27), D / 2 - mm(2), chromeMat, 'Handle_Trim');

  // 하좌 / 하우 냉동 도어
  addBox(g, doorW, lowerH, doorD, -(doorW + gap) / 2, footH + lowerH / 2, doorZ, lowerDoorMat, 'Door_Lower_Left');
  addBox(g, doorW, lowerH, doorD, (doorW + gap) / 2, footH + lowerH / 2, doorZ, lowerDoorMat, 'Door_Lower_Right');

  // 디스펜서 / 터치 디스플레이 힌트 (상좌 도어)
  addBox(g, mm(130), mm(210), mm(6), -(doorW + gap) / 2, H - mm(560), D / 2 - mm(2), grooveMat, 'Dispenser');

  return normalizeToBounds(g, 914, 918, 1787);
}

/** 3) LG 디오스 오브제컬렉션 식기세척기 14인용 (DUB/DUE): 598 x 567 x 815 mm */
function buildLgDiosDishwasher() {
  const g = new THREE.Group();
  const W = mm(598), D = mm(567), H = mm(815);
  const bodyMat = mat('#475569', 0.6, 0.35);
  const doorMat = mat('#e5dfd5', 0.32, 0.12); // 오브제 베이지 패널
  const kickMat = mat('#1e293b', 0.65, 0.25);
  const handleMat = mat('#334155', 0.35, 0.7);
  const ledMat = mat('#e0f2fe', 0.1, 0.1, { emissive: '#38bdf8', emissiveIntensity: 0.5 });

  const kickH = mm(120);
  const doorD = mm(45);

  // 본체
  addBox(g, W - mm(4), H - mm(2), D - doorD, 0, H / 2, -doorD / 2, bodyMat, 'Body');
  // 하단 걸레받이(Kickplate)
  addBox(g, W - mm(12), kickH, mm(30), 0, kickH / 2, D / 2 - mm(32), kickMat, 'Kickplate');
  // 전면 도어
  const doorH = H - kickH - mm(4);
  addBox(g, W, doorH, doorD, 0, kickH + doorH / 2, D / 2 - doorD / 2, doorMat, 'Front_Door');
  // 상단 매립 손잡이 & 히든 조작부
  addBox(g, mm(280), mm(36), mm(14), 0, H - mm(48), D / 2 - mm(5), handleMat, 'Recessed_Handle');
  addBox(g, mm(90), mm(14), mm(4), 0, H - mm(18), D / 2 - mm(1), handleMat, 'Top_Display');
  addBox(g, mm(34), mm(6), mm(3), 0, H - mm(18), D / 2 + mm(1), ledMat, 'Time_LED');

  return normalizeToBounds(g, 598, 567, 815);
}

/** 4) LG 디오스 오브제컬렉션 김치톡톡 스탠드형 491L (Z494): 835 x 838 x 1860 mm */
function buildLgDiosKimchi4D() {
  const g = new THREE.Group();
  const W = mm(835), D = mm(838), H = mm(1860);
  const bodyMat = mat('#334155', 0.55, 0.35);
  const upperDoorMat = mat('#ebe7df', 0.3, 0.1); // 오브제 네이처 베이지
  const midDoorMat = mat('#d9d4cb', 0.35, 0.1);
  const lowerDoorMat = mat('#c8c3ba', 0.38, 0.12);
  const grooveMat = mat('#1e293b', 0.5, 0.4);
  const chromeMat = mat('#cbd5e1', 0.2, 0.85);

  const doorD = mm(80);
  const footH = mm(25);
  const gap = mm(8);
  const doorZ = D / 2 - doorD / 2;

  // 본체
  addBox(g, W - mm(6), H - footH, D - doorD, 0, footH + (H - footH) / 2, -doorD / 2, bodyMat, 'Body');
  addBox(g, W - mm(36), footH, D - doorD - mm(40), 0, footH / 2, -doorD / 2, grooveMat, 'Feet');

  // 상단 양문형 도어 (좌/우)
  const upperH = mm(930);
  const upperW = (W - gap) / 2;
  addBox(g, upperW, upperH, doorD, -(upperW + gap) / 2, H - upperH / 2, doorZ, upperDoorMat, 'Door_Upper_L');
  addBox(g, upperW, upperH, doorD, (upperW + gap) / 2, H - upperH / 2, doorZ, upperDoorMat, 'Door_Upper_R');

  // 중칸 서랍 도어
  const midH = mm(420);
  const midY = H - upperH - mm(20) - midH / 2;
  addBox(g, W, midH, doorD, 0, midY, doorZ, midDoorMat, 'Drawer_Mid');
  addBox(g, W - mm(24), mm(6), mm(6), 0, midY + midH / 2 - mm(8), D / 2 - mm(1), chromeMat);

  // 하칸 서랍 도어
  const lowH = H - footH - upperH - midH - mm(38);
  const lowY = footH + lowH / 2;
  addBox(g, W, lowH, doorD, 0, lowY, doorZ, lowerDoorMat, 'Drawer_Low');
  addBox(g, W - mm(24), mm(6), mm(6), 0, lowY + lowH / 2 - mm(8), D / 2 - mm(1), chromeMat);

  // 전면 디지털 온도 표시부
  addBox(g, mm(68), mm(110), mm(5), (upperW + gap) / 2 - mm(60), H - mm(460), D / 2 - mm(1), grooveMat, 'Display');

  return normalizeToBounds(g, 835, 838, 1860);
}

/** 5 & 6) LG 트롬 오브제컬렉션 세탁기 25kg / 건조기 22kg 공용 빌더 */
function buildLgTrommDrum({ wMm, dMm, hMm, bodyColor, isWasher }) {
  const g = new THREE.Group();
  const W = mm(wMm), D = mm(dMm), H = mm(hMm);
  const cabinetMat = mat(bodyColor, 0.35, 0.18);
  const topPanelMat = mat('#1e293b', 0.25, 0.4);
  const doorRingMat = mat('#111827', 0.15, 0.55);
  const chromeMat = mat('#cbd5e1', 0.18, 0.88);
  const glassMat = mat('#0f172a', 0.06, 0.35);
  const drumInnerMat = mat('#64748b', 0.3, 0.8);
  const accentMat = mat('#38bdf8', 0.15, 0.2, { emissive: '#0284c7', emissiveIntensity: 0.5 });

  const frontTrimD = mm(45);
  const bodyD = D - frontTrimD;

  // 메인 본체
  addBox(g, W, H - mm(15), bodyD, 0, mm(15) + (H - mm(15)) / 2, -frontTrimD / 2, cabinetMat, 'Cabinet');
  // 받침 다리 4개
  const legPos = [
    [-W / 2 + mm(60), -D / 2 + mm(70)],
    [W / 2 - mm(60), -D / 2 + mm(70)],
    [-W / 2 + mm(60), bodyD / 2 - mm(70)],
    [W / 2 - mm(60), bodyD / 2 - mm(70)],
  ];
  for (const [lx, lz] of legPos) {
    addCylinder(g, mm(25), mm(25), mm(18), 16, lx, mm(9), lz, 0, 0, 0, topPanelMat);
  }

  // 상단 조작 패널 (트롬 시그니처 다크 컨트롤 바)
  const panelH = mm(165);
  addBox(g, W - mm(6), panelH, mm(24), 0, H - panelH / 2 - mm(6), bodyD / 2 + mm(6), topPanelMat, 'Control_Panel');

  // 좌측 세제함(세탁기) 또는 물통(건조기)
  addBox(g, mm(170), mm(110), mm(16), -W / 2 + mm(105), H - panelH / 2 - mm(6), bodyD / 2 + mm(14), cabinetMat, 'Drawer');
  // 중앙 원형 조그 다이얼 (LG 트롬 시그니처)
  addCylinder(g, mm(44), mm(44), mm(26), 32, 0, H - panelH / 2 - mm(6), bodyD / 2 + mm(20), Math.PI / 2, 0, 0, chromeMat, 'Jog_Dial');
  addCylinder(g, mm(34), mm(34), mm(28), 32, 0, H - panelH / 2 - mm(6), bodyD / 2 + mm(21), Math.PI / 2, 0, 0, topPanelMat);
  // 우측 LED 상태창
  addBox(g, mm(165), mm(46), mm(8), W / 2 - mm(115), H - panelH / 2 - mm(6), bodyD / 2 + mm(18), accentMat, 'LED_Display');

  // 원형 드럼 도어 (강화유리 + 블랙 틴팅 베젤)
  const doorY = mm(465);
  const outerR = mm(258);
  const innerR = mm(188);
  addCylinder(g, outerR, outerR, mm(44), 48, 0, doorY, bodyD / 2 + mm(20), Math.PI / 2, 0, 0, doorRingMat, 'Drum_Door_Outer');
  addCylinder(g, outerR + mm(4), outerR + mm(4), mm(10), 48, 0, doorY, bodyD / 2 + mm(40), Math.PI / 2, 0, 0, chromeMat, 'Drum_Chrome_Ring');
  addCylinder(g, innerR, innerR, mm(46), 48, 0, doorY, bodyD / 2 + mm(21), Math.PI / 2, 0, 0, glassMat, 'Drum_Glass');
  // 내부 스테인리스 드럼 힌트
  addCylinder(g, innerR - mm(18), innerR - mm(18), mm(12), 32, 0, doorY, bodyD / 2 + mm(10), Math.PI / 2, 0, 0, drumInnerMat);

  // 하단 필터 커버 (세탁기 좌하단 / 건조기 우하단 구분)
  const filterX = isWasher ? -W / 2 + mm(100) : W / 2 - mm(100);
  addBox(g, mm(120), mm(90), mm(8), filterX, mm(95), bodyD / 2 + mm(2), chromeMat, 'Filter_Door');

  return normalizeToBounds(g, wMm, dMm, hMm);
}

/** 7) LG 스타일러 오브제컬렉션 5벌 (SC5/S5): 600 x 605 x 1960 mm */
function buildLgStyler5() {
  const g = new THREE.Group();
  const W = mm(600), D = mm(605), H = mm(1960);
  const sideMat = mat('#334155', 0.45, 0.35);
  const mirrorDoorMat = mat('#27323f', 0.07, 0.78); // 미스트 그린/블랙 미러 글래스
  const trimMat = mat('#cbd5e1', 0.2, 0.85);
  const ledMat = mat('#f8fafc', 0.1, 0.1, { emissive: '#94a3b8', emissiveIntensity: 0.45 });

  const doorD = mm(52);
  const gap = mm(2);
  const bodyD = D - doorD - gap;
  const trimH = mm(10);
  const doorBot = mm(16);
  const doorH = H - doorBot - trimH;

  // 본체 캐비닛 (도어와 2mm 간격 유지하여 접합면 Z-fighting 제거)
  addBox(g, W - mm(4), H - mm(14), bodyD, 0, mm(12) + (H - mm(14)) / 2, -D / 2 + bodyD / 2, sideMat, 'Cabinet');
  // 하단 킥베이스
  addBox(g, W - mm(24), mm(12), bodyD - mm(24), 0, mm(6), -D / 2 + bodyD / 2, sideMat);
  // 전면 풀-글래스 미러 도어 (상단 트림 아래까지만 배치하여 상단 앞쪽 깜빡임 완전 제거)
  addBox(g, W, doorH, doorD, 0, doorBot + doorH / 2, D / 2 - doorD / 2, mirrorDoorMat, 'Mirror_Door');
  // 상단 메탈 엣지 트림 (미러 도어 상단에 겹침 없이 정확히 안착)
  addBox(g, W, trimH, doorD, 0, H - trimH / 2, D / 2 - doorD / 2, trimMat, 'Top_Trim');
  // 좌측 슬림 메탈 사이드 핸들 (도어 좌측 외곽에 미세 돌출)
  addBox(g, mm(6), H - mm(160), mm(16), -W / 2 - mm(2), H / 2, D / 2 - mm(10), trimMat, 'Side_Handle');
  // 전면 터치 조작부 LED (도어 전면 +Z 바깥으로 깔끔히 분리)
  addBox(g, mm(190), mm(95), mm(3), 0, mm(1320), D / 2 + mm(1.6), ledMat, 'Touch_Panel');

  return normalizeToBounds(g, 600, 605, 1960);
}

// ============================================================================
// 2. 한샘몰(Hanssem) 공식 규격 가구 9종
// ============================================================================

/** 한샘 바흐 702 / 스위브 4인 소파: 3100 x 1020 x 920 mm */
function buildHanssemSofa4P() {
  const g = new THREE.Group();
  const W = mm(3100), D = mm(1020), H = mm(920);
  const fabricMat = mat('#c5bdb2', 0.9, 0.02); // 크리모 패브릭
  const cushionMat = mat('#d4cdc2', 0.92, 0.02);
  const pillowMat = mat('#64748b', 0.88, 0.02);
  const legMat = mat('#27272a', 0.4, 0.6);

  const legH = mm(135);
  const baseH = mm(165);
  const armW = mm(190);
  const backD = mm(210);
  const seatW = W - armW * 2;
  const seatD = D - backD;

  addBox(g, W, baseH, D, 0, legH + baseH / 2, 0, fabricMat, 'Base');
  addBox(g, W, H - legH - baseH - mm(60), backD, 0, legH + baseH + (H - legH - baseH - mm(60)) / 2, -D / 2 + backD / 2, fabricMat, 'Back_Frame');
  const armH = mm(440);
  addBox(g, armW, armH, D, -W / 2 + armW / 2, legH + baseH + armH / 2 - mm(40), 0, fabricMat, 'Arm_Left');
  addBox(g, armW, armH, D, W / 2 - armW / 2, legH + baseH + armH / 2 - mm(40), 0, fabricMat, 'Arm_Right');

  const cCount = 4;
  const cGap = mm(12);
  const cW = (seatW - cGap * (cCount + 1)) / cCount;
  const seatCushionH = mm(160);
  const backCushionH = mm(460);

  for (let i = 0; i < cCount; i++) {
    const cx = -seatW / 2 + cGap + cW / 2 + i * (cW + cGap);
    addBox(g, cW, seatCushionH, seatD - mm(10), cx, legH + baseH + seatCushionH / 2, backD / 2, cushionMat, `Seat_${i + 1}`);
    addBox(g, cW, backCushionH, mm(165), cx, legH + baseH + seatCushionH + backCushionH / 2 - mm(20), -D / 2 + backD + mm(75), cushionMat, `Back_${i + 1}`);
  }

  addBox(g, mm(380), mm(360), mm(115), -W / 2 + armW + mm(240), legH + baseH + seatCushionH + mm(170), mm(20), pillowMat, 'Pillow_L');
  addBox(g, mm(380), mm(360), mm(115), W / 2 - armW - mm(240), legH + baseH + seatCushionH + mm(170), mm(20), pillowMat, 'Pillow_R');

  for (const lx of [-W / 2 + mm(130), 0, W / 2 - mm(130)]) {
    for (const lz of [-D / 2 + mm(120), D / 2 - mm(120)]) {
      addCylinder(g, mm(20), mm(15), legH, 12, lx, legH / 2, lz, 0, 0, 0, legMat);
    }
  }

  return normalizeToBounds(g, 3100, 1020, 920);
}

/** 한샘 유로 503 파사드 거실장 2000: 2000 x 420 x 480 mm */
function buildHanssemTvCabinet2000() {
  const g = new THREE.Group();
  const W = mm(2000), D = mm(420), H = mm(480);
  const bodyMat = mat('#e7e2da', 0.42, 0.08);
  const topMat = mat('#f3f0ea', 0.3, 0.08);
  const louverMat = mat('#8d6e53', 0.6, 0.05);
  const legMat = mat('#27272a', 0.35, 0.75);

  const legH = mm(120);
  const bodyH = H - legH;
  addBox(g, W, bodyH - mm(20), D - mm(20), 0, legH + (bodyH - mm(20)) / 2, -mm(10), bodyMat, 'Cabinet_Body');
  addBox(g, W, mm(20), D, 0, H - mm(10), 0, topMat, 'Top_Plate');

  // 좌/우 서랍 도어 + 중앙 기기 수납 루버 도어
  const doorH = bodyH - mm(34);
  const sideW = mm(620);
  addBox(g, sideW, doorH, mm(20), -W / 2 + sideW / 2 + mm(8), legH + doorH / 2 + mm(6), D / 2 - mm(10), topMat, 'Drawer_L');
  addBox(g, sideW, doorH, mm(20), W / 2 - sideW / 2 - mm(8), legH + doorH / 2 + mm(6), D / 2 - mm(10), topMat, 'Drawer_R');
  addBox(g, W - sideW * 2 - mm(32), doorH, mm(18), 0, legH + doorH / 2 + mm(6), D / 2 - mm(12), louverMat, 'Media_Center');

  for (const lx of [-W / 2 + mm(90), 0, W / 2 - mm(90)]) {
    for (const lz of [-D / 2 + mm(60), D / 2 - mm(60)]) {
      addCylinder(g, mm(14), mm(12), legH, 12, lx, legH / 2, lz, 0, 0, 0, legMat);
    }
  }

  return normalizeToBounds(g, 2000, 420, 480);
}

/** 한샘 유로 큐브 소파 테이블: 1192 x 592 x 331 mm */
function buildHanssemSofaTable() {
  const g = new THREE.Group();
  const W = mm(1192), D = mm(592), H = mm(331);
  const woodMat = mat('#b08968', 0.52, 0.05);
  const metalMat = mat('#27272a', 0.35, 0.75);

  const topH = mm(28);
  addBox(g, W, topH, D, 0, H - topH / 2, 0, woodMat, 'Table_Top');
  addBox(g, W - mm(120), mm(18), D - mm(120), 0, mm(115), 0, woodMat, 'Lower_Shelf');
  for (const lx of [-W / 2 + mm(65), W / 2 - mm(65)]) {
    for (const lz of [-D / 2 + mm(65), D / 2 - mm(65)]) {
      addBox(g, mm(22), H - topH, mm(22), lx, (H - topH) / 2, lz, metalMat);
    }
  }

  return normalizeToBounds(g, 1192, 592, 331);
}

/** 한샘 유로 503 디아고 6인 세라믹 식탁 (1800): 1800 x 850 x 750 mm */
function buildHanssemDiningTable6P() {
  const g = new THREE.Group();
  const W = mm(1800), D = mm(850), H = mm(750);
  const ceramicMat = mat('#f2efe9', 0.25, 0.08);
  const frameMat = mat('#334155', 0.4, 0.7);
  const oakMat = mat('#a67c52', 0.55, 0.05);

  const topH = mm(22);
  addBox(g, W, topH, D, 0, H - topH / 2, 0, ceramicMat, 'Ceramic_Top');
  addBox(g, W - mm(220), mm(48), D - mm(220), 0, H - topH - mm(24), 0, frameMat, 'Apron');
  for (const lx of [-W / 2 + mm(110), W / 2 - mm(110)]) {
    for (const lz of [-D / 2 + mm(95), D / 2 - mm(95)]) {
      addCylinder(g, mm(26), mm(18), H - topH, 16, lx, (H - topH) / 2, lz, 0, 0, 0, oakMat);
    }
  }

  return normalizeToBounds(g, 1800, 850, 750);
}

/** 한샘 침대 공용 빌더 (킹 K / 퀸 Q / 싱글 S) */
function buildHanssemBed({ wMm, dMm, hMm, headboardColor, duvetColor, pillows }) {
  const g = new THREE.Group();
  const W = mm(wMm), D = mm(dMm), H = mm(hMm);
  const frameMat = mat('#8d6e53', 0.6, 0.05);
  const headboardMat = mat(headboardColor, 0.82, 0.02);
  const mattressMat = mat('#f8fafc', 0.85, 0.0);
  const duvetMat = mat(duvetColor, 0.9, 0.0);
  const pillowMat = mat('#ffffff', 0.88, 0.0);

  const legH = mm(110);
  const frameH = mm(180);
  const headD = mm(120);
  const mattressH = mm(250);

  addBox(g, W, H, headD, 0, H / 2, -D / 2 + headD / 2, headboardMat, 'Headboard');
  addBox(g, W, frameH, D - headD, 0, legH + frameH / 2, headD / 2, frameMat, 'Bed_Frame');
  for (const lx of [-W / 2 + mm(65), W / 2 - mm(65)]) {
    for (const lz of [-D / 2 + mm(65), D / 2 - mm(65)]) {
      addBox(g, mm(50), legH, mm(50), lx, legH / 2, lz, frameMat);
    }
  }

  const matW = W - mm(40);
  const matD = D - headD - mm(30);
  addBox(g, matW, mattressH, matD, 0, legH + frameH + mattressH / 2 - mm(28), headD / 2, mattressMat, 'Mattress');

  const duvetD = matD * 0.68;
  addBox(g, matW + mm(16), mm(65), duvetD, 0, legH + frameH + mattressH - mm(10), D / 2 - duvetD / 2 - mm(15), duvetMat, 'Duvet');

  if (pillows === 1) {
    addBox(g, mm(620), mm(120), mm(380), 0, legH + frameH + mattressH + mm(20), -D / 2 + headD + mm(240), pillowMat, 'Pillow_1');
  } else {
    const px = Math.min(W * 0.22, mm(390));
    addBox(g, mm(620), mm(120), mm(380), -px, legH + frameH + mattressH + mm(20), -D / 2 + headD + mm(240), pillowMat, 'Pillow_L');
    addBox(g, mm(620), mm(120), mm(380), px, legH + frameH + mattressH + mm(20), -D / 2 + headD + mm(240), pillowMat, 'Pillow_R');
  }

  return normalizeToBounds(g, wMm, dMm, hMm);
}

/** 붙박이장 / 시스템 옷장: 2400 x 620 x 2200 mm */
function buildWardrobe() {
  const g = new THREE.Group();
  const W = mm(2400), D = mm(620), H = mm(2200);
  const bodyMat = mat('#e7e3dc', 0.55, 0.05);
  const doorMat = mat('#f3f0ea', 0.45, 0.05);
  const handleMat = mat('#64748b', 0.3, 0.75);
  const kickMat = mat('#d6d3d1', 0.65, 0.05);

  const doorD = mm(22);
  const kickH = mm(80);
  addBox(g, W, H - kickH, D - doorD, 0, kickH + (H - kickH) / 2, -doorD / 2, bodyMat, 'Body');
  addBox(g, W - mm(16), kickH, D - mm(50), 0, kickH / 2, -mm(15), kickMat, 'Kickplate');

  const doors = 4;
  const gap = mm(5);
  const dW = (W - gap * (doors + 1)) / doors;
  const dH = H - kickH - mm(12);
  for (let i = 0; i < doors; i++) {
    const dx = -W / 2 + gap + dW / 2 + i * (dW + gap);
    addBox(g, dW, dH, doorD, dx, kickH + dH / 2 + mm(4), D / 2 - doorD / 2, doorMat, `Door_${i + 1}`);
    const handleOffset = i % 2 === 0 ? dW / 2 - mm(40) : -dW / 2 + mm(40);
    addBox(g, mm(12), mm(420), mm(18), dx + handleOffset, mm(1120), D / 2 + mm(8), handleMat, `Handle_${i + 1}`);
  }

  return normalizeToBounds(g, 2400, 620, 2200);
}

/** 한샘 조이A 책상 (1400): 1400 x 600 x 720 mm */
function buildHanssemDesk1400() {
  const g = new THREE.Group();
  const W = mm(1400), D = mm(600), H = mm(720);
  const topMat = mat('#e6d5c1', 0.52, 0.05);
  const legMat = mat('#f8fafc', 0.45, 0.15);
  const drawerMat = mat('#f1f5f9', 0.45, 0.1);

  const topH = mm(26);
  addBox(g, W, topH, D, 0, H - topH / 2, 0, topMat, 'Desk_Top');
  const legW = mm(38);
  for (const lx of [-W / 2 + mm(45), W / 2 - mm(45)]) {
    addBox(g, legW, H - topH, legW, lx, (H - topH) / 2, -D / 2 + mm(45), legMat);
    addBox(g, legW, H - topH, legW, lx, (H - topH) / 2, D / 2 - mm(45), legMat);
    addBox(g, legW, mm(30), D - mm(70), lx, mm(15), 0, legMat);
  }
  addBox(g, mm(380), mm(470), D - mm(100), W / 2 - mm(260), H - topH - mm(240), -mm(15), drawerMat, 'Drawer_Unit');

  return normalizeToBounds(g, 1400, 600, 720);
}

/** 한샘 티오 6단 책장 공용 빌더 (800×350 세로 3칸 / 500×350 세로 2칸, 높이 2,154mm) */
function buildHanssemBookshelf({ wMm, dMm, hMm, rows, cols }) {
  const g = new THREE.Group();
  const W = mm(wMm), D = mm(dMm), H = mm(hMm);
  const frameMat = mat('#f5f2ec', 0.45, 0.04); // 화이트/크림 프레임 & 칸막이
  const dividerMat = mat('#e7dfd3', 0.48, 0.04); // 세로/가로 칸막이 강조 톤
  const backMat = mat('#c7beb2', 0.65, 0.02); // 내부 뒷판 (칸 구분이 선명하게 보이도록 대비)
  const bookPalette = ['#475569', '#94a3b8', '#a67c52', '#334155', '#64748b'];

  const boardT = mm(24);
  const divT = mm(20);
  const kickH = mm(70);

  // 후면 백보드 & 하부 걸레받이
  addBox(g, W - mm(4), H - mm(4), mm(10), 0, H / 2, -D / 2 + mm(5), backMat, 'Back_Board');
  addBox(g, W - mm(6), kickH, D - mm(18), 0, kickH / 2, -mm(9), frameMat, 'Kick_Base');

  // 좌/우 외측 측판
  addBox(g, boardT, H, D, -W / 2 + boardT / 2, H / 2, 0, frameMat, 'Side_L');
  addBox(g, boardT, H, D, W / 2 - boardT / 2, H / 2, 0, frameMat, 'Side_R');

  // 가로 선반 (하단 ~ 최상단, rows + 1개)
  const usableH = H - kickH - boardT;
  const rowH = usableH / rows;
  for (let r = 0; r <= rows; r++) {
    const sy = kickH + boardT / 2 + r * rowH;
    addBox(g, W - boardT * 2, boardT, D, 0, sy, 0, frameMat, `Shelf_${r}`);
  }

  // 세로 칸막이 (cols개의 세로 칸을 만드는 cols - 1개의 수직 파티션)
  const innerW = W - boardT * 2;
  const colW = innerW / cols;
  for (let c = 1; c < cols; c++) {
    const cx = -W / 2 + boardT + c * colW;
    addBox(
      g,
      divT,
      usableH,
      D - mm(4),
      cx,
      kickH + boardT / 2 + usableH / 2,
      mm(1),
      dividerMat,
      `Vertical_Divider_${c}`,
    );
  }

  // 일부 칸에만 깔끔하게 책 배치 (3칸/2칸 세로 구획이 한눈에 보이도록 여백 유지)
  for (let r = 0; r < rows; r++) {
    const baseY = kickH + boardT + r * rowH;
    for (let c = 0; c < cols; c++) {
      if ((r + c) % 2 === 1) continue;
      const cellLeft = -W / 2 + boardT + c * colW + divT / 2 + mm(14);
      const bookCount = 3;
      for (let b = 0; b < bookCount; b++) {
        const bH = mm(215 + ((r + c + b) % 3) * 28);
        const bW = mm(26);
        const bD = mm(210);
        const bx = cellLeft + b * mm(32) + bW / 2;
        addBox(
          g,
          bW,
          bH,
          bD,
          bx,
          baseY + bH / 2,
          -mm(22),
          mat(bookPalette[(r * 3 + c * 2 + b) % bookPalette.length], 0.78, 0.02),
        );
      }
    }
  }

  return normalizeToBounds(g, wMm, dMm, hMm);
}

/** 한샘 도노 컴피 식탁 의자: W460 x D530 x H770 mm */
function buildHanssemDiningChair() {
  const g = new THREE.Group();
  const W = mm(460), D = mm(530), H = mm(770);
  const fabricMat = mat('#dfd7cb', 0.88, 0.02); // 오트밀 패브릭
  const legMat = mat('#27272a', 0.35, 0.72); // 슬림 블랙 스틸 사선 다리

  const seatY = mm(445);
  const seatH = mm(58);
  // 쿠션 좌판
  addBox(g, W - mm(20), seatH, D - mm(80), 0, seatY, mm(25), fabricMat, 'Seat_Cushion');
  // 곡선형 라운드 등받이 (후면 + 좌우 날개)
  const backH = H - seatY - mm(20);
  addBox(g, W - mm(24), backH, mm(52), 0, seatY + seatH / 2 + backH / 2 - mm(25), -D / 2 + mm(45), fabricMat, 'Backrest_Center');
  addBox(g, mm(48), backH * 0.72, mm(130), -W / 2 + mm(26), seatY + seatH / 2 + backH * 0.32, -D / 2 + mm(95), fabricMat, 'Backrest_L');
  addBox(g, mm(48), backH * 0.72, mm(130), W / 2 - mm(26), seatY + seatH / 2 + backH * 0.32, -D / 2 + mm(95), fabricMat, 'Backrest_R');

  // 사선 스틸 다리 4개
  const legCoords = [
    [-W / 2 + mm(48), -D / 2 + mm(55), 0.08, -0.06],
    [W / 2 - mm(48), -D / 2 + mm(55), 0.08, 0.06],
    [-W / 2 + mm(48), D / 2 - mm(55), -0.08, -0.06],
    [W / 2 - mm(48), D / 2 - mm(55), -0.08, 0.06],
  ];
  for (const [lx, lz, rx, rz] of legCoords) {
    addCylinder(g, mm(13), mm(9), seatY - mm(15), 14, lx, (seatY - mm(15)) / 2, lz, rx, 0, rz, legMat);
  }

  return normalizeToBounds(g, 460, 530, 770);
}

/** 한샘 플렉스Z 컴퓨터 책상 (1400×800): W1400 x D800 x H740 mm */
function buildHanssemComputerDesk() {
  const g = new THREE.Group();
  const W = mm(1400), D = mm(800), H = mm(740);
  const topMat = mat('#e5ded3', 0.45, 0.05); // 웜 화이트/오크 상판
  const steelMat = mat('#1e293b', 0.35, 0.75); // 다크 스틸 Z프레임
  const grommetMat = mat('#334155', 0.4, 0.5);

  const topH = mm(28);
  // 800mm 광폭 컴퓨터 상판
  addBox(g, W, topH, D, 0, H - topH / 2, 0, topMat, 'Desktop');
  // 후면 배선홀(Grommet) & 하부 멀티탭 트레이
  addBox(g, mm(220), mm(6), mm(58), 0, H + mm(1), -D / 2 + mm(65), grommetMat, 'Cable_Grommet');
  addBox(g, W - mm(260), mm(85), mm(130), 0, H - topH - mm(55), -D / 2 + mm(120), steelMat, 'Cable_Tray');

  // 양측 슬림 스틸 프레임 다리 + 하부 보강바
  const legT = mm(42);
  for (const lx of [-W / 2 + mm(55), W / 2 - mm(55)]) {
    addBox(g, legT, H - topH, legT, lx, (H - topH) / 2, -D / 2 + mm(75), steelMat);
    addBox(g, legT, H - topH, legT, lx, (H - topH) / 2, D / 2 - mm(75), steelMat);
    addBox(g, legT, mm(32), D - mm(110), lx, mm(16), 0, steelMat);
    addBox(g, legT, mm(32), D - mm(110), lx, H - topH - mm(16), 0, steelMat);
  }
  // 후면 가로 보강 프레임
  addBox(g, W - mm(110), mm(45), mm(26), 0, H - topH - mm(180), -D / 2 + mm(75), steelMat, 'Crossbar');

  return normalizeToBounds(g, 1400, 800, 740);
}

/** 한샘 메쉬 컴퓨터 의자 (회전형): W610 x D610 x H980 mm */
function buildHanssemComputerChair() {
  const g = new THREE.Group();
  const W = mm(610), D = mm(610), H = mm(980);
  const frameMat = mat('#1e293b', 0.38, 0.45);
  const chromeMat = mat('#94a3b8', 0.22, 0.85);
  const seatMat = mat('#334155', 0.85, 0.05);
  const meshMat = mat('#475569', 0.72, 0.1);

  // 5발 오발 베이스 + 캐스터 바퀴
  const baseY = mm(75);
  const armLen = mm(290);
  for (let i = 0; i < 5; i++) {
    const angle = (i * Math.PI * 2) / 5;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(mm(38), mm(28), armLen), frameMat);
    arm.position.set(Math.sin(angle) * (armLen / 2), baseY, Math.cos(angle) * (armLen / 2));
    arm.rotation.y = angle;
    g.add(arm);
    // 캐스터 바퀴
    addCylinder(
      g,
      mm(26),
      mm(26),
      mm(36),
      14,
      Math.sin(angle) * (armLen - mm(15)),
      mm(26),
      Math.cos(angle) * (armLen - mm(15)),
      0,
      angle,
      Math.PI / 2,
      frameMat,
    );
  }

  // 중앙 유압 실린더
  const seatY = mm(455);
  addCylinder(g, mm(26), mm(28), seatY - baseY, 18, 0, baseY + (seatY - baseY) / 2, 0, 0, 0, 0, chromeMat, 'Gas_Lift');

  // 패브릭 좌판
  addBox(g, mm(490), mm(68), mm(480), 0, seatY, mm(15), seatMat, 'Seat_Pad');

  // 좌우 T형 팔걸이
  for (const side of [-1, 1]) {
    addBox(g, mm(32), mm(210), mm(36), side * mm(275), seatY + mm(95), mm(5), frameMat);
    addBox(g, mm(62), mm(26), mm(240), side * mm(275), seatY + mm(205), mm(15), frameMat, `Armrest_${side > 0 ? 'R' : 'L'}`);
  }

  // 인체공학 메쉬 등받이 + 헤드레스트
  const backH = mm(410);
  addBox(g, mm(460), backH, mm(36), 0, seatY + mm(35) + backH / 2, -mm(215), meshMat, 'Mesh_Backrest');
  addBox(g, mm(480), mm(32), mm(44), 0, seatY + mm(45) + backH, -mm(215), frameMat, 'Back_Top_Frame');
  // 헤드레스트
  addBox(g, mm(280), mm(115), mm(42), 0, H - mm(60), -mm(215), meshMat, 'Headrest');

  return normalizeToBounds(g, 610, 610, 980);
}

// ============================================================================
// 3. 대림바스(대림B&CO) 욕실 도기 3종 (공식 규격)
// ============================================================================

/** 대림바스 아크릴 매립형 욕조 (1500×750): W750 x D1500 x H420 mm */
function buildDaelimBathtub1500() {
  const g = new THREE.Group();
  const W = mm(750), D = mm(1500), H = mm(420);
  const acrylicMat = mat('#f8fafc', 0.14, 0.06);
  const innerMat = mat('#eef2f6', 0.12, 0.05);
  const chromeMat = mat('#cbd5e1', 0.16, 0.9);
  const drainMat = mat('#64748b', 0.25, 0.85);

  const rim = mm(68);
  // 바닥 베이스
  addBox(g, W, mm(80), D, 0, mm(40), 0, acrylicMat, 'Tub_Base');
  // 4면 외벽 림
  addBox(g, rim, H, D, -W / 2 + rim / 2, H / 2, 0, acrylicMat, 'Rim_Left');
  addBox(g, rim, H, D, W / 2 - rim / 2, H / 2, 0, acrylicMat, 'Rim_Right');
  addBox(g, W - rim * 2, H, rim, 0, H / 2, -D / 2 + rim / 2, acrylicMat, 'Rim_Back');
  addBox(g, W - rim * 2, H, rim * 1.3, 0, H / 2, D / 2 - rim * 0.65, acrylicMat, 'Rim_Front');
  // 내부 바닥 & 배수구
  addBox(g, W - rim * 2, mm(20), D - rim * 2.3, 0, mm(90), -mm(10), innerMat, 'Inner_Floor');
  addCylinder(g, mm(28), mm(28), mm(12), 20, 0, mm(102), -D / 2 + mm(240), 0, 0, 0, drainMat, 'Drain');
  // 크롬 욕조 수전 + 토수구
  addBox(g, mm(170), mm(42), mm(56), 0, H - mm(10), -D / 2 + mm(35), chromeMat, 'Faucet_Body');
  addBox(g, mm(34), mm(22), mm(115), 0, H - mm(18), -D / 2 + mm(100), chromeMat, 'Faucet_Spout');

  return normalizeToBounds(g, 750, 1500, 420);
}

/** 대림바스 CL-310 반다리 사각 세면기: W530 x D420 x H820 mm (바닥~수전 포함 설치 높이) */
function buildDaelimVanityCL310() {
  const g = new THREE.Group();
  const W = mm(530), D = mm(420), H = mm(820);
  const ceramicMat = mat('#ffffff', 0.14, 0.05);
  const innerBowlMat = mat('#e2e8f0', 0.12, 0.06);
  const chromeMat = mat('#cbd5e1', 0.15, 0.92);

  // 바닥 기준 공간 맞춤용 투명/미세 앵커 대신 하부 배관 캡
  addCylinder(g, mm(24), mm(24), mm(10), 16, 0, mm(5), -D / 2 + mm(90), 0, 0, 0, chromeMat, 'Floor_Anchor');

  // 반다리 도기 커버 (하부 트랩 은폐)
  const pedH = mm(310);
  const basinBottomY = mm(640);
  addBox(g, mm(185), pedH, mm(220), 0, basinBottomY - pedH / 2, -D / 2 + mm(120), ceramicMat, 'Half_Pedestal');

  // CL-310 사각 세면기 본체 (530 x 420 x 170 mm)
  const basinH = mm(170);
  const rimT = mm(42);
  addBox(g, W, mm(55), D, 0, basinBottomY + mm(27.5), 0, ceramicMat, 'Basin_Bottom');
  addBox(g, rimT, basinH, D, -W / 2 + rimT / 2, basinBottomY + basinH / 2, 0, ceramicMat, 'Basin_L');
  addBox(g, rimT, basinH, D, W / 2 - rimT / 2, basinBottomY + basinH / 2, 0, ceramicMat, 'Basin_R');
  addBox(g, W - rimT * 2, basinH, mm(95), 0, basinBottomY + basinH / 2, -D / 2 + mm(47.5), ceramicMat, 'Basin_Back');
  addBox(g, W - rimT * 2, basinH, rimT, 0, basinBottomY + basinH / 2, D / 2 - rimT / 2, ceramicMat, 'Basin_Front');
  addBox(g, W - rimT * 2, mm(16), D - mm(140), 0, basinBottomY + mm(62), mm(22), innerBowlMat, 'Basin_Inner');

  // 원홀 크롬 수전
  const topY = basinBottomY + basinH;
  addCylinder(g, mm(22), mm(24), mm(105), 20, 0, topY + mm(52), -D / 2 + mm(50), 0, 0, 0, chromeMat, 'Faucet_Neck');
  addBox(g, mm(26), mm(18), mm(115), 0, topY + mm(92), -D / 2 + mm(98), chromeMat, 'Faucet_Spout');
  addBox(g, mm(18), mm(10), mm(58), 0, topY + mm(112), -D / 2 + mm(64), chromeMat, 'Faucet_Lever');

  return normalizeToBounds(g, 530, 420, 820);
}

/** 대림바스 CC-740 치마형 림리스 투피스 양변기: W400 x D690 x H730 mm */
function buildDaelimToiletCC740() {
  const g = new THREE.Group();
  const W = mm(400), D = mm(690), H = mm(730);
  const ceramicMat = mat('#ffffff', 0.14, 0.05);
  const seatMat = mat('#f8fafc', 0.18, 0.04);
  const chromeMat = mat('#cbd5e1', 0.15, 0.92);

  // 치마형(수로밀폐형) 하부 본체
  const bowlH = mm(385);
  addBox(g, mm(340), bowlH, mm(440), 0, bowlH / 2, -D / 2 + mm(225), ceramicMat, 'Skirt_Body');
  addCylinder(g, mm(175), mm(155), bowlH, 28, 0, bowlH / 2, D / 2 - mm(195), 0, 0, 0, ceramicMat, 'Bowl_Front');

  // 변좌 + 유선형 시트 커버
  addCylinder(g, mm(188), mm(182), mm(42), 28, 0, bowlH + mm(20), D / 2 - mm(195), 0, 0, 0, seatMat, 'Toilet_Seat');
  addBox(g, mm(365), mm(36), mm(210), 0, bowlH + mm(22), -mm(45), seatMat, 'Seat_Rear');

  // 투피스 후면 수조 탱크 + 상단 듀얼 절수 버튼
  const tankH = H - bowlH;
  const tankD = mm(195);
  addBox(g, mm(375), tankH - mm(18), tankD, 0, bowlH + (tankH - mm(18)) / 2, -D / 2 + tankD / 2 + mm(8), ceramicMat, 'Water_Tank');
  addBox(g, mm(388), mm(22), tankD + mm(10), 0, H - mm(11), -D / 2 + tankD / 2 + mm(8), ceramicMat, 'Tank_Lid');
  addCylinder(g, mm(22), mm(22), mm(10), 20, 0, H + mm(3), -D / 2 + tankD / 2 + mm(8), 0, 0, 0, chromeMat, 'Flush_Button');

  return normalizeToBounds(g, 400, 690, 730);
}

// ============================================================================
// 4. 사이클링 장비 3종 (Garmin Tacx NEO 2T + Specialized Tarmac SL7)
// ============================================================================

/** Garmin Tacx NEO 2T Smart Trainer: W575 x D750 x H550 mm */
function buildTacxNeo2TInner() {
  const g = new THREE.Group();
  const bodyMat = mat('#18181b', 0.38, 0.22); // 매트 블랙 하우징
  const sideMat = mat('#27272a', 0.42, 0.25);
  const cassetteMat = mat('#cbd5e1', 0.22, 0.88); // 11/12단 스프라켓
  const cyanLedMat = mat('#06b6d4', 0.15, 0.2, {
    emissive: '#0891b2',
    emissiveIntensity: 0.85,
  });

  // 시그니처 걸윙(Gull-Wing) 좌/우 접이식 안정 다리 (폭 575mm, 길이 750mm)
  for (const side of [-1, 1]) {
    const legX = side * mm(245);
    addBox(g, mm(85), mm(42), mm(750), legX, mm(21), 0, bodyMat, `Foot_${side > 0 ? 'R' : 'L'}`);
    // 중앙 본체로 올라가는 경사 암
    addTube(
      g,
      [legX, mm(32), -mm(40)],
      [side * mm(95), mm(215), -mm(20)],
      mm(32),
      mm(28),
      sideMat,
    );
    // 측면 Tacx 시안 LED 악센트 라인
    addBox(g, mm(6), mm(12), mm(360), legX + side * mm(42), mm(24), mm(20), cyanLedMat);
  }

  // 중앙 다이렉트 드라이브 플라이휠/모터 본체 (높이 550mm)
  addCylinder(g, mm(225), mm(225), mm(160), 36, 0, mm(315), -mm(35), 0, 0, Math.PI / 2, bodyMat, 'Flywheel_Drum');
  addBox(g, mm(175), mm(360), mm(260), 0, mm(360), -mm(25), sideMat, 'Motor_Housing');
  // 상단 컷아웃/핸들 아치 (550mm 탑)
  addBox(g, mm(130), mm(55), mm(210), 0, mm(522), -mm(25), bodyMat, 'Top_Arch');
  // 시안 LED 언더글로우
  addBox(g, mm(140), mm(10), mm(180), 0, mm(165), -mm(25), cyanLedMat, 'Power_LED');

  // 우측 다이렉트 드라이브 카세트 허브 (12단 스프라켓)
  const axleY = mm(340);
  const axleZ = -mm(25);
  addCylinder(g, mm(18), mm(18), mm(140), 18, mm(70), axleY, axleZ, 0, 0, Math.PI / 2, cassetteMat, 'Axle');
  for (let i = 0; i < 6; i++) {
    const r = mm(62 - i * 7);
    addCylinder(g, r, r, mm(6), 24, mm(98 + i * 7), axleY, axleZ, 0, 0, Math.PI / 2, cassetteMat);
  }

  return g;
}

function buildTacxNeo2T() {
  return normalizeToBounds(buildTacxNeo2TInner(), 575, 750, 550);
}

/** Specialized Tarmac SL7 (Size 54): W420 x D1660 x H950 mm (+Z 정면) */
function buildTarmacSL7Inner({ withRearWheel = true } = {}) {
  const g = new THREE.Group();
  const frameMat = mat('#1e293b', 0.24, 0.45); // 새틴 카본 블랙/네이비
  const accentMat = mat('#e11d48', 0.28, 0.35); // 스페셜라이즈드 레드 악센트
  const tireMat = mat('#111827', 0.85, 0.05);
  const rimMat = mat('#1f2937', 0.25, 0.35);
  const metalMat = mat('#94a3b8', 0.22, 0.85);
  const saddleMat = mat('#0f172a', 0.65, 0.08);
  const tapeMat = mat('#18181b', 0.9, 0.02);

  // Size 54 지오메트리 (Wheelbase 978mm, +Z = 앞바퀴 방향)
  const wheelY = mm(340);
  const rearZ = -mm(489);
  const frontZ = mm(489);
  const bbY = mm(272);
  const bbZ = -mm(82);
  const seatClusterY = mm(725);
  const seatClusterZ = -mm(225);
  const headTopY = mm(790);
  const headTopZ = mm(305);
  const headBotY = mm(655);
  const headBotZ = mm(348);

  // 앞바퀴 (및 옵션 뒷바퀴)
  addWheel(g, 0, wheelY, frontZ, tireMat, rimMat, metalMat, metalMat, 'Front_Wheel');
  if (withRearWheel) {
    addWheel(g, 0, wheelY, rearZ, tireMat, rimMat, metalMat, metalMat, 'Rear_Wheel');
  }

  // FACT 10r 에어로 카본 메인 트라이앵글
  addTube(g, [0, bbY, bbZ], [0, headBotY, headBotZ], mm(24), mm(26), frameMat, 'Down_Tube');
  addTube(g, [0, seatClusterY, seatClusterZ], [0, headTopY, headTopZ], mm(16), mm(20), frameMat, 'Top_Tube');
  addTube(g, [0, bbY, bbZ], [0, seatClusterY, seatClusterZ], mm(20), mm(18), frameMat, 'Seat_Tube');
  addTube(g, [0, headBotY, headBotZ], [0, headTopY, headTopZ], mm(23), mm(22), accentMat, 'Head_Tube');

  // 리어 트라이앵글 (SL7 시그니처 드롭드 싯스테이 + 체인스테이)
  const dropStayY = mm(635);
  const dropStayZ = -mm(195);
  for (const side of [-1, 1]) {
    addTube(g, [side * mm(22), bbY, bbZ], [side * mm(62), wheelY, rearZ], mm(14), mm(10), frameMat, 'Chainstay');
    addTube(g, [side * mm(16), dropStayY, dropStayZ], [side * mm(62), wheelY, rearZ], mm(9), mm(8), frameMat, 'Dropped_Seatstay');
    // 에어로 프론트 포크
    addTube(g, [side * mm(16), headBotY, headBotZ], [side * mm(52), wheelY, frontZ], mm(18), mm(11), frameMat, 'Fork');
  }

  // D형 에어로 싯포스트 + 스페셜라이즈드 파워 안장
  addTube(g, [0, seatClusterY, seatClusterZ], [0, mm(900), -mm(275)], mm(15), mm(13), frameMat, 'Seatpost');
  addBox(g, mm(143), mm(32), mm(245), 0, mm(920), -mm(265), saddleMat, 'Power_Saddle');

  // 일체형 에어로 스템 + 420mm 드롭바 + 브레이크 후드
  const stemEndY = mm(835);
  const stemEndZ = mm(405);
  addTube(g, [0, headTopY + mm(15), headTopZ - mm(5)], [0, stemEndY, stemEndZ], mm(18), mm(16), frameMat, 'Aero_Stem');
  addTube(g, [-mm(210), stemEndY, stemEndZ], [mm(210), stemEndY, stemEndZ], mm(15), mm(15), tapeMat, 'Handlebar_Top');
  for (const side of [-1, 1]) {
    const hx = side * mm(210);
    // 드롭바 후드 & 하단 드롭
    addTube(g, [hx, stemEndY, stemEndZ], [hx, stemEndY + mm(15), stemEndZ + mm(85)], mm(14), mm(14), tapeMat);
    addTube(g, [hx, stemEndY + mm(15), stemEndZ + mm(85)], [hx, stemEndY - mm(115), stemEndZ + mm(75)], mm(13), mm(13), tapeMat);
    addTube(g, [hx, stemEndY - mm(115), stemEndZ + mm(75)], [hx, stemEndY - mm(125), stemEndZ - mm(25)], mm(13), mm(13), tapeMat);
    // STI 레버 후드
    addBox(g, mm(34), mm(95), mm(55), hx, stemEndY + mm(58), stemEndZ + mm(92), saddleMat, 'STI_Hood');
  }

  // 크랭크셋 & 52/36T 체인링
  addCylinder(g, mm(105), mm(105), mm(8), 28, mm(36), bbY, bbZ, 0, 0, Math.PI / 2, saddleMat, 'Chainring');
  addBox(g, mm(16), mm(172), mm(26), mm(52), bbY - mm(65), bbZ, metalMat, 'Crank_R');
  addBox(g, mm(16), mm(172), mm(26), -mm(52), bbY + mm(65), bbZ, metalMat, 'Crank_L');

  return g;
}

function buildTarmacSL7() {
  return normalizeToBounds(buildTarmacSL7Inner({ withRearWheel: true }), 420, 1660, 950);
}

/** Tacx NEO 2T + Specialized Tarmac SL7 인도어 트레이닝 결합 세트: W575 x D1680 x H980 mm */
function buildTacxTarmacCombo() {
  const g = new THREE.Group();
  const trainer = buildTacxNeo2TInner();
  const bike = buildTarmacSL7Inner({ withRearWheel: false });
  // 자전거 리어 액슬(-489mm)을 Tacx NEO 2T 카세트 허브(-25mm)에 정확히 도킹
  bike.position.set(0, 0, mm(464));
  g.add(trainer);
  g.add(bike);

  // Tacx 프론트 휠 라이저 블록 (앞바퀴 받침)
  const riserMat = mat('#18181b', 0.45, 0.2);
  addBox(g, mm(130), mm(55), mm(260), 0, mm(27.5), mm(953), riserMat, 'Front_Wheel_Riser');

  return normalizeToBounds(g, 575, 1680, 980);
}

// ============================================================================
// 5. 벽걸이 그림 액자 소품 4종 (가구 카테고리 · 벽면 부착용)
// ============================================================================

/** 공통 액자 외곽 프레임 + 매트보드 + 캔버스 백판 빌더 */
function buildFrameShell(g, W, H, D, frameColor, frameThicknessMm = 28, matColor = '#f8f6f2') {
  const frameMat = mat(frameColor, 0.42, 0.15);
  const backMat = mat('#334155', 0.7, 0.1);
  const canvasMat = mat(matColor, 0.85, 0.02);

  const ft = mm(frameThicknessMm);
  // 후면 백보드
  addBox(g, W - mm(4), H - mm(4), D * 0.45, 0, H / 2, -D * 0.25, backMat, 'Backboard');
  // 4면 액자 몰딩 프레임
  addBox(g, W, ft, D, 0, H - ft / 2, 0, frameMat, 'Frame_Top');
  addBox(g, W, ft, D, 0, ft / 2, 0, frameMat, 'Frame_Bottom');
  addBox(g, ft, H - ft * 2, D, -W / 2 + ft / 2, H / 2, 0, frameMat, 'Frame_Left');
  addBox(g, ft, H - ft * 2, D, W / 2 - ft / 2, H / 2, 0, frameMat, 'Frame_Right');
  // 전면 매트보드/캔버스
  addBox(g, W - ft * 2, H - ft * 2, mm(4), 0, H / 2, D / 2 - mm(8), canvasMat, 'Mat_Canvas');
  return D / 2 - mm(5);
}

/** 1) 대형 추상화 우드 액자 (가로형): W1200 x D35 x H800 mm */
function buildArtAbstractWide() {
  const g = new THREE.Group();
  const W = mm(1200), D = mm(35), H = mm(800);
  const artZ = buildFrameShell(g, W, H, D, '#5c4033', 32, '#f5efe6');

  // 모던 지오메트릭 추상 페인팅 레이어
  addBox(g, mm(460), mm(540), mm(3), -mm(220), H / 2 + mm(20), artZ, mat('#1e3a5f', 0.82, 0.02));
  addBox(g, mm(360), mm(420), mm(4), mm(210), H / 2 - mm(50), artZ + mm(1), mat('#c26d4a', 0.82, 0.02));
  addCylinder(g, mm(155), mm(155), mm(5), 32, mm(120), H / 2 + mm(120), artZ + mm(2), Math.PI / 2, 0, 0, mat('#d4a373', 0.78, 0.05));
  addBox(g, mm(520), mm(18), mm(5), -mm(40), H / 2 - mm(140), artZ + mm(3), mat('#1e293b', 0.6, 0.1));
  addCylinder(g, mm(72), mm(72), mm(5), 28, -mm(180), H / 2 - mm(80), artZ + mm(3), Math.PI / 2, 0, 0, mat('#e9d8a6', 0.7, 0.08));

  return normalizeToBounds(g, 1200, 35, 800);
}

/** 2) 모던 보태니컬 캔버스 액자 (세로형): W600 x D30 x H800 mm */
function buildArtBotanicalTall() {
  const g = new THREE.Group();
  const W = mm(600), D = mm(30), H = mm(800);
  const artZ = buildFrameShell(g, W, H, D, '#b08968', 24, '#f8f5ee');

  // 보태니컬 배경 + 유기적 잎사귀 모티프
  addBox(g, mm(430), mm(610), mm(2), 0, H / 2, artZ, mat('#ebe5d8', 0.88, 0.02));
  addCylinder(g, mm(115), mm(115), mm(3), 32, mm(40), H / 2 + mm(90), artZ + mm(1), Math.PI / 2, 0, 0, mat('#d8cfb8', 0.85, 0.02));
  // 줄기 및 세이지 그린 잎
  addBox(g, mm(12), mm(430), mm(4), -mm(15), H / 2 - mm(20), artZ + mm(2), mat('#3a5a40', 0.8, 0.02));
  const leaves = [
    [-mm(75), H / 2 + mm(110), 0.55],
    [mm(55), H / 2 + mm(60), -0.55],
    [-mm(80), H / 2 - mm(10), 0.45],
    [mm(60), H / 2 - mm(85), -0.45],
    [-mm(55), H / 2 - mm(140), 0.5],
  ];
  for (const [lx, ly, rz] of leaves) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(mm(110), mm(52), mm(4)), mat('#588157', 0.82, 0.02));
    leaf.position.set(lx, ly, artZ + mm(2.5));
    leaf.rotation.z = rz;
    g.add(leaf);
  }

  return normalizeToBounds(g, 600, 30, 800);
}

/** 3) 갤러리 미니멀 스퀘어 액자 (정사각): W700 x D30 x H700 mm */
function buildArtMinimalSquare() {
  const g = new THREE.Group();
  const W = mm(700), D = mm(30), H = mm(700);
  const artZ = buildFrameShell(g, W, H, D, '#1e293b', 20, '#faf8f5');

  // 미니멀 아치 + 썬 모티프
  addBox(g, mm(470), mm(470), mm(2), 0, H / 2, artZ, mat('#ede7dd', 0.88, 0.02));
  addBox(g, mm(220), mm(240), mm(3), -mm(35), H / 2 - mm(80), artZ + mm(1), mat('#334155', 0.8, 0.05));
  addCylinder(g, mm(110), mm(110), mm(3), 32, -mm(35), H / 2 + mm(40), artZ + mm(1), Math.PI / 2, 0, 0, mat('#334155', 0.8, 0.05));
  addCylinder(g, mm(58), mm(58), mm(4), 28, mm(110), H / 2 + mm(105), artZ + mm(2), Math.PI / 2, 0, 0, mat('#bc6c25', 0.72, 0.05));

  return normalizeToBounds(g, 700, 30, 700);
}

/** 4) 3피스 파노라마 갤러리 액자 세트 (3연작): W1500 x D30 x H650 mm */
function buildArtTriptychSet() {
  const g = new THREE.Group();
  const totalW = mm(1500), D = mm(30), H = mm(650);
  const gap = mm(60);
  const singleW = (totalW - gap * 2) / 3;
  const accents = ['#264653', '#2a9d8f', '#e9c46a'];

  for (let i = 0; i < 3; i++) {
    const panel = new THREE.Group();
    const px = -totalW / 2 + singleW / 2 + i * (singleW + gap);
    panel.position.set(px, 0, 0);
    const artZ = buildFrameShell(panel, singleW, H, D, '#a68a64', 20, '#f7f4ef');
    // 3연작 연결 지평선/추상 블록
    addBox(panel, singleW - mm(90), mm(210), mm(3), 0, H / 2 - mm(80), artZ + mm(1), mat(accents[i], 0.82, 0.04));
    addBox(panel, singleW - mm(90), mm(140), mm(3), 0, H / 2 + mm(105), artZ + mm(1), mat('#d6ccc2', 0.86, 0.02));
    addBox(panel, singleW - mm(120), mm(14), mm(4), 0, H / 2 + mm(15), artZ + mm(2), mat('#1e293b', 0.65, 0.1));
    g.add(panel);
  }

  return normalizeToBounds(g, 1500, 30, 650);
}

// ============================================================================
// Export Runner
// ============================================================================
const ASSETS = [
  // 벽걸이 그림 액자 소품 4종
  { out: 'public/models/furniture/art-frame-abstract-wide.glb', build: buildArtAbstractWide, size: [1200, 35, 800] },
  { out: 'public/models/furniture/art-frame-botanical-tall.glb', build: buildArtBotanicalTall, size: [600, 30, 800] },
  { out: 'public/models/furniture/art-frame-minimal-square.glb', build: buildArtMinimalSquare, size: [700, 30, 700] },
  { out: 'public/models/furniture/art-frame-triptych.glb', build: buildArtTriptychSet, size: [1500, 30, 650] },

  // 사이클링 장비 3종 (Garmin Tacx NEO 2T + Specialized Tarmac SL7)
  { out: 'public/models/furniture/garmin-tacx-neo-2t.glb', build: buildTacxNeo2T, size: [575, 750, 550] },
  { out: 'public/models/furniture/specialized-tarmac-sl7.glb', build: buildTarmacSL7, size: [420, 1660, 950] },
  { out: 'public/models/furniture/tacx-tarmac-combo.glb', build: buildTacxTarmacCombo, size: [575, 1680, 980] },

  // 대림바스 욕실 도기 3종
  { out: 'public/models/fixtures/daelim-bathtub-1500.glb', build: buildDaelimBathtub1500, size: [750, 1500, 420] },
  { out: 'public/models/fixtures/daelim-vanity-cl310.glb', build: buildDaelimVanityCL310, size: [530, 420, 820] },
  { out: 'public/models/fixtures/daelim-toilet-cc740.glb', build: buildDaelimToiletCC740, size: [400, 690, 730] },

  // LG전자 가전 8종
  { out: 'public/models/appliances/lg-oled-77g4.glb', build: buildLgOledTv77, size: [1712, 25, 982] },
  { out: 'public/models/appliances/lg-nano-86nano80aea.glb', build: buildLgNanoTv86, size: [1927, 60, 1104] },
  { out: 'public/models/appliances/lg-dios-fridge-4d.glb', build: buildLgDiosFridge4D, size: [914, 918, 1787] },
  { out: 'public/models/appliances/lg-dios-dishwasher.glb', build: buildLgDiosDishwasher, size: [598, 567, 815] },
  { out: 'public/models/appliances/lg-dios-kimchi-4d.glb', build: buildLgDiosKimchi4D, size: [835, 838, 1860] },
  {
    out: 'public/models/appliances/lg-tromm-washer-25.glb',
    build: () => buildLgTrommDrum({ wMm: 700, dMm: 830, hMm: 990, bodyColor: '#e8e3da', isWasher: true }),
    size: [700, 830, 990],
  },
  {
    out: 'public/models/appliances/lg-tromm-dryer-22.glb',
    build: () => buildLgTrommDrum({ wMm: 700, dMm: 820, hMm: 990, bodyColor: '#dce2df', isWasher: false }),
    size: [700, 820, 990],
  },
  { out: 'public/models/appliances/lg-styler-5.glb', build: buildLgStyler5, size: [600, 605, 1960] },

  // 한샘몰 가구 9종
  {
    out: 'public/models/furniture/hanssem-bed-king.glb',
    build: () =>
      buildHanssemBed({
        wMm: 1750,
        dMm: 2140,
        hMm: 1080,
        headboardColor: '#bfb5a8',
        duvetColor: '#d6d1c9',
        pillows: 2,
      }),
    size: [1750, 2140, 1080],
  },
  {
    out: 'public/models/furniture/hanssem-bed-queen.glb',
    build: () =>
      buildHanssemBed({
        wMm: 1600,
        dMm: 2140,
        hMm: 1080,
        headboardColor: '#cfc7bc',
        duvetColor: '#ddd8d0',
        pillows: 2,
      }),
    size: [1600, 2140, 1080],
  },
  {
    out: 'public/models/furniture/hanssem-bed-single.glb',
    build: () =>
      buildHanssemBed({
        wMm: 1080,
        dMm: 2100,
        hMm: 980,
        headboardColor: '#e5ddd2',
        duvetColor: '#cbd5e1',
        pillows: 1,
      }),
    size: [1080, 2100, 980],
  },
  { out: 'public/models/furniture/hanssem-sofa-4p.glb', build: buildHanssemSofa4P, size: [3100, 1020, 920] },
  { out: 'public/models/furniture/hanssem-tv-cabinet-2000.glb', build: buildHanssemTvCabinet2000, size: [2000, 420, 480] },
  { out: 'public/models/furniture/hanssem-sofa-table.glb', build: buildHanssemSofaTable, size: [1192, 592, 331] },
  { out: 'public/models/furniture/hanssem-dining-table-6p.glb', build: buildHanssemDiningTable6P, size: [1800, 850, 750] },
  { out: 'public/models/furniture/hanssem-dining-chair.glb', build: buildHanssemDiningChair, size: [460, 530, 770] },
  { out: 'public/models/furniture/hanssem-desk-1400.glb', build: buildHanssemDesk1400, size: [1400, 600, 720] },
  { out: 'public/models/furniture/hanssem-computer-desk.glb', build: buildHanssemComputerDesk, size: [1400, 800, 740] },
  { out: 'public/models/furniture/hanssem-computer-chair.glb', build: buildHanssemComputerChair, size: [610, 610, 980] },
  {
    out: 'public/models/furniture/hanssem-bookshelf-800-3col.glb',
    build: () => buildHanssemBookshelf({ wMm: 800, dMm: 350, hMm: 2154, rows: 6, cols: 3 }),
    size: [800, 350, 2154],
  },
  {
    out: 'public/models/furniture/hanssem-bookshelf-500-2col.glb',
    build: () => buildHanssemBookshelf({ wMm: 500, dMm: 350, hMm: 2154, rows: 6, cols: 2 }),
    size: [500, 350, 2154],
  },
  { out: 'public/models/furniture/wardrobe.glb', build: buildWardrobe, size: [2400, 620, 2200] },
];

const exporter = new GLTFExporter();

async function exportAsset({ out, build, size }) {
  const root = build();
  const box = new THREE.Box3().setFromObject(root);
  const actual = new THREE.Vector3();
  box.getSize(actual);

  const glbBuffer = await exporter.parseAsync(root, { binary: true });
  const absPath = path.resolve(process.cwd(), out);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, Buffer.from(glbBuffer));

  const w = Math.round(actual.x * 1000);
  const d = Math.round(actual.z * 1000);
  const h = Math.round(actual.y * 1000);
  const kb = (glbBuffer.byteLength / 1024).toFixed(1);
  console.log(
    `[OK] ${out} (${kb} KB) | actual=${w}x${d}x${h}mm | target=${size[0]}x${size[1]}x${size[2]}mm`,
  );
}

for (const asset of ASSETS) {
  await exportAsset(asset);
}
console.log(`\n총 ${ASSETS.length}개 .glb 모델 생성 완료.`);
