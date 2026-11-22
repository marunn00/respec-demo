# 스프라이트 애니메이션 및 에셋 계약 규격

## 1. 에셋 파일명 계약 (docs/CONTRACT.md 준수)
모든 에셋은 고정 파일명으로 `apps/web/public/assets/`에 위치하며, 렌더러는 이를 직접 로드한다.

- `pet_study_idle.png`: 256×256px, 대기/숨쉬기 모션 (배경 투명)
- `pet_study_talk.png`: 256×256px, 대화/말하기 모션 (배경 투명)
- 에셋이 아직 없는 개발 환경에서는 `pet.css`의 `#pet-fallback` CSS 원형 캐릭터로 안전하게 대체한다.

## 2. 순수 CSS Steps 기반 프레임 애니메이션
Electron 렌더러에서 무거운 외부 게임 엔진(Phaser, Pixi)을 쓰지 않고, 순수 CSS의 `steps()` 타이밍 함수로 픽셀 프레임 애니메이션을 구현한다.

```css
/* 가로로 나열된 4프레임 스프라이트 시트 예시 */
.pet-sprite-walk {
  width: 64px;
  height: 64px;
  background-image: url('file:///path/to/assets/pet_study_walk_sheet.png');
  background-size: 256px 64px;
  animation: walkCycle 0.8s steps(4) infinite;
  image-rendering: pixelated;
  image-rendering: -webkit-optimize-contrast;
}

@keyframes walkCycle {
  from { background-position: 0 0; }
  to { background-position: -256px 0; }
}
```

## 3. 방향 전환 시 scaleX(-1) 재사용
- 좌측 이동과 우측 이동 에셋을 별도로 제작하지 않는다.
- 좌측으로 걸어갈 때는 `transform: scaleX(-1)`을 적용하여 원본 우측 스프라이트를 그대로 반전한다.
- **주의**: 반전 시 텍스트나 말풍선까지 뒤집히지 않도록, `scaleX`는 펫 이미지(`el.petImg`) 컨테이너에만 격리 적용한다.

## 4. 상위 스킬 연계
- `respec-pixel-art`: 16색 제한 팔레트, 1x 실루엣 가독성, 하드 엣지(안티에일리어싱 금지), 256×256 계약 해상도 준수.
