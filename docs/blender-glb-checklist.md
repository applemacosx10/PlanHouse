# Blender → `.glb` 내보내기 체크리스트

PlanHouse(Three.js / React Three Fiber)와 1:1 실측 치수(`1 unit = 1m`, `1mm = 0.001`)로 정확히 호환되도록 Blender 모델을 준비하는 체크리스트입니다.

---

## A. 씬 및 단위 설정 (작업 시작 전 1회)

- [ ] **Scene Properties → Units**
  - Unit System: `Metric`
  - Unit Scale: **`1.0`**
  - Length: `Millimeters` (입력 편의용 — 내부 저장은 `m`라 Three.js와 1:1 일치)
- [ ] 실측 치수 확인 (`N` 패널 → `Item` → `Dimensions` 값이 실제 제품 mm와 일치하는지 확인)

## B. 모델링 및 기준점(Origin) 정리

- [ ] **전면 방향 통일:** 모든 가구/가전의 정면(문 열리는 쪽)이 Blender 기준 **`-Y` 방향**을 향하도록 통일
  - glTF 내보내기 시 **`+Y Up`** 옵션이 켜져 있으면 Three.js에서 자연스럽게 **`+Z` 정면**으로 변환됩니다.
- [ ] **Origin(원점) 위치 통일:**
  - 바닥면 중앙 (`X=0, Y=0, Z=0`)으로 통일 (현재 앱의 충돌 박스 및 회전 중심 기준)
- [ ] **Transform 적용 (`Ctrl + A`):**
  - [ ] `Scale` 적용 (`1, 1, 1`인지 확인)
  - [ ] `Rotation` 적용 (`0, 0, 0`인지 확인)
  - *미적용 시 앱에서 충돌 박스 크기, 회전 중심, 거리 계산이 틀어집니다.*
- [ ] **노멀 방향 확인:** `Face Orientation` 오버레이를 켜서 바깥쪽 면이 모두 **파란색**(안쪽 뒤집힘 없음)인지 확인 (이상 시 Edit Mode에서 `Shift + N`)
- [ ] **불필요한 오브젝트 제거:** 카메라, 라이트, 참고용 평면도 이미지, 숨겨둔 백업 메쉬 제외

## C. 재질(Material) 및 최적화

- [ ] 모든 재질은 **`Principled BSDF`** 노드 기반 사용
- [ ] 외부 이미지 텍스처 해상도는 **1K~2K 이하**로 제한 (가구 1개당 파일 용량 1~5MB 이내 권장)
- [ ] 문짝·서랍 애니메이션 예정 시, **문짝 오브젝트를 분리**하고 원점을 **경첩 위치**에 맞춘 뒤 명확하게 네이밍 (예: `Door_Left`, `Door_Right`)
- [ ] 모디파이어(Bevel, Mirror, Solidify 등)는 내보내기 시 적용되게 두거나 미리 Apply

## D. `.glb` Export 설정 (`File → Export → glTF 2.0`)

- [ ] **Format:** `glTF Binary (.glb)`
- [ ] **Include:**
  - `Selected Objects`: ✅
  - `Cameras / Lights / Punctual Lights`: ❌
- [ ] **Transform:**
  - **`+Y Up`**: ✅
- [ ] **Data → Mesh:**
  - `Apply Modifiers`: ✅
  - `UVs`, `Normals`, `Tangents`: ✅
- [ ] **Data → Material:** `Export`
- [ ] **Compression:** 초기에는 `Draco` 끄기 권장

## E. 내보낸 직후 검증 (10초 체크)

- [ ] [glTF Viewer](https://gltf-viewer.donmccurdy.com/) 또는 Three.js Editor에 `.glb`를 드래그해 **모양, 재질, 정면 방향, 그림자** 확인
- [ ] `public/models/{furniture|appliances|rooms}/`에 배치 후 `src/data/catalog.json`의 `modelPath`와 연결
- [ ] 앱에서 로드 시 `FurnitureItem.tsx`가 자동으로 `Box3` 치수를 계산해 `sizeMm`와 **±1mm 초과 오차**가 나면 브라우저 콘솔에 경고를 출력합니다.
