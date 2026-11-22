# re:spec (리스펙)

AI 갓생 펫 소셜 플랫폼 — 7일 완성 목표 동반자 펫 (Goal Pets) MVP.

사용자의 인생 목표(공부, 다이어트, 자격증 등)를 인터뷰하여 맞춤형 실천 계획을 세워주고, 세부 할 일을 달성할 때마다 포인트를 지급하여 8×8 픽셀 방을 꾸미며, macOS 바탕화면에서 함께 호흡하는 투명 데스크톱 펫 서비스입니다.

---

## 📁 프로젝트 구성 (Project Structure)

```
respecDev/
├── apps/
│   ├── web/                     # Next.js 15 + Prisma 6 + SQLite 풀스택 웹 서버
│   │   ├── src/app/             # 전체 화면 방 장면(room), HUD 오버레이, REST API
│   │   ├── src/lib/             # 목표(goals), 할 일(tasks), 계획 엔진(planning), 대화(pet-goal-chat)
│   │   ├── prisma/              # 스키마(schema.prisma), 시드(seed.ts), 마이그레이션
│   │   └── tests/               # Vitest 테스트 스위트 (216+ 테스트)
│   └── desktop-pet/             # Electron 기반 투명 프레임리스 macOS 데스크톱 펫
│       ├── fsm.js               # 결정론적 상태 머신 (IDLE, WALK, REST, CELEBRATE 등)
│       └── renderer/            # pure CSS steps() 스프라이트 애니메이션 및 미니 태스크 패널
├── openclaw-skills/             # OpenClaw 펫 연동 스킬 (선택 백엔드)
├── scripts/
│   └── demo-check.sh            # E2E 스모크 체크 자동화 스크립트 (24단계 검증)
└── docs/                        # 공통 계약, 시연 대본, 설계서 및 모델 측정 보고서
    ├── CONTRACT.md              # 최신 시스템 및 REST API 계약서
    ├── demo-script.md           # 3분 라이브 시연 대본 및 런북
    ├── planning-evaluation.md   # 계획 설계 엔진 측정 및 최적화 보고서
    └── model-comparison-goal.md # 목표 대화 모델 측정 및 지표 분석 보고서
```

---

## 🚀 주요 실행 명령어

저장소 루트에서 다음 명령어를 사용할 수 있습니다:

```bash
# 1. 데이터베이스 초기화 및 시연 시드 주입 (소요 시간: 1초)
# demo(빈 방, 0P), jisu(공부 펫+가구 배치), hyunwoo(다이어트 펫) 초기화
npm run seed

# 2. 통합 웹 서버 실행 (Next.js, 0.0.0.0:3000 바인딩)
npm run dev:web

# 3. macOS 투명 데스크톱 펫 실행 (Electron)
npm run dev:pet

# 4. E2E 데모 시나리오 스모크 체크 자동 검증 (24개 필수 단계)
npm run check
# 포트 지정 실행: npm run check -- http://localhost:3208
# 실서버 Ollama 모델 연동 검증 포함: npm run check -- --with-model

# 5. 전체 단위/통합 테스트 스위트 실행
npm test --prefix apps/web

# 6. 타입 검사, 린트 및 프로덕션 빌드 검증
cd apps/web && npx tsc --noEmit && npm run lint && npm run build
```

---

## 🌟 핵심 기능 및 비즈니스 정책

1. **연령 확인 게이트 (Age Gate)**:
   - 만 14세 미만 가입 제한 (`birthYear` 필수, 만 14세 미만 403 `under_age` 거절).
2. **목표 맞춤형 펫 인터뷰 및 계획 설계**:
   - 목표 카테고리(공부, 다이어트, 자격증, 커스텀)별 펫 입양(고양이, 강아지, 올빼미, 토끼).
   - 펫이 최대 5개의 질문을 던지며 사용자의 가용 시간과 목표를 인터뷰.
   - 템플릿 구조와 로컬 Ollama 모델(`gemma4:e4b`)의 구조화 JSON 출력을 결합하여 4주 계획 설계 (실패 시 100% 템플릿 폴백).
3. **시작 가구 정책 (Starter Furniture Policy)**:
   - 사용자가 최초로 목표 계획을 확정할 때, 보유 가구가 없는 신규 사용자에게 **책상(`desk`, 3,4)과 조명(`lamp`, 4,4)**을 무료 기본 배치 (`User.starterGranted`로 멱등성 보장).
   - 포인트 차감 없음, 50P 확정 축하 보너스 지급.
4. **할 일 실천 및 포인트 보상 (Idempotent Rewards)**:
   - 난이도별 포인트 차등 지급 (쉬움 10P, 보통 20P, 도전 30P).
   - `PointLog.taskId` 유니크 제약 기반으로 중복/동시 완료 시에도 단 1회만 지급.
5. **안전 규칙 사전 강제 (Safety First)**:
   - 위기 신호(자살/자해) 및 섭식장애 키워드는 AI 호출 전에 서버가 사전 차단하여 전문 상담 전화(109, 1577-0199, 1388) 안내 고정 문구 출력 (DB 미저장).
   - 청소년(만 14~17세)의 체중 감량 요청은 차단하고 건강 습관 목표로 유도.
6. **동반 데스크톱 펫 (Walking Desktop Pet)**:
   - macOS 작업 영역 하단을 천천히 산책하고 쉬며, 모바일에서 할 일 달성 시 점프 축하.

---

## 🎨 활용 스킬 (Skills & Craftsmanship)

- `pixel-web-gameui`: 풀스크린 8×8 픽셀 룸 씬과 오버레이 HUD 분리, 한글 픽셀 폰트, 정수 배율 스케일링.
- `desktop-pixel-pet`: 투명 프레임리스 Electron 윈도우 이동 FSM, 클릭스루 및 마우스 히트박스 제어.
- `respec-pixel-art`: 16색 공유 팔레트 기반 하드 엣지 2D 픽셀 에셋 제너레이터.
- `game-feel` & `game-ui-ux`: 사운드리스 쥬스 파티클 애니메이션, 엄지 조작 하단 액션 바.
- `test-driven-development` & `verification-before-completion`: 실패하는 테스트 선작성 후 구현 및 실측 검증.

---

## 📚 주요 문서 및 보고서 링크 (Documentation)

- [공통 계약 문서 (docs/CONTRACT.md)](docs/CONTRACT.md): 데이터 모델, 제약 사항 및 REST API 규격
- [3분 라이브 시연 대본 (docs/demo-script.md)](docs/demo-script.md): 장면별 대본, 사전 점검 명령 및 체크리스트
- [계획 설계 엔진 평가 보고서 (docs/planning-evaluation.md)](docs/planning-evaluation.md): 40개 케이스 100% JSON 유효율 달성 보고
- [목표 대화 모델 측정 보고서 (docs/model-comparison-goal.md)](docs/model-comparison-goal.md): 거짓 성공 0건, 안전 차단 100% 실측 결과
- [Goal Pets 전체 설계서 (docs/superpowers/specs/2026-11-22-goal-pets-design.md)](docs/superpowers/specs/2026-11-22-goal-pets-design.md)
- [Goal Pets 구현 계획서 (docs/superpowers/plans/2026-11-22-goal-pets.md)](docs/superpowers/plans/2026-11-22-goal-pets.md)
