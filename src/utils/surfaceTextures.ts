import * as THREE from 'three';

/**
 * 결정론적 의사 난수 (타일 패턴이 리렌더마다 바뀌지 않도록 고정 시드 사용)
 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedPorcelainBase: HTMLCanvasElement | null = null;
let cachedMarbleBase: HTMLCanvasElement | null = null;
let cachedQuartzBase: HTMLCanvasElement | null = null;
let cachedBathWallBase: HTMLCanvasElement | null = null;
let cachedBathFloorBase: HTMLCanvasElement | null = null;
let cachedWoodFloorBase: HTMLCanvasElement | null = null;
let cachedBath2WallBase: HTMLCanvasElement | null = null;

/**
 * 거실·복도·주방 바닥용 대형 600×600mm 포세린 타일 베이스 캔버스 (2×2 타일 = 1.2m × 1.2m 반복)
 */
function getPorcelainFloorCanvas(): HTMLCanvasElement {
  if (cachedPorcelainBase) return cachedPorcelainBase;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(10101);

  // 2×2 타일 (각 256px = 600mm) 미세 톤 변주
  const tileTones = ['#f2f2ef', '#eeeeea', '#f0f0ed', '#f3f2ee'];
  const half = size / 2;

  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const ox = tx * half;
      const oy = ty * half;
      ctx.fillStyle = tileTones[ty * 2 + tx];
      ctx.fillRect(ox, oy, half, half);

      // 은은한 천연 포세린 석재 구름 질감
      for (let i = 0; i < 28; i++) {
        const cx = ox + rand() * half;
        const cy = oy + rand() * half;
        const rx = 24 + rand() * 72;
        const ry = 18 + rand() * 54;
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
        const isWarm = rand() > 0.45;
        grad.addColorStop(0, isWarm ? 'rgba(218, 214, 206, 0.16)' : 'rgba(205, 210, 216, 0.15)');
        grad.addColorStop(1, 'rgba(240, 240, 238, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(ox, oy, half, half);
      }

      // 미세한 대리석결 / 스톤 결선
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + 2, oy + 2, half - 4, half - 4);
      ctx.clip();
      for (let v = 0; v < 4; v++) {
        ctx.beginPath();
        let px = ox + rand() * half;
        let py = oy + rand() * half;
        ctx.moveTo(px, py);
        for (let s = 0; s < 5; s++) {
          px += (rand() - 0.35) * 65;
          py += (rand() - 0.35) * 65;
          ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(186, 184, 178, 0.18)';
        ctx.lineWidth = 1 + rand() * 2.2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 타일 격자 줄눈 (600×600mm 간격, 얇고 선명한 라이트 그레이 메지)
  ctx.strokeStyle = 'rgba(168, 174, 182, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  // 외곽 & 중앙 격자선
  ctx.moveTo(0, 1);
  ctx.lineTo(size, 1);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.moveTo(1, 0);
  ctx.lineTo(1, size);
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.stroke();

  // 타일 가장자리 미세 베벨 하이라이트
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, half + 2);
  ctx.lineTo(size, half + 2);
  ctx.moveTo(half + 2, 0);
  ctx.lineTo(half + 2, size);
  ctx.stroke();

  cachedPorcelainBase = canvas;
  return canvas;
}

/**
 * 거실·복도 벽면용 유광 대형 비앙코/칼라카타 마블 타일 베이스 캔버스 (2×2 슬랩 = 1.6m × 2.35m 반복)
 */
function getMarbleWallCanvas(): HTMLCanvasElement {
  if (cachedMarbleBase) return cachedMarbleBase;

  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(84084);

  // 밝은 아이보리-화이트 베이스
  ctx.fillStyle = '#f3f3f1';
  ctx.fillRect(0, 0, w, h);

  // 2열 × 2행 대형 유광 타일 슬랩별 미세 톤 + 수직 마블 베인
  const cols = 2;
  const rows = 2;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = c * cw;
      const oy = r * ch;

      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, cw, ch);
      ctx.clip();

      // 미세한 대리석 구름 음영
      for (let k = 0; k < 14; k++) {
        const cx = ox + rand() * cw;
        const cy = oy + rand() * ch;
        const rad = 35 + rand() * 85;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
        g.addColorStop(0, 'rgba(202, 198, 191, 0.14)');
        g.addColorStop(1, 'rgba(243, 243, 241, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(ox, oy, cw, ch);
      }

      // 사진(84B 거실 벽면) 특유의 세로/대각선 방향 칼라카타 마블 베인 (그레이+웜토프)
      const veinCount = 7;
      for (let v = 0; v < veinCount; v++) {
        let px = ox + rand() * cw;
        let py = oy - 10;
        const drift = (rand() - 0.5) * 28;
        const isWarm = rand() > 0.55;
        const alpha = 0.14 + rand() * 0.22;

        // 부드러운 외곽 번짐 베인
        ctx.beginPath();
        ctx.moveTo(px, py);
        const pts: [number, number][] = [[px, py]];
        for (let s = 1; s <= 10; s++) {
          px += drift * 0.28 + (rand() - 0.5) * 22;
          py = oy + (ch * s) / 10;
          pts.push([px, py]);
          ctx.lineTo(px, py);
        }
        ctx.strokeStyle = isWarm
          ? `rgba(176, 165, 152, ${alpha * 0.6})`
          : `rgba(155, 160, 166, ${alpha * 0.6})`;
        ctx.lineWidth = 4 + rand() * 7;
        ctx.lineCap = 'round';
        ctx.stroke();

        // 선명한 중심 결선
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let s = 1; s < pts.length; s++) {
          ctx.lineTo(pts[s][0], pts[s][1]);
        }
        ctx.strokeStyle = isWarm
          ? `rgba(148, 136, 124, ${alpha})`
          : `rgba(130, 136, 144, ${alpha})`;
        ctx.lineWidth = 1.1 + rand() * 1.6;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  // 대형 유광 타일 슬랩 경계 줄눈 (아주 섬세한 헤어라인 메지)
  ctx.strokeStyle = 'rgba(175, 178, 184, 0.62)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(1, 0);
  ctx.lineTo(1, h);
  ctx.moveTo(cw, 0);
  ctx.lineTo(cw, h);
  ctx.moveTo(0, 1);
  ctx.lineTo(w, 1);
  ctx.moveTo(0, ch);
  ctx.lineTo(w, ch);
  ctx.stroke();

  cachedMarbleBase = canvas;
  return canvas;
}

/**
 * 주방 상판·벽면 미드웨이용 라이트 그레이 엔지니어드 스톤(쿼츠) 질감 캔버스
 */
function getQuartzStoneCanvas(): HTMLCanvasElement {
  if (cachedQuartzBase) return cachedQuartzBase;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(46900);

  ctx.fillStyle = '#dfe1e3';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 45; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 12 + rand() * 36;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(160,165,170,0.22)');
    g.addColorStop(1, 'rgba(223,225,227,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  for (let i = 0; i < 750; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 0.8 + rand() * 1.8;
    ctx.fillStyle =
      rand() > 0.55
        ? 'rgba(128, 134, 140, 0.25)'
        : 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(x, y, s, s);
  }

  cachedQuartzBase = canvas;
  return canvas;
}

/**
 * 600×600mm 포세린 타일 바닥 텍스처 생성
 * worldX/worldZ 기준 글로벌 600mm 격자 오프셋을 적용해 인접/중첩 구역 간에도
 * 줄눈이 단 1mm도 어긋나지 않고 자연스럽게 이어집니다.
 */
export function createPorcelainFloorTexture(
  widthM: number,
  depthM: number,
  centerXM: number,
  centerZM: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getPorcelainFloorCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // 캔버스 1반복 = 2×2 타일 = 1.2m × 1.2m (개별 타일 600×600mm)
  const period = 1.2;
  const minX = centerXM - widthM / 2;
  const maxZ = centerZM + depthM / 2;
  tex.repeat.set(widthM / period, depthM / period);
  tex.offset.set(minX / period, -maxZ / period);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 욕실1 벽면용 라이트 그레이 대형 스톤 타일 (600×300mm 수평 타일)
 */
function getBathWallTileCanvas(): HTMLCanvasElement {
  if (cachedBathWallBase) return cachedBathWallBase;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(77101);

  const cols = 2; // 600mm × 2 = 1.2m
  const rows = 4; // 300mm × 4 = 1.2m
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = c * cw;
      const oy = r * ch;
      const baseLum = 212 + Math.floor((rand() - 0.5) * 8);
      ctx.fillStyle = `rgb(${baseLum}, ${baseLum + 1}, ${baseLum + 2})`;
      ctx.fillRect(ox, oy, cw, ch);

      // 은은한 스톤/라임스톤 미세 입자감
      for (let i = 0; i < 90; i++) {
        const px = ox + rand() * cw;
        const py = oy + rand() * ch;
        const s = 1 + rand() * 3.5;
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(150,154,158,0.14)';
        ctx.fillRect(px, py, s, s * 0.7);
      }
    }
  }

  // 타일 줄눈 (600×300mm)
  ctx.strokeStyle = 'rgba(165, 169, 174, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let c = 0; c < cols; c++) {
    ctx.moveTo(c * cw + 1, 0);
    ctx.lineTo(c * cw + 1, size);
  }
  for (let r = 0; r < rows; r++) {
    ctx.moveTo(0, r * ch + 1);
    ctx.lineTo(size, r * ch + 1);
  }
  ctx.stroke();

  cachedBathWallBase = canvas;
  return canvas;
}

