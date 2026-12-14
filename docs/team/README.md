# 팀이 함께 만든 부분

re:spec 마을에는 다섯 팀원이 각자 맡아 만든 기능이 한데 들어 있습니다. 아래 표에서 누가 무엇을 만들었는지, 원래 결과물과 설계 문서가 어디 있는지 볼 수 있습니다. 2026-12-11에 네 명의 작업을 `team/integration`에서 합쳤고 12월 14일에는 `team/reading-pet`에서 독서 펫을 추가했습니다.

| 팀원 | 맡은 부분 | 원본 | 설계 문서 |
| :--- | :--- | :--- | :--- |
| **Yujin** (KYJ131) | 처음 시작하는 흐름과 마을 UI | `Yujin_ver2` 브랜치 | [yujin/CHANGES-ux-pass.md](yujin/CHANGES-ux-pass.md) |
| **marunn00** | 마감을 대신 챙기는 펫 (v5) | `marunn00/respec-demo` | [../CONTRACT-v5.md](../CONTRACT-v5.md) |
| **이수용** (LeesuY008) | 공부 펫 (여우) | `LEESUYONG` 브랜치 `study-pet/` | [suyong/공부펫_기획서_공부용.md](suyong/공부펫_기획서_공부용.md), [HANDOFF](suyong/HANDOFF.md), [제품 결정](suyong/product-decisions.md) |
| **은지** (eunji) | 운동 펫 (시바) | `eunji` 브랜치 프로토타입 | [eunji/exercise-pet/README.md](eunji/exercise-pet/README.md), [프로토타입 원본](eunji/exercise-pet/index.html) |
| **Anita909** | 독서 펫 (토끼 책콩) | [Anita909/Projects · ReSpec](https://github.com/Anita909/Projects/tree/4d9f44fa9c2a8c23f203d974856bcfb69dbc5089/ReSpec) | [기획서](anita909/기획서/독서_펫_기획.md), [기능 메모와 스프라이트](anita909/독서%20펫%20기능.md), [앱에서 확인하기](anita909/README.md) |

## 앱 어디에 있나

**Yujin**
- 온보딩: 섬 인사 그림, 달력 보는 부엉이, 마을 이름 단계, 목표 직접 정하기, 입양 뒤 튜토리얼
- 마을: 별숲 라디오, 하단 펫 카드, 화면 밖 펫 핀, 확대·축소, 집 앞 얼굴 표지판, 5단계로 자라는 마을, 광장 게시판, 생일 축하
- 1단계 알과 천사 날개 (2D·3D)
- 메뉴: 마을 하위 바(한판·도감·상점), 계정만 남은 '나' 탭, 방 옆 그 펫의 기록, 최근 7일 카드
- 코드: `components/onboarding/PixelScenes.tsx`, `components/home/{PetRadio,PetDock,PetLocator,VillageBoard,StartTutorial,PetRecords}.tsx`, `scene/village/houseSigns.ts`, `packages/pixel-engine/src/eggSprites.ts`, `styles/ux-pass.css`

**marunn00**
- LMS 캘린더·.ics·카톡·메일·사진에서 마감을 찾아 승인 카드로 보여 줌
- 마감 알림(D-3·시작·전날 밤·아침 브리핑), 시작 시각 추천, 메일 초안
- 펫끼리 바쁨/빔만 주고받는 회의 잡기 (`/meet/[token]`)
- 시간표, 캘린더 구독, 연락처, 공부 리듬, 집중 세션
- 원칙: 날짜는 코드가 계산하고, 밖으로 나가는 행동은 사람이 누름
- 들어가는 곳: 홈 마감 블록, '나' › 일정 연결
- 코드: `lib/{ingest,deadlines,meeting,timetable,contacts,connectors,calendarExport}/`, `components/{deadlines,connect,meeting}/`

**이수용**
- 공부 짝꿍 여우: 질문으로 수준을 진단하고, 단원과 핵심 개념으로 커리큘럼을 짬
- 오늘 분량, 함께 공부 타이머, 펫에게 가르치기, 10분 모드, 복귀 퀘스트
- 미니 선생님(펫이 학생, "이의 있어요"), 다시 볼 곳, 판정 출처 배지(JudgeBadge)
- 연속 기록과 벌 없이 원장으로 자람: 일용 → 이룡 → 삼룡
- 들어가는 곳: 펫 시트 › 공부 자세히, 대화방 도구
- 코드: `lib/study/{rules,ai,service,teacher}.ts`, `components/study/`, `app/api/pets/[id]/study/`

**은지**
- 하루 버튼 하나(인증하기), 3분 플랜 B, 아파서 쉬기
- 연속 '주' 기록, 2주 난이도 제안과 쉬는 기간
- 기록 사진에서 km·분 읽기 (사진은 바로 버림)
- 세 겹 안전장치: 응급 문구 고정, 사실에 없는 숫자 거부, 의도 다시 확인
- 들어가는 곳: 펫 시트 › 운동 자세히, 대화방 도구, 기록 탭
- 코드: `lib/exercise/{rules,dialogue,vision,service}.ts`, `components/exercise/`, `components/records/ExerciseWeek.tsx`, `app/api/pets/[id]/exercise/`

**Anita909**
- 안경을 쓰고 책을 안은 토끼 책콩과 서재, 읽은 쪽을 기준으로 다시 계산하는 하루 분량, 독서 알림
- 감상 요약, 책 페이지 사진, 쪽수 기록, 사진 일기와 퀴즈, 마음에 남은 문장 기억, 완독한 책을 직접 꽂는 책장
- 입양에서 ‘책 읽기’를 고르면 토끼가 먼저 나옵니다. 펫 시트의 ‘독서 자세히’, 대화방, 방의 ‘독서 기록’, 기록 탭에서 서재를 열 수 있습니다.
- 원본을 옮긴 코드는 `lib/reading/`, `components/reading/`, `app/api/pets/[id]/reading/`, `packages/pixel-engine/src/rabbitRaster.ts`에 있습니다.

## 서로 이어 둔 곳

- Yujin의 섬 인사 그림에 은지의 시바(운동), 이수용의 여우(공부), Anita909의 토끼(독서)가 주민으로 함께 섭니다.
- Yujin의 '목표 고르기'에 공부 짝꿍·같이 움직이기·책 읽기가 추천으로 나옵니다. '직접 정하기'에 공부·운동·독서 목표를 쓰면 그 펫을 먼저 권합니다.
- 공부 펫 시트 설정에 marunn00의 공부 리듬이 들어 있습니다. 공부 펫 타이머와 겹치는 집중 세션은 보상을 두 번 주지 않습니다.
- marunn00의 마감 블록은 Yujin의 마을 화면 위(휴대폰은 마감이 있을 때만)와 PC 오른쪽 패널에 함께 놓입니다.
- 공부 펫과 운동 펫은 각자 정한 성장 규칙(벌 없음)을 그대로 쓰고, 지갑과 레벨만 앱 공통 규칙으로 쌓입니다.
- 독서 펫이 알려 주는 분량과 마감 알림을 분리했습니다. 서재에 꽂은 책 색깔은 방의 3D 책장에도 반영됩니다.

## 커밋에서 찾기

- Yujin, marunn00의 커밋은 작성자가 본인으로 남아 있습니다.
- 이수용, 은지, Anita909의 코드는 앱 구조에 맞게 옮겨 담았습니다. 커밋마다 `Co-Authored-By`로 이름이 남고, 옮긴 파일 맨 위에 출처 주석이 있습니다.

```bash
git log --format='%h %an %s' --grep='KYJ131\|marunn00\|LeesuY008\|eunji\|Anita909' -i
```
