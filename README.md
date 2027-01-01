# PlanHouse

3D 아파트 인테리어 배치 플래너 (**PlanHouse**) 프로젝트입니다.

## 바로 사용하기
- **웹에서 바로 열기 (GitHub Pages)**: https://applemacosx10.github.io/PlanHouse/
- **단일 오프라인 HTML**: [PlanHouse-standalone.html](./PlanHouse-standalone.html) (다운로드 후 브라우저에서 바로 실행)

## 소스코드 구조
- `src/`: React + TypeScript + Three.js (R3F) 앱 소스코드
- `public/`: 3D 모델(`.glb`), 썸네일, 평면도 에셋
- `scripts/`: 단일 HTML 번들러(`build-singlefile.mjs`) 및 GLB 생성 스크립트
- `blender/`: Blender 4.5 가구·가전 모델링 스크립트
- `docs/`: 프로젝트 문서

## 로컬 개발 & 빌드
GitHub Pages에서 바로 열리도록 루트 `index.html`은 단일 HTML 빌드 파일로 유지하고 있으며, Vite 개발용 원본 엔트리는 `index.vite.html`에 포함되어 있습니다.

```bash
cp index.vite.html index.html
npm install
npm run dev          # 개발 서버
npm run build:single # 단일 HTML(PlanHouse-standalone.html) 재생성
```
