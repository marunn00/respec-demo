# re:spec v4 통합 계획 (총괄: Claude)

입력: `docs/v4/fe1-review.md`, `fe2-review.md`, `be1-review.md`, `be2-review.md` (2026-12-06).
통합 브랜치: `v4` (main은 시연 안정 버전으로 유지). 공통 계약: `apps/web/src/lib/contracts.ts` 하단 v4 블록, `types.ts` UserEventType.

## 주인 결정 (변경 금지)
- 보안(인증, 도용, 입력 검증 강화)은 뒤로 미룸. 로컬 제작 단계이므로 기능 완성도에 집중. 단, 기능을 깨는 버그(500, 복제, 상태 모순)는 고친다.
- 유료 AI 금지. LLM은 로컬 전용(Raon-1 nano → gemma4 사진 → 템플릿). 외부 배포 금지.
- 아트는 오리지널(디자이너 v4 스프라이트, 별숲 섬). 레퍼런스는 메커니즘만 참고.

## v4 핵심 루프 (네 문서의 공통 결론을 하나로)

> 현실의 작은 행동 → 펫이 스스로 챙기고 약속을 지킴 → 마을이 눈에 보이게 변함 → 내일 다시 올 이유

1. **약속하는 펫 (BE-1)**: 주인과 맺은 작은 약속(`CommitmentDto`)이 며칠에 걸쳐 이어지고, 실제 기록으로만 완료된다. 시간이 지났다고 '완료' 처리하지 않는다(`AgendaStatus`). 왜 연락했는지는 근거·정책 영수증(`DecisionReceiptDto`)으로 보여준다. 주인 단위 연락 중재로 펫 3마리가 한꺼번에 떠들지 않는다.
2. **별숲 일과 3등불 (FE-1 + BE-2)**: 기운(사주/날씨 확인)·끼니(식사/물)·한마디(펫과 대화) 중 하나만 켜도 '온기'가 이어진다. 빠진 날은 쉬어가기 이불(주 1회 충전, 최대 2)이 막아 준다. 복귀하면 벌 대신 환영(`RitualTodayDto`).
3. **하나의 성장 (BE-2)**: 사주·식단·날씨·대화·자율 활동 모두 레벨과 유대감(Bond 1–10)에 기여. 날씨 펫도 성장. 진화는 행동 근거를 남김(`PetProgressionDto`).
4. **작은 선물과 별숲 도감 (FE-1 + FE-2 + BE-2)**: 펫이 자율 활동(낚시, 텃밭, 별보기, 산책) 뒤 집 앞에 선물을 두고, 섬에는 매일 수집품이 몇 개 생긴다. 모으면 도감(생물·별자리·절기·제철 음식·기념품)이 채워지고 방 선반에 전시된다(`PetGiftDto`, `CollectionDto`).
5. **24절기와 한국 명절 (BE-2 + FE-2)**: 마을 팔레트·소품·축제·펫 인사가 실제 절기를 따른다(`SeasonDto`, `setSeason`).
6. **살아 있는 섬 (FE-2)**: 이중 조명 제거한 단일 패스 픽셀 조명, iPhone 60fps, 게·물고기·새·바람, Web Audio 합성 소리, 펫끼리 번갈아 주고받는 대사, 방이 낮에 어둡지 않게.
7. **별숲 한판 (Wave 2, P1)**: Challengers!에서 '짧은 드래프트 + 관전형 자동 진행'만 차용. 폭력 없는 형식(별 모으기/준비 경주). 오늘의 실제 데이터(오행·식단·날씨)가 카드가 된다. 하루 1회 보상.

## 소유권 (Wave 1, 동시 6명)

