/**
 * PlanHouse 단일 오프라인 HTML 번들러
 * - Vite 빌드 결과물(dist/index.html, dist/assets/*.css, dist/assets/*.js)과
 *   public/models/**\/*.glb 및 public/floorplans/* 이미지를 모두 Base64 Data URI로 인라인하여
 *   웹 서버 없이 더블클릭만으로 실행 가능한 단일 HTML 파일(PlanHouse-standalone.html)을 생성합니다.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const PUBLIC_DIR = path.join(ROOT, 'public');

const MIME_BY_EXT = {
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function walkFiles(dir, result = []) {
  if (!fs.existsSync(dir)) return result;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, result);
    } else {
      result.push(full);
    }
  }
  return result;
}

function escapeInlineScript(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

function buildSingleHtml() {
  const indexHtmlPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error('dist/index.html이 없습니다. 먼저 vite build를 실행하세요.');
  }

  let html = fs.readFileSync(indexHtmlPath, 'utf8');

  // 1) CSS 링크 인라인
  html = html.replace(
    /<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi,
    (_match, href) => {
      const rel = href.replace(/^\//, '');
      const cssPath = path.join(DIST_DIR, rel);
      const css = fs.readFileSync(cssPath, 'utf8');
      return `<style>\n${css}\n</style>`;
    },
  );

  // 2) public/models, public/floorplans, public/thumbnails 모든 에셋 Base64 Data URI 맵 생성
  const embeddedAssets = {};
  const assetDirs = [
    path.join(PUBLIC_DIR, 'models'),
    path.join(PUBLIC_DIR, 'floorplans'),
    path.join(PUBLIC_DIR, 'thumbnails'),
  ];

  let assetCount = 0;
  for (const dir of assetDirs) {
    for (const filePath of walkFiles(dir)) {
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime) continue;
      const webPath = '/' + path.relative(PUBLIC_DIR, filePath).split(path.sep).join('/');
      const b64 = fs.readFileSync(filePath).toString('base64');
      embeddedAssets[webPath] = `data:${mime};base64,${b64}`;
      assetCount += 1;
    }
  }

  const assetScript = `<script>window.__PLANHOUSE_EMBEDDED_ASSETS__=${JSON.stringify(embeddedAssets)};</script>`;

  // 3) JS 번들 인라인 (에셋 맵 스크립트를 모듈 스크립트 직전에 주입)
  html = html.replace(
    /<script\s+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/gi,
    (_match, src) => {
      const rel = src.replace(/^\//, '');
      const jsPath = path.join(DIST_DIR, rel);
      const js = escapeInlineScript(fs.readFileSync(jsPath, 'utf8'));
      return `${assetScript}\n<script type="module">\n${js}\n</script>`;
    },
  );

  const outDist = path.join(DIST_DIR, 'PlanHouse-standalone.html');
  const outRoot = path.join(ROOT, 'PlanHouse-standalone.html');
  fs.writeFileSync(outDist, html, 'utf8');
  fs.writeFileSync(outRoot, html, 'utf8');

  const sizeMb = (Buffer.byteLength(html, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(
    `[OK] 단일 HTML 생성 완료: PlanHouse-standalone.html (${sizeMb} MB, 내장 에셋 ${assetCount}개)`,
  );
}

buildSingleHtml();
