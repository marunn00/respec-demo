# 8×8 격자 좌표계, Z-Index 가구 겹침 및 이벤트/폴링 최적화

## 1. 8×8 격자 좌표계 규격
- **좌표 범위**: x = 0~7, y = 0~7 (총 64칸, 원점 (0,0)은 좌측 상단).
- **데이터베이스 매핑**: `RoomItem` 테이블의 `x` (Int), `y` (Int), `isPlaced` (Boolean).
- **중복 배치 방지 규칙**:
  - 클라이언트 검증: `itemMap.has(`${x},${y}`)`일 경우 신규 배치 클릭 무시 또는 안내 토스트 표시.
  - 서버 검증: `POST /api/room/place` 트랜잭션에서 동일 좌표 점유 여부를 검사하여 중복 배치 차단 (HTTP 400 반환).

## 2. 가구 앞뒤 가림 Z-Index 수식
탑다운 쿼터뷰(아이소메트릭/오쏘그래픽) 2D 게임에서는 아래쪽(화면 하단)에 위치한 가구가 위쪽(화면 상단) 가구를 덮어야 자연스러운 원근감이 형성된다.

```typescript
// 8x8 타일 내 가구 z-index 계산식
function calculateFurnitureZIndex(x: number, y: number): number {
  // y축(행)이 클수록 앞줄이므로 z-index가 높아야 함
  // 동일 y축 내에서는 x축에 따른 미세 우선순위 반영
  return (y * 8) + x + 1;
}
```

- **타일 바닥 Z-Index**: `z-index: 0` (고정)
- **가구 Z-Index**: `z-index: 1 ~ 64`
- **배치 커서/하이라이트**: `z-index: 70`
- **오버레이 HUD/모달**: `z-index: 100 ~ 1000`

## 3. 3초 폴링(Polling) 리렌더링 방지 최적화
모바일 웹은 3초 주기로 `GET /api/room/[nickname]`을 호출하여 친구의 방문이나 방명록 갱신을 감지한다. 데이터 변경이 없는데도 전체 DOM이 리렌더링되면 스프라이트 깜빡임과 배터리 소모가 발생한다.

```typescript
// 얕은 비교(Shallow Comparison)를 통한 불필요 리렌더 차단
function hasRoomDataChanged(prev: RoomApiResponse, next: RoomApiResponse): boolean {
  if (prev.user.points !== next.user.points) return true;
  if (prev.placed.length !== next.placed.length) return true;
  
  // 배치된 가구의 좌표/아이템코드 변경 감지
  for (let i = 0; i < next.placed.length; i++) {
    const p = prev.placed[i];
    const n = next.placed[i];
    if (!p || p.id !== n.id || p.x !== n.x || p.y !== n.y || p.itemCode !== n.itemCode) {
      return true;
    }
  }
  
  // 방명록 최신글 ID 비교
  const prevLatest = prev.guestbook[0]?.id;
  const nextLatest = next.guestbook[0]?.id;
  return prevLatest !== nextLatest;
}
```

## 4. 접근성(A11y) 최소 기준
- **명도 대비**: 배경 대비 텍스트 명도비 **4.5:1 이상** 준수 (크림색 바닥 `#f2f0e6` 위에 잉크색 텍스트 `#222034` 사용).
- **모션 줄이기 (`prefers-reduced-motion`)**:
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
  ```
- **키보드 포커스 링**: 탭 키 탐색 시 픽셀 느낌의 2px 아웃라인(`outline: 2px solid #ef8354`) 제공.