/**
 * 욕실1 바닥용 미디엄 그레이 논슬립 포세린 타일 (300×300mm 정사각 격자)
 */
function getBathFloorTileCanvas(): HTMLCanvasElement {
  if (cachedBathFloorBase) return cachedBathFloorBase;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(77202);

  const grid = 4; // 300mm × 4 = 1.2m
  const cell = size / grid;

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const ox = c * cell;
      const oy = r * cell;
      const lum = 158 + Math.floor((rand() - 0.5) * 10);
      ctx.fillStyle = `rgb(${lum}, ${lum + 2}, ${lum + 4})`;
      ctx.fillRect(ox, oy, cell, cell);

      for (let i = 0; i < 45; i++) {
        const px = ox + rand() * cell;
        const py = oy + rand() * cell;
        const s = 1 + rand() * 3;
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(220,224,228,0.14)' : 'rgba(95,100,106,0.16)';
        ctx.fillRect(px, py, s, s);
      }
    }
  }

  // 300×300mm 줄눈
  ctx.strokeStyle = 'rgba(210, 214, 218, 0.78)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < grid; i++) {
    const pos = i * cell + 1;
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
  }
  ctx.stroke();

  cachedBathFloorBase = canvas;
  return canvas;
}

export function createBathWallTileTexture(widthM: number, heightM: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getBathWallTileCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.5, widthM / 1.2), Math.max(0.5, heightM / 1.2));
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createBathFloorTileTexture(widthM: number, depthM: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getBathFloorTileCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.5, widthM / 1.2), Math.max(0.5, depthM / 1.2));
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 각 방(안방·침실1·침실2·알파룸·드레스룸) 바닥용 밝은 애쉬오크 원목 마루 캔버스
 * - 84B 안방 사진 기반: 밝은 웜그레이-오크 톤의 와이드 플랭크 엇갈림(Running Bond) 패턴
 */
