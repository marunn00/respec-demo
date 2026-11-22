# 데스크톱 펫 실행 검증 및 안전 수칙 (Safety Guide)

## 1. 실행 전 안전 주의사항 (Critical Safety Rule)
> [!CAUTION]
> **실제 호스트 화면 방해 주의**:
> `apps/desktop-pet`은 실제 macOS 화면에 `alwaysOnTop: true`, `transparent: true` 속성을 가진 최상단 창을 생성합니다.
> 테스트를 장시간 켜둘 경우 사용자의 IDE 화면이나 작업 화면을 가릴 수 있으므로, **실행 검증은 반드시 백그라운드로 3~5초간 기동 후 즉시 프로세스를 정상 종료(kill)**해야 합니다.

## 2. 실행 및 로그 수집 절차
```bash
# 1. 데스크톱 펫 디렉터리 이동
cd apps/desktop-pet

# 2. 백그라운드 단기 실행 및 창 생성 로그 확인 (타임아웃 5초 설정)
npm start &
PET_PID=$!
sleep 4
kill $PET_PID 2>/dev/null || true
```

## 3. 합격 판정 기준 (Verification Checklist)
터미널 콘솔 로그에 다음 JSON 형상의 창 준비 완료 증거가 출력되면 합격으로 판정한다:

```json
[pet] window ready — {
  "size": { "width": 320, "height": 380 },
  "transparent": true,
  "frame": false,
  "hasShadow": false,
  "alwaysOnTop": true,
  "visibleOnAllWorkspaces": true,
  "backgroundColor": "#00000000"
}
```

| 검증 항목 | 합격 기준 (Pass) | 불합격 기준 (Fail) |
|---|---|---|
| **창 투명성** | `transparent: true`, `backgroundColor: "#00000000"` | 검은색이나 흰색 사각형 박스가 배경을 가림 |
| **프레임리스** | `frame: false` (타이틀 바 및 닫기 버튼 없음) | OS 기본 창 테두리가 노출됨 |
| **최상단 유지** | `alwaysOnTop: true`, `visibleOnAllWorkspaces: true` | 다른 창 클릭 시 뒤로 숨어버림 |
| **단기 종료** | 5초 이내에 프로세스가 깨끗이 종료됨 | 백그라운드 좀비 프로세스로 남아 화면을 계속 가림 |
