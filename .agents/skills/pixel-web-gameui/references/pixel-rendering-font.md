# 픽셀 렌더링, 한국어 픽셀 폰트 라이선스 및 DPR 대응 규격

## 1. 정수 배율(Integer Scaling) 원칙
- 픽셀 아트는 소수점 단위 스케일(예: 1.5x, 2.3x)로 렌더링할 경우 픽셀 두께가 왜곡되는 '픽셀 쉬어링(Pixel Shearing)'과 반투명 번짐 현상이 발생한다.
- **원칙**: 원본 타일(128×128) 및 아이콘(16×16, 24×24)은 CSS `transform: scale(2)` 또는 뷰포트 너비에 따른 고정 정수 스케일(2x, 3x, 4x)로만 렌더링한다.

## 2. 픽셀 렌더링 CSS 선언
```css
/* 모든 픽셀 스프라이트 및 게임 화면 공통 */
.pixel-art {
  image-rendering: -moz-crisp-edges;
  image-rendering: -webkit-optimize-contrast;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
```

## 3. 한국어 픽셀 폰트 라이선스 및 사용 규격 (직접 확인 완료)
추측을 배제하고 라이선스 원문과 허용 범위를 직접 확인한 권장 폰트 목록:

### ① 갈무리 (Galmuri 9, 11, 14)
- **제작자**: 이민서 (quiple)
- **라이선스**: **SIL Open Font License 1.1 (OFL-1.1)**
- **허용 범위**:
  - 개인 및 기업 상업적/비상업적 용도 무료.
  - 웹폰트 임베딩, 앱/게임 패키지 번들 배포 전면 허용.
  - 폰트 파일 자체를 단독 유료 판매하는 행위만 금지.
- **프로젝트 적용**: 기본 본문 텍스트에 `Galmuri11` 적용. `font-size: 11px; line-height: 16px;`로 정수 배율 매칭.

### ② Neo둥근모 (NeoDunggeunmo)
- **제작자**: Dalgona / DCC (DungGeunMo Creator Community)
- **라이선스**: **SIL Open Font License 1.1 (OFL-1.1)**
- **허용 범위**: 상업적/비상업적 이용, 웹 임베딩 및 게임 번들 전면 무료.
- **프로젝트 적용**: 헤더 타이틀 및 큰 숫자(`100P`, `Day 3`) 표기에 `NeoDunggeunmo` 적용.

> [!IMPORTANT]
> 타 픽셀 폰트(산돌, 폰트랩 등 유료 라이선스 폰트)는 무료 프로젝트 계약상 일체 사용을 금지하며, 위 OFL-1.1 검증 폰트만 사용한다.

## 4. 고해상도 모바일 디스플레이(DPR) 및 레터박스 대응
- **뷰포트 메타 태그**:
  ```html
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  ```
- **DPR(Device Pixel Ratio 2.0 / 3.0) 대응**:
  - 모바일 레티나 화면에서는 1px 보더가 너무 얇게 보이지 않도록 기본 픽셀 아웃라인을 2px로 고정한다.
  - `transform: translateZ(0)`를 가구 스프라이트에 적용하여 GPU 하드웨어 가속 레이어를 분리하되 부동소수점 서브픽셀 앤티에일리어싱을 방지한다.
- **화면비 및 레터박스 처리**:
  - 타깃 모바일 폭: 390px (최대 430px).
  - 태블릿 및 PC 브라우저로 접속 시 430px 초과 영역은 빈 흰색이 아닌, 다크 인디고(`#222034`) 배경 또는 미세한 도트 패턴 레터박스로 채워 게임 화면 집중도를 유지한다.