function getWoodFloorCanvas(): HTMLCanvasElement {
  if (cachedWoodFloorBase) return cachedWoodFloorBase;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(84201);

  const rows = 8; // 1.2m / 8 = 150mm 폭 와이드 마루판
  const rowH = size / rows;

  for (let r = 0; r < rows; r++) {
    const oy = r * rowH;
    // 각 줄마다 엇갈린 마루 이음매 위치
    const splitX = Math.floor(((r * 197 + 80) % size));
    const segments: [number, number][] = [
      [0, splitX],
      [splitX, size],
    ];

    for (const [x0, x1] of segments) {
      const segW = x1 - x0;
      if (segW <= 0) continue;

      // 밝은 애쉬오크 톤 미세 변주 (#dedad3 ~ #d0cbc2)
      const shift = Math.floor((rand() - 0.5) * 14);
      const R = 217 + shift;
      const G = 213 + shift;
      const B = 206 + shift;
      ctx.fillStyle = `rgb(${R}, ${G}, ${B})`;
      ctx.fillRect(x0, oy, segW, rowH);

      // 가로 방향 자연스러운 원목 나뭇결 스트릭
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, oy, segW, rowH);
      ctx.clip();
      for (let g = 0; g < 18; g++) {
        const gy = oy + rand() * rowH;
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        ctx.bezierCurveTo(
          x0 + segW * 0.33,
          gy + (rand() - 0.5) * 4,
          x0 + segW * 0.66,
          gy + (rand() - 0.5) * 4,
          x1,
          gy + (rand() - 0.5) * 2,
        );
        ctx.strokeStyle =
          rand() > 0.45
            ? 'rgba(162, 155, 144, 0.17)'
            : 'rgba(242, 239, 234, 0.22)';
        ctx.lineWidth = 0.8 + rand() * 1.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 마루판 가로 경계 홈선 (미세 V-그루브)
    ctx.strokeStyle = 'rgba(148, 142, 134, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, oy + 0.7);
    ctx.lineTo(size, oy + 0.7);
    ctx.stroke();

    // 세로 이음매 홈선
    ctx.strokeStyle = 'rgba(148, 142, 134, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(splitX + 0.5, oy);
    ctx.lineTo(splitX + 0.5, oy + rowH);
    ctx.stroke();
  }

  cachedWoodFloorBase = canvas;
  return canvas;
}

export function createWoodFloorTexture(
  widthM: number,
  depthM: number,
  centerXM: number,
  centerZM: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getWoodFloorCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // 캔버스 1반복 = 1.2m × 1.2m (마루판 폭 150mm × 길이 1,200mm)
  const period = 1.2;
  const minX = centerXM - widthM / 2;
  const maxZ = centerZM + depthM / 2;
  tex.repeat.set(widthM / period, depthM / period);
  tex.offset.set(minX / period, -maxZ / period);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 안방 욕실(욕실2) 벽면용 밝은 화이트-아이보리 마블 스톤 타일 (600×300mm)
 */
function getBath2WallTileCanvas(): HTMLCanvasElement {
  if (cachedBath2WallBase) return cachedBath2WallBase;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(84202);

  const cols = 2;
  const rows = 4;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = c * cw;
      const oy = r * ch;
      const lum = 238 + Math.floor((rand() - 0.5) * 6);
      ctx.fillStyle = `rgb(${lum}, ${lum + 1}, ${lum + 2})`;
      ctx.fillRect(ox, oy, cw, ch);

      // 은은한 화이트 마블 구름결
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + 1, oy + 1, cw - 2, ch - 2);
      ctx.clip();
      for (let v = 0; v < 4; v++) {
        ctx.beginPath();
        let px = ox + rand() * cw;
        let py = oy + rand() * ch;
        ctx.moveTo(px, py);
        for (let s = 0; s < 4; s++) {
          px += (rand() - 0.3) * 65;
          py += (rand() - 0.4) * 35;
          ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(182, 188, 194, 0.24)';
        ctx.lineWidth = 1.2 + rand() * 2.5;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  ctx.strokeStyle = 'rgba(192, 196, 202, 0.68)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let c = 0; c < cols; c++) {
    ctx.moveTo(c * cw + 1, 0);
    ctx.lineTo(c * cw + 1, size);
  }
  for (let r = 0; r < rows; r++) {
    ctx.moveTo(0, r * ch + 1);
    ctx.lineTo(size, r * ch + 1);
  }
  ctx.stroke();

  cachedBath2WallBase = canvas;
  return canvas;
}

export function createBath2WallTileTexture(widthM: number, heightM: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getBath2WallTileCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.5, widthM / 1.2), Math.max(0.5, heightM / 1.2));
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 거실·복도 벽면 유광 대형 마블 타일 텍스처 생성 (벽 길이×높이 m에 맞춰 800×1175mm 슬랩 스케일링)
 * - offsetXM, offsetYM을 지정하면 인접 벽체·문 상단 인방 간 타일 줄눈과 마블 결이 자연스럽게 이어집니다.
 */
export function createMarbleWallTexture(
  lengthM: number,
  heightM: number,
  offsetXM = 0,
  offsetYM = 0,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getMarbleWallCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // 캔버스 1반복 = 가로 1.6m(800mm×2) × 세로 2.35m(1175mm×2)
  const periodX = 1.6;
  const periodY = 2.35;
  tex.repeat.set(Math.max(0.02, lengthM / periodX), Math.max(0.02, heightM / periodY));
  tex.offset.set(offsetXM / periodX, offsetYM / periodY);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 주방 엔지니어드 스톤 상판·미드웨이 텍스처 생성
 */
export function createQuartzStoneTexture(widthM: number, heightM: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(getQuartzStoneCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.5, widthM / 0.8), Math.max(0.5, heightM / 0.8));
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