| ID | 담당 · 모델 | 범위 | 소유 파일 (배타) |
|---|---|---|---|
| fe1a | Antigravity Neon | 디자인 시스템 v4 토큰·CSS 정리, 태블릿 시트·인셋, 접근성(44px, 포커스), 폼(궁합 날짜, 생일), 온보딩 진행점, 밤 첫 화면, 토스트 Undo, sw 중복 알림, 3등불 HUD·선물 수령·도감 시트·절기 배지(UI) | `src/styles/**`, `src/components/shell/**`(SheetsHost 제외), `src/components/onboarding/**`, `src/app/page.tsx`, `src/components/saju/**`, `src/components/home/**`(VillageCanvas.tsx 제외), `src/components/game/**`(신규), `public/sw.js`, `src/app/manifest.ts`, `src/components/me/Profile.tsx` |
| fe1c | Antigravity Neon | 레거시 패널 퇴출: 네이티브 MealSheet·GrowthSheet, 이유 시트 v2·나 탭 자율도/조용한 시간/기억 노트, 기록 탭 3펫 통합, 꾸미기 UI | `src/components/shell/SheetsHost.tsx`, `src/components/shell/LegacyPanelSheet.tsx`, `src/components/panels/**`, `src/components/meal/**`, `src/components/growth/**`, `src/components/chat/**`, `src/components/inbox/**`, `src/components/me/**`(Profile.tsx 제외), `src/components/records/**`, `src/app/(app)/records/**`, `src/components/room/**`, `src/components/weather/**` |
| fe2a | Antigravity Neon | 펫 렌더링(단일 패스 조명, 아틀라스, 워커), 외형 동기화(genome/wearables), 펫 이동 버그, 방(낮 배경, 테마, 식단 실데이터, 툰 밴딩), 썸네일러 | `packages/pixel-engine/src/**`, `src/scene/petBillboard.ts`, `petLit.ts`, `petMotion.ts`, `src/scene/village/villagePets.ts`, `rooms.ts`, `roomArt.ts`, `src/scene/furniture3d.ts`, `src/scene/mealScene.ts`, `src/scene/village/pixelPipeline.ts`, `worldShader.ts`, `src/scene/village/itemThumbnailer.ts`(신규), `src/scene/village/petLitWorker.ts`(신규) |
| fe2c | Antigravity Neon | 살아 있는 섬: 바람·물보라·파티클, 생태계(ambientLife), 계절 팔레트·축제 소품, 선물·수집품 오브젝트, 펫끼리 대사 연출, Web Audio, 카메라 관성·엽서, VillageApi 신규 메서드 | `src/scene/village/VillageApi.ts`, `VillageScene.ts`, `terrain.ts`, `nature.ts`, `houses.ts`, `weatherFx.ts`, `sunModel.ts`, `pixelArt.ts`, `layout.ts`, `effects.ts`, `activities.ts`, `activityArt.ts`, `ambientLife.ts`·`collectibles.ts`(신규), `src/scene/audio/**`(신규), `src/components/home/VillageCanvas.tsx` |
| be1 | Codex GPT-6.1-Sol xhigh | 자율 에이전트: 정직한 완료, 약속, 결정 영수증, 기억 검색·회고 수정, 로컬 전용 라우터, 주인 단위 연락 중재, 오프라인 폴백, 펫 사회 1단계(같은 주인 펫 부탁·답례 + dialogueLine), 에너지 모순·만료 활동 수정, 에이전트용 API | `src/lib/life/**`, `src/lib/llm/**`, `src/lib/push/**`, `src/app/api/pets/[id]/{commitments,decisions,preferences,memories,life-state,agenda}/**`, `src/app/api/inbox/**`, `scripts/llm-eval.ts`, `scripts/life-eval.ts`(신규), `tests/lib/life-*`, 신규 BE-1 테스트 |
| be2 | Antigravity Hydrogen high | 게임 시스템: 스키마, 통합 성장·유대감, 3등불 리추얼·관용 스트릭, 이중 재화·스타터 복제 수정, 상점 확장, 24절기·명절, 도감·선물, KST 통일, SQLite WAL, SSE 재전송, 사진 인식 500 수정, 시드 정합 | `prisma/schema.prisma`(기존 모델 변경은 be2만), `prisma/seed.ts`, `src/lib/db.ts`, `src/lib/events.ts`, `src/app/api/events/**`, `src/lib/weather/**`, `src/lib/progression.ts`·`rituals.ts`·`collections.ts`·`gifts.ts`·`calendar/**`(신규), `src/lib/evolution.ts`, `tasks.ts`, `src/lib/life.ts`, `pets.ts`, `inventory.ts`, `catalog.ts`, `src/app/api/{rituals,collections,gifts,season,shop,wallet}/**`, `src/app/api/pets/[id]/{progression,weather-checkin,meal/recognize}/**` |

공유 규칙:
- `contracts.ts`·`types.ts`는 총괄이 관리. 바꿔야 하면 보고서에 요청(총괄이 반영).
- `schema.prisma`: be1은 **새 모델 추가만**(파일 맨 아래 `// ── BE-1 ──` 구역), 기존 모델 필드 추가가 필요하면 be2에게 요청하거나 보고서에 남김. be2는 자기 구역과 기존 모델.
- 다른 소유 파일을 꼭 고쳐야 하면 고치지 말고 보고서에 diff 제안.
- API가 아직 없으면 FE는 계약 타입대로 목업 어댑터(`src/lib/v4mock.ts` 등 자기 소유 경로)로 개발하고 실제 API 연결 지점을 표시.

## Wave 2 (Wave 1 통합 후)
별숲 한판(카드 엔진 be2 + 관전 무대 fe2c + 시트 fe1a), 마당·집 외관 꾸미기, Mac 데스크톱 펫 Sea-Glass 통합, 공동 계획 장면(펫 사회 2단계), 7일 replay 평가, 전체 QA.
