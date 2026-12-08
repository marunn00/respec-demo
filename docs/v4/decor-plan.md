# 꾸미기 스튜디오 v4.1 (총괄 결정)

브랜치: `v4-decor` (main = 내일 시연 안정본. 검증 후 합침). 계약: `apps/web/src/lib/contracts.ts`의 "꾸미기 스튜디오 v4.1" 블록.

## 주인 요구
- 커서(손가락)로 끌어다 옮기기.
- 방 꾸미기 · 마당 꾸미기 · 펫 꾸미기 세 갈래.
- 상점은 따로, 꾸미기 동작도 따로. 사고 → 바로 놓기까지 끊기지 않게.
- 게임 레퍼런스를 참고해 어색하지 않고 편하게. 대충 만들지 말 것. AI 티 나는 문구 금지(짧고 구체적인 해요체, 상투어·느낌표 남발 금지).

## 레퍼런스에서 가져올 것 (메커니즘만, 그림·화면은 오리지널)
- 동물의 숲 꾸미기 모드: 꾸미기에 들어가면 시점이 방 전체로 바뀌고, 아래 서랍에서 꺼내 놓고, 들고 있는 동안 격자가 보이고, 놓을 수 없으면 빨갛게. 가구를 길게 눌러 들고, 놓을 때 '쿵'.
- 심즈 건축 모드 / Unpacking: 끌기 중 회전(R / 버튼), 드롭 실패 시 원래 자리로 부드럽게 돌아감, 되돌리기·다시하기.
- Townscaper: 실패 없는 배치 느낌, 놓을 때 작은 탄성과 소리.
- 상점은 '구경 → 미리 보기 → 사기 → 바로 놓기'가 한 흐름(사면 "지금 놓을까요?" → 바로 스튜디오로 들어가 그 아이템이 손에 들린 상태).

## 핵심 흐름
1. 진입: 펫 빠른 보기·방·집 앞에서 `꾸미기` → 스튜디오(전체 화면 모드). 탭: 방 / 마당 / 펫. 처음 들어오면 한 줄 안내(끌어서 놓기, 돌리기, 넣기).
2. 방·마당: 아래(데스크톱은 옆) 서랍에 가진 아이템(남은 개수 표시, 썸네일). 서랍 아이템을 꾹 누르거나 끌면 손에 들림 → 마을/방 위로 끌어 가면 고스트가 칸에 붙음(초록/빨강) → 놓으면 착지. 서랍 위로 다시 끌어 놓으면 '넣기'. 놓인 가구는 탭=선택(떠 있는 작은 도구: 돌리기·옮기기·넣기), 끌기=옮기기. 키보드: R 돌리기, Delete 넣기, Esc 취소, Ctrl/Cmd+Z 되돌리기.
3. 저장: 변경 사항은 초안으로 쌓이고 상단에 `되돌리기 · 다시하기 · 저장`. 저장 전 나가면 "저장하지 않은 변경이 있어요" 확인. 저장은 한 번의 배치 API.
4. 펫 꾸미기: 머리·얼굴·등 슬롯, 큰 미리보기(픽셀 펫, 4방향 돌려 보기), 입혀 보기는 즉시, 저장 시 반영. 다른 펫이 쓰고 있는 아이템은 표시.
5. 상점: 별도 화면. 카테고리(방 가구 / 마당 / 벽지·바닥 / 집 외관 / 펫 옷), 오늘의 할인, 네잎 전용 칸. 아이템 상세에 큰 썸네일·크기(칸)·가격·가진 개수. 사면 토스트 + "바로 놓기".

## 소유권 (이번 작업)
| ID | 담당 | 파일 |
|---|---|---|
| fe1c | 스튜디오 UI 셸·서랍·초안 상태·되돌리기·저장·펫 꾸미기·상점 화면·진입점 | `src/components/decor/**`(신규), `src/components/shop/**`(신규), `src/components/room/**`, `src/components/yard/**`, `src/components/panels/WardrobePanel.tsx`·`ShopPanel.tsx`, `src/components/shell/SheetsHost.tsx`, `src/components/home/PetQuickActions.tsx`, `src/app/(app)/shop/**`(신규 가능) |
| fe2a | 방 안 끌기·놓기 엔진(고스트·스냅·회전·착지·되돌아가기·선택 링·앵커), 가구 썸네일 품질 | `src/scene/village/rooms.ts`, `roomArt.ts`, `src/scene/furniture3d.ts`, `itemThumbnailer.ts`, `collectionThumbnails.ts`, `packages/pixel-engine/**` |
| fe2c | 마당 끌기·놓기 엔진, VillageApi에 새 계약 구현(방은 fe2a 메서드로 위임), 카메라 프레이밍, 효과음 | `src/scene/village/VillageApi.ts`, `houses.ts`, `VillageScene.ts`, `src/scene/audio/**`, `src/components/home/VillageCanvas.tsx` |
| be2 | 배치 저장 API(방·마당 한 번에, 검증), 펫 옷 입히기 API 정리, 상점 카테고리·상세·사고 바로 놓기용 응답, 초안 검증 엔드포인트 | `prisma/**`, `src/lib/inventory.ts`, `catalog.ts`, `pets.ts`, `src/app/api/{shop,pets/[id]/room,pets/[id]/house-decor,pets/[id]/wearables,decor}/**` |

계약을 바꿔야 하면 직접 고치지 말고 총괄에게 요청. 서로 필요한 건 총괄을 통해 요청.
