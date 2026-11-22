# 마우스 클릭 투과(Click-Through), 히트박스 분리 및 절전 최적화

## 1. 투명 영역 마우스 클릭 투과와 히트박스 전략
데스크톱 펫 창(320×380px)의 대부분은 투명 영역이다. 투명 영역이 사용자의 마우스 클릭을 가로채면 바탕화면 아이콘이나 다른 창을 클릭할 수 없게 된다.

### Electron 공식 해결책: `setIgnoreMouseEvents`
```javascript
// main.js: 렌더러의 IPC 신호에 따라 투과 여부 토글
ipcMain.on('pet:mouse-ignore', (_event, ignore) => {
  const win = petWindow;
  if (!win || win.isDestroyed()) return;
  // macOS에서 forward: true 옵션이 있어야 마우스 이동 이벤트가 올바르게 전파됨
  win.setIgnoreMouseEvents(ignore, { forward: true });
});
```

### 렌더러 히트박스 이벤트 리스너
```javascript
// renderer/pet.js
const interactiveElements = [el.pet, el.dialog, el.entry, el.qrModal];

interactiveElements.forEach((element) => {
  element.addEventListener('mouseenter', () => {
    ipcRenderer.send('pet:mouse-ignore', false); // 마우스 클릭 수신
  });
  element.addEventListener('mouseleave', () => {
    ipcRenderer.send('pet:mouse-ignore', true);  // 마우스 클릭 투과
  });
});
```

> [!WARNING]
> macOS 환경에서 `setIgnoreMouseEvents(true)`만 호출하고 `{ forward: true }`를 누락하면, 마우스 커서가 다시 펫 영역 위로 올라와도 `mouseenter` 이벤트가 발생하지 않아 창이 영구적으로 클릭 불능 상태에 빠질 수 있다.

## 2. 드래그와 클릭의 판별
- `DRAG_THRESHOLD = 4px`: 마우스 누름 후 이동 거리가 4px 미만이면 '클릭'으로 판정하여 대화창을 토글하고, 4px 이상 이동했을 때만 '창 드래그'로 판정한다.
- 드래그 중에는 펫 창이 디스플레이 밖으로 완전히 사라지지 않도록 `clampToDisplays()` 수식을 적용한다.

## 3. 성능 및 전력 최적화 (절전)
1. **FSM 틱 차등화**: 이동 중(`WALK`)일 때는 100ms 간격으로 위치를 갱신하고, 대기 중(`IDLE`, `REST`)일 때는 1,000ms 이상의 저빈도 틱으로 전환한다.
2. **시스템 절전/화면 잠금 감지**:
   ```javascript
   const { powerMonitor } = require('electron');
   
   powerMonitor.on('lock-screen', () => {
     // 화면 잠금 시 펫 애니메이션 및 FSM 타이머 일시 중지
     if (petWindow) petWindow.webContents.send('pet:power', 'paused');
   });
   
   powerMonitor.on('unlock-screen', () => {
     // 잠금 해제 시 복구
     if (petWindow) petWindow.webContents.send('pet:power', 'resumed');
   });
   ```
3. **창 비가시화 시 일시정지**: 창이 최소화되거나 가려졌을 때 `requestAnimationFrame`을 중단하여 불필요한 GPU/CPU 점유를 0에 수렴시킨다.
