# 장면과 HUD의 분리 및 모바일 레이아웃 상세 규격

## 1. 캔버스 vs DOM 선택 근거
re:spec 프로젝트의 모바일 마이룸은 **DOM 기반 레이아웃(CSS Grid + 절대 좌표 오버레이)**을 채택한다.

- **근거 1 (8×8 저해상도 격자)**: 총 타일 수가 64개로 고정되어 있어 Canvas 렌더링 루프를 돌릴 오버헤드 없이 순수 DOM 요소로 가볍게 렌더링할 수 있다.
- **근거 2 (네이티브 터치 & 접근성)**: 격자 칸별 터치 이벤트(`onClick`, `onPointerDown`) 및 스크린 리더 초점 제어가 용이하다.
- **근거 3 (픽셀 CSS 제어)**: 개별 가구 스프라이트에 CSS 애니메이션(`transform`, `filter`, `image-rendering`)을 독립 적용할 수 있다.
- **레이어 분리 구조**:
  - `Layer 0 (Background/Room)`: 8×8 바닥 타일 및 배치된 가구. 전체 화면 중앙 배치.
  - `Layer 1 (Game Overlay)`: 드래그 가이드, 배치 타깃 그리드 라인.
  - `Layer 2 (Persistent HUD)`: 상단 포인트/펫 바 + 하단 액션 내비게이션. `pointer-events: none` 래퍼 내 버튼만 `pointer-events: auto`.
  - `Layer 3 (Modal/Drawer Stack)`: 상점, 인벤토리, 방명록, 펫 대화창.

## 2. 플레이필드 보호 및 HUD 면적 상한
- **상단 HUD 높이**: 최대 64px (모바일 화면 높이의 약 7~8%).
- **하단 액션 바 높이**: 최대 76px (홈 인디케이터 포함 시 약 9~10%).
- **지속 HUD 총 면적**: 화면 전체 뷰포트의 25%를 절대로 넘지 않아야 한다.
- **중앙 8×8 플레이필드 보장**: 최소 360×360px 정사각형 영역을 화면 정중앙에 상시 확보하여 가구나 펫이 잘리지 않도록 한다.

## 3. 모바일 안전 영역(Safe Area) 및 엄지 영역(Thumb Zone)
```css
/* 상단 헤더 안전 영역 */
.hud-header {
  padding-top: max(12px, env(safe-area-inset-top));
  padding-left: max(16px, env(safe-area-inset-left));
  padding-right: max(16px, env(safe-area-inset-right));
}

/* 하단 내비게이션 바 안전 영역 */
.hud-tab-bar {
  padding-bottom: max(16px, env(safe-area-inset-bottom));
  padding-left: max(16px, env(safe-area-inset-left));
  padding-right: max(16px, env(safe-area-inset-right));
}
```

- **한 손 조작 엄지 영역(Thumb Zone)**:
  - 사용 빈도가 높은 '내 마이룸', '가구 상점', '인벤토리 열기' 버튼은 하단 1/3 구역(내비게이션 바)에 집중 배치한다.
  - 읽기 전용 정보(보유 포인트, 닉네임, 방 이름)는 상단에 배치한다.
- **최소 터치 타겟**:
  - 모든 조작 가능 요소(버튼, 탭, 가구 타일)는 가상 패딩을 포함해 최소 **44×44px** 이상의 터치 영역을 확보한다.

## 4. 상시 정보 vs 온디맨드 정보 판단 기준
| 정보 구분 | 표시 방식 | 트리거 / 위치 |
|---|---|---|
| 보유 포인트, 펫 기분 배지 | 상시 노출 (Persistent) | 상단 HUD 칩 |
| 오늘 실천할 목표(1건) | 상시 노출 (Persistent) | 하단 액션 바 바로 위 미니 티커 |
| 가구 카탈로그 및 구매 | 온디맨드 (On-Demand) | '가구 상점' 탭 터치 시 모달 오픈 |
| 보관 중인 가구 목록 | 온디맨드 (On-Demand) | '인벤토리' 버튼 터치 시 하단 서랍 슬라이드업 |
| 방명록 목록 및 작성 | 온디맨드 (On-Demand) | '친구 방' 탭에서 진입 |
| 펫과의 실시간 대화창 | 온디맨드 (On-Demand) | 펫 터치 시 대화 드로어 전개 |
