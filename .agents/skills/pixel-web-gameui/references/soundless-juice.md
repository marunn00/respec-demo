# 무음 연출(Juice) 레시피 (game-feel 기반)

사운드를 사용하지 않는 로컬 모바일 웹 환경에서 시각적 반응성(피드백 펀치감)을 극대화하기 위한 프로젝트 전용 CSS 키프레임 및 파라미터 규격입니다. (상위 지침: `game-feel` 스킬)

## 1. 피드백 티어 정의
| 티어 | 대상 이벤트 | 연출 채널 | 지속 시간 |
|---|---|---|---|
| **Small** | 버튼 탭, 가구 선택 호버 | 스케일 다운 압축 (`active: scale(0.95)`) | 80ms |
| **Medium** | 가구 방 배치 완료, 회수 | 스쿼시 & 스트레치 바운스 | 200ms |
| **Large** | 퀘스트 목표 완료 (+100P 획득) | HUD 골드 플래시 + 부유 텍스트 + 카운터 팝 | 400~800ms |

## 2. 구체적 CSS 키프레임 구현 코드

### ① 포인트 획득 시 카운터 팝 (Pop Overshoot)
```css
@keyframes popOvershoot {
  0% {
    transform: scale(1.0);
  }
  40% {
    transform: scale(1.28);
    color: #f59e0b; /* 골드 하이라이트 */
  }
  75% {
    transform: scale(0.95);
  }
  100% {
    transform: scale(1.0);
    color: inherit;
  }
}

.anim-point-pop {
  animation: popOvershoot 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
```

### ② 가구 격자 배치 바운스 (Squash & Stretch)
가구가 바닥 타일에 닿는 순간 아래로 눌렸다가 원래 크기로 튀어 오르는 타격감을 부여합니다.
```css
@keyframes placeSquash {
  0% {
    transform: scale(1.18, 0.82) translateY(2px);
  }
  50% {
    transform: scale(0.92, 1.08) translateY(-3px);
  }
  100% {
    transform: scale(1.0, 1.0) translateY(0);
  }
}

.anim-furniture-land {
  animation: placeSquash 200ms cubic-bezier(0.25, 1, 0.5, 1);
}
```

### ③ 목표 달성 보상 부유 텍스트 (+100P Float Up)
```css
@keyframes floatUpReward {
  0% {
    opacity: 0;
    transform: translateY(0) scale(0.8);
  }
  20% {
    opacity: 1;
    transform: translateY(-8px) scale(1.15);
  }
  80% {
    opacity: 1;
    transform: translateY(-20px) scale(1.0);
  }
  100% {
    opacity: 0;
    transform: translateY(-28px) scale(0.9);
  }
}

.anim-float-reward {
  position: absolute;
  pointer-events: none;
  font-family: 'NeoDunggeunmo', monospace;
  font-weight: bold;
  color: #ffea6c;
  text-shadow: 1px 1px 0 #222034, -1px -1px 0 #222034, 1px -1px 0 #222034, -1px 1px 0 #222034;
  animation: floatUpReward 750ms ease-out forwards;
}
```

### ④ 화면 외곽 골드 테두리 펄스 (Screen Edge Flash)
```css
@keyframes borderGoldFlash {
  0% {
    box-shadow: inset 0 0 0 0 rgba(245, 158, 11, 0);
  }
  30% {
    box-shadow: inset 0 0 0 4px rgba(245, 158, 11, 0.85);
  }
  100% {
    box-shadow: inset 0 0 0 0 rgba(245, 158, 11, 0);
  }
}

.anim-border-flash {
  animation: borderGoldFlash 400ms ease-out;
}
```
