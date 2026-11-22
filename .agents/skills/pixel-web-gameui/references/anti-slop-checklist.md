# AI 스타일 UI(AI Slop) 방지 체크리스트 및 픽셀 대안

생성형 AI 모델이 코드를 작성할 때 무의식적으로 생성하는 뻔한 SaaS 대시보드 패턴을 방지하고, 클래식 2D 레트로 게임다운 조형미를 유지하기 위한 강제 규칙입니다.

## 1. 금지 패턴 및 대안 대조표

| 흔한 AI 생성 패턴 (절대 금지) | 왜 문제인가? | 프로젝트 전용 픽셀 대안 (반드시 적용) |
|---|---|---|
| **보라/인디고 그라디언트**<br>(`#5c6ac4`, `linear-gradient(#6366f1, #a855f7)`) | generic 웹앱/AI 템플릿의 대표적 시그니처 | 16색 한정 레트로 팔레트 중 잉크(`#222034`), 크림(`#f2f0e6`), 웜 오크(`#cf6536`) 사용 |
| **반복되는 둥근 흰색 카드**<br>(`border-radius: 12px/16px`, 흰 배경 + 소프트 그림자) | 게임 공간감을 파괴하고 행정 대시보드처럼 보임 | 2px 스텝 아웃라인을 가진 픽셀 HUD 프레임(베이지 패널 `#fdf8f0` + 2px 잉크 보더) |
| **생 이모지를 아이콘으로 남발**<br>(`🐾`, `🏠`, `🛍️`, `👥` 등) | OS마다 렌더링이 다르고 픽셀 그래픽과 이질감 발생 | `generate-pixel-assets.mjs` 기반의 16×16 / 24×24 픽셀 스프라이트 아이콘 또는 SVG 픽셀 패스 |
| **의미 없는 장식성 배지**<br>("모바일 마이룸", "✨ 추천", "Beta") | 게임 플레이와 무관한 웹사이트 껍데기 문구 | 펫의 현재 상태 티커("Lv.1 열공 중", "연속 3일 실천")로 게임적 맥락 부여 |
| **기본 시스템 산세리프 폰트**<br>(`-apple-system, BlinkMacSystemFont, Segoe UI`) | 픽셀 아트 타일과 글꼴이 따로 놂 | 검증된 OFL-1.1 한글 픽셀 폰트 `Galmuri11` 및 `NeoDunggeunmo` 전면 적용 |

## 2. 16색 프로젝트 전용 통일 팔레트
`apps/web/scripts/generate-pixel-assets.mjs`의 고정 16색과 일치시킵니다.
```css
:root {
  --px-transparent: transparent;
  --px-ink: #222034;        /* 외곽선, 짙은 텍스트 */
  --px-white: #ffffff;      /* 순백 하이라이트 */
  --px-cream: #f2f0e6;      /* 기본 바탕, 패널 베이지 */
  --px-grey: #9badb7;       /* 비활성, 보더 라인 */
  --px-wood-dark: #45283c;  /* 짙은 목재 */
  --px-wood-mid: #8a4836;   /* 중간 목재 */
  --px-oak: #cf6536;        /* 따뜻한 오크 주황 (포인트 버튼) */
  --px-honey: #e89f41;      /* 골드/허니 (포인트 카운터) */
  --px-lamp: #ffea6c;       /* 밝은 노랑 하이라이트 */
  --px-green-dark: #32533d; /* 식물/완료 짙은 초록 */
  --px-green-leaf: #5a944c; /* 실천 완료 체크 */
  --px-terracotta: #b55038; /* 강조 테라코타 */
  --px-coral: #d95763;      /* 경고/에러 코랄 레드 */
  --px-peach: #f4a69a;      /* 볼터치, 부드러운 강조 */
  --px-navy: #323e59;       /* 안경, 깊은 네이비 */
  --px-denim: #5b7faa;      /* 차분한 데님 블루 */
}
```

## 3. 픽셀 HUD 박스 프레임 스타일
부드러운 그림자 대신 2단 픽셀 음영 보더를 사용합니다.
```css
.pixel-box {
  background-color: var(--px-cream);
  border: 2px solid var(--px-ink);
  box-shadow: 
    inset -2px -2px 0 0 var(--px-grey),
    inset 2px 2px 0 0 var(--px-white),
    2px 2px 0 0 var(--px-ink);
  border-radius: 0; /* 라운딩 금지, 직각 픽셀 모서리 */
}
```
