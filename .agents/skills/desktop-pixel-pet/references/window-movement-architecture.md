# 데스크톱 펫 창 아키텍처 및 자율 이동 메커니즘

## 1. 투명 프레임리스 창 생성 설정
Electron 메인 프로세스(`apps/desktop-pet/main.js`)에서 창 생성 시 다음 옵션을 엄격히 준수한다.

```javascript
const WINDOW_OPTIONS = Object.freeze({
  width: 320,
  height: 380,
  transparent: true,
  frame: false,
  hasShadow: false,        // macOS 잔상 방지 필수
  alwaysOnTop: true,       // 항상 최상단 노출
  backgroundColor: '#00000000',
  resizable: false,
});
```

macOS 전용 플랫폼 API 적용:
```javascript
if (process.platform === 'darwin') {
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setAlwaysOnTop(true, 'floating');
}
```

## 2. 창 자체 이동 방식 (메인 프로세스 타이머 제어)
펫의 자연스러운 이동은 렌더러 내부 좌표 변경이 아니라 **메인 프로세스에서 BrowserWindow의 물리적 위치(bounds)를 점진적으로 갱신**하는 방식을 취한다.

### 이유 및 분리 원칙
- **이유**: 렌더러 내부에서 이미지를 이동시키면 320×380px 창 경계를 벗어날 수 없으며, 투명 영역이 지나치게 커져 마우스 클릭 충돌 영역이 확대된다.
- **분리**:
  - 메인 프로세스: 이동 물리 루프(목표 X좌표 설정, 30~50px/sec 등속 이동, 틱당 `win.setPosition()`).
  - 렌더러: 걷기 스프라이트 루프 재생, 이동 방향(`scaleX(-1)`) 제어, 마우스 인터랙션 감지.

## 3. 화면 가장자리 및 Dock/메뉴바 경계 클램프
다중 모니터 및 macOS 작업 영역(`workArea`)을 감지하여 펫이 화면 밖이나 Dock 아래로 파묻히지 않도록 제한한다.

```javascript
function clampToWorkArea(currentBounds, targetX, targetY) {
  // 현재 창이 위치한 디스플레이의 가용 작업 영역(Dock/메뉴바 제외) 계산
  const currentPoint = { x: currentBounds.x + currentBounds.width / 2, y: currentBounds.y + currentBounds.height / 2 };
  const display = screen.getDisplayNearestPoint(currentPoint);
  const { workArea } = display;

  const minX = workArea.x;
  const maxX = workArea.x + workArea.width - currentBounds.width;
  const minY = workArea.y;
  const maxY = workArea.y + workArea.height - currentBounds.height;

  const clampedX = Math.round(Math.min(Math.max(targetX, minX), maxX));
  const clampedY = Math.round(Math.min(Math.max(targetY, minY), maxY));

  return { x: clampedX, y: clampedY };
}
```

- **바닥 안착 기준**: 펫은 주로 `maxY`(Dock 바로 윗선) 라인을 바닥면으로 인식하여 좌우로 보행한다.
- **화면 반전 트리거**: `clampedX === minX` 또는 `clampedX === maxX` 도달 시 반대 방향으로 즉시 180도 회전(`scaleX`)한다.
