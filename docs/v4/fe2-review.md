# re:spec v4 — FE-2 마을·방 비주얼, 픽셀 렌더링 및 게임 필 리뷰 & 제안서

작성: FE-2 (Village/Room Visuals, Pixel Rendering & Game Feel Lead) · 기준: `34923bb` (`YeByeol/v4-fe2`)  
검증 환경: 격리 워크트리(`fe2.db`, `DEV_CLOCK=1`), `next dev :3602`, `agent-browser` 390×844@2x & 1280×800@2x, `vitest tests/scene` 11파일 80/80 통과  
스크린샷 경로: `/private/tmp/claude-501/-Users-jeon-yebyeol-dev-SNUdev-damagochi/7ef4dc4a-81ca-4223-88d1-017af04fb7d7/scratchpad/v4/fe2/` (`01`~`13`)

---

## 1. 현황 진단

### 1.1 유지·발전시킬 자산 (강점)
1. **t3ssel8r 스타일 3D 픽셀 파이프라인 (`apps/web/src/scene/village/pixelPipeline.ts`)**: `32 RT px/tile` 직교 저해상도 RT, `snapToTexelGrid` 카메라 스냅+서브픽셀 블릿 보정(`:45-64, :253-302`), 깊이 기반 1px 실루엣 아웃라인·크리즈 하이라이트(`:156-204`)로 픽셀 크롤을 제거했다. 데스크톱 전체 뷰(`05b-village-day-wide.png`)에서 섬 지형, 다리, 관측소, 텃밭, 기상 관측소의 픽셀 결속력이 높다.
2. **디자이너 v4 64×64 리트(Lit) 2D 스프라이트 (`packages/pixel-engine/src/lit/*`, `apps/web/src/scene/petLit.ts`, `petBillboard.ts`)**: 원본 아트를 보존한 채 거리장 노멀(`heightNormal.ts`), 4단계 색조 이동 램프(`ramps.ts`), 선택적 아웃라인(`selout.ts`), 2×2 Bayer 디더링 및 근접 랜턴 림라이트(`petBillboard.ts:438-478`)를 구현했다.
3. **연속 태양광·실시간 날씨 싱크 (`sunModel.ts`, `weatherState.ts`, `VillageScene.ts`, `weatherFx.ts`, `houses.ts`)**: 일출·일몰 연속 고도/골든아워(`VillageScene.ts:174-201`), GPU 인스턴싱 비·눈·물보라(`weatherFx.ts`), 구름 그림자·노면 젖음·적설(`worldShader.ts:146-176`), 풍속 연동 풍속계·풍향계·바람자루(`houses.ts:411-460`)가 동작한다.
4. **16종 생활 활동 골격 (`activities.ts`, `activityArt.ts`)**: `ActivityActor` 추상화를 통해 낚시·요리·별 관측 등 소품·말풍선 연출이 분리돼 있다.

### 1.2 약점 및 결함 (영향도 순, 코드 & 실기 스크린샷 근거)

| 등급 | 결함 | 코드 근거 (`file:line`) | 실기 관찰 (`스크린샷`) |
|---|---|---|---|
| **P0-1** | **3D 월드 착용품·트레잇·팔레트 전면 누락** | `contracts.ts:64-81`(`VillagePetInput`에 `wearables`/`paletteId`/`traits` 부재), `villagePets.ts:23-32, :245`, `rooms.ts:279, :981, :1045`(`null`/`"default"` 하드코딩) | 2D 아바타와 달리 3D 마을·방에서는 모자·망토·희귀 팔레트가 전혀 반영되지 않음(`01`, `03`, `05`). 수집·꾸미기 보상 루프 단절 |
| **P0-2** | **2D 리트 스프라이트 이중 조명 & iPhone 60fps 병목** | `petBillboard.ts:373-383, :464, :484`(`MeshStandardMaterial` PBR 직사광·반구광·그림자가 램프 LUT 음영된 `vgCol`에 재승산 → `LIT_FILL=0.45`, `emissiveIntensity` 핵 의존); `petLit.ts:142`(48프레임 동기 EDT/노멀 생성); `petBillboard.ts:886-903`(프레임 전환마다 `putImageData`+3회 `texSubImage2D`); `:828-832, :1221, :1240`(매 프레임 `Vector3` 할당·`updateMatrixWorld(true)` 강제); `ActionRing.tsx:104`(`rAF` 내 `getBoundingClientRect()` 리플로우); `VillageScene.ts:282`(2048px 섀도맵 과다) | headless Chromium(Mac GPU)은 `/dev/village` 60fps이나, iPhone Safari 환경에선 프레임 교체·다중 펫 시 스터터링·발열 리스크가 큼 |
| **P0-3** | **펫 방 시각적 단절·테마 불일치·식단 미연동** | ① `catalog.ts:439` 날씨 스타터 `"theme_rooftop"` vs `rooms.ts:75` `NATIVE_THEME.weather=["theme_observatory"]` 불일치 → `paintSkyWall()`(`roomArt.ts:88`) 미노출.<br>② `rooms.ts:1020` 낮에도 `scene.background="#1a1f2e"` 암흑 고정.<br>③ `rooms.ts:348-354`, `furniture3d.ts:34-44` 툰 밴딩 미적용, `rooms.ts:1015` 4단계 이산 `period`, `:1034` `lampLight` 중앙 `(0,2.4,0.5)` 고정.<br>④ `seed.ts:122` 콩이 방이 `"theme_study"`로 시드됨; `rooms.ts:999-1000` `["밥","국","반찬"]` 하드코딩, `mealScene.setWaterGauge` 미호출 | `03-app-room-saju-day.png`: 낮 창밖은 파란 하늘인데 주변 배경은 짙은 남색, 투영기 별이 낮에도 벽에 거대 흰 얼룩 형성.<br>`04-app-room-meal-decor.png`: 식단 방 바닥이 서재 원목으로 출력.<br>`11-room-meal-rain.png`: 낮 비에도 암흑 배경 + 펫이 찻상을 가림.<br>`12-room-weather-snow.png`: `/dev/village`의 하늘 벽지가 실제 앱에서는 `theme_rooftop`으로 덮여 사라짐 |
| **P1-1** | **세계 밀도·날씨 물리·파티클 스케일 결함** | `VillageApi.ts:991`(`uWind=1` 고정 → 실풍속 무시); `weatherFx.ts:87`(물보라 `y=0.02` 고정); `nature.ts:200`(반딧불 `size:7`), `houses.ts:547`(분수 `size:4`), `rooms.ts:637`(별 `size:7`)의 `PointsMaterial(sizeAttenuation:false)`; `effects.ts:23`(`drop`이 음표 `note` 오사용); `houses.ts:226-233`(관측소 스피너 `patchWorldMaterial` 누락); `VillageApi.ts:1017`(`sun.glow` 참조 → 낮 폭풍 램프 림 누락) | `08-village-rain.png`: 물보라 링이 강물(`y=-0.3`) 위 허공과 나무 위에 부양.<br>`09-village-snow.png`: 모래사장(`sand`)까지 균일 백색화.<br>`02`/`07-village-night.png`, `10-room-saju-night.png`: 반딧불·별이 거대 사각 픽셀 덩어리로 뭉개짐.<br>`05b`: 원해까지 흰 점 글린트 산포. 새·물고기·게·계절·축제 전무 |
| **P1-2** | **펫 이동·충돌·감정/관계·모션 주스 결함** | `villagePets.ts:216-225`(`slotOffset` walkable 미검사), `petBillboard.ts:1057-1074`(빈 `VILLAGE_BOUNDS.blockedTiles` 참조), `villagePets.ts:160`(`actors`에 실내 펫 포함), `activities.ts:322`(`stroll` 장애물 무시 사각형 산책), `villagePets.ts:313, :321`(`zzz.visible` 덮어쓰기), `petBillboard.ts:1163, :1207`(`scriptNod`/`sx,sy` 죽은 코드), `petLit.ts:120`(3/4 대각선 `uLit=0`, 2/14종만 지원) | `02-app-home-night.png`: 콩이·별이 게시판 앞 겹침.<br>`01-app-home-day.png`: 실내 식사 말풍선이 굴뚝 연기 위에 겹치고, 좌상단 생각 말풍선(`먹자`) 화면 잘림(`06`, `07`, `09`).<br>`08-village-rain.png`: 우산(18×14px)이 펫 귀 뒤에 가려짐.<br>모바일 초기 뷰(`01`)에서 사주·기상 집이 좌우로 잘림 |
| **P1-3** | **꾸미기·카메라·사운드 마찰** | `contracts.ts:125`(`setHouseDecor` 미구현); `DecorEditor.tsx:358, :376, :384`(단색 스와치); `:148-159`(`moving` 중 기존 가구 탭 시 선택 전환); `VillageApi.ts:873`(방 펫 탭이 좁은 3D 레이캐스트); `:822-830`(팬 관성 없음); Web Audio 0% | `04-app-room-meal-decor.png`: 단색 스와치로 가구 식별 불가, 배치 스쿼시·먼지·음향 전무. `HomeHeader`(`01`, `02`) 텍스트와 배경 나무 겹침 |
| **P2** | **레거시 및 복셀 실험 코드 병존** | `DioramaEngine.ts`(1,927줄), `villageEngineStub.ts`, `PetVoxelActor.ts`(614줄) | `13-pets3d-voxel-vs-sprite.png`: 복셀 모델의 대각선 눈·귀 계단 깨짐 확인. 2D 리트 스프라이트 일원화 필요 |

---

## 2. 레퍼런스 연구

| 레퍼런스 & 출처 | 핵심 메커니즘 & 작동 원리 | re:spec v4 고유 해석 |
|---|---|---|
| **Eastward** (Pixpil *Maoi* 엔진 인터뷰) & **Sea of Stars** (Sabotage Studio 파이프라인) | 3D 좌표계 속 2D 스프라이트에 노멀맵·멀티 포인트라이트·동적 그림자·수면 굴절을 입혀 평면 픽셀에 입체 광원을 부여한다. | PBR 이중 조명을 제거한 **단일 패스 Unlit Hue-Shift Ramp 셰이더**로 원색을 유지하며 태양+최대 4개 램프광을 4단 색조 램프로 합성하고, 밤 수면에 픽셀 반사를 추가한다. |
| **Octopath Traveler** (HD-2D 인터뷰), **A Short Hike** (GDC 2020), **t3ssel8r** | 저해상도 RT + 최근접 정수 스케일링, 텍셀 스냅으로 픽셀 크롤을 없애고, Depth/Normal 분리 아웃라인(풀/파티클 제외)과 제한된 빛줄기로 미니어처 디오라마 룩을 만든다. | 기존 `PixelPipeline`을 방·가구(`furniture3d`)까지 일관 적용하고, 방 외곽 void를 시간대·날씨 연동 대기 그라데이션과 외벽 처마로 감싼다. |
| **Townscaper** (Oskar Stålberg, Konsoll/SGC) & **Unpacking** (Jeff van Dyck, GDC *The Fun Behind the Foley*) | 실패 없는 배치, 탄성 팝 애니메이션, 인접 문맥 자동 소품, 펜타토닉 피치 상승 '퐁'과 14,000+ 재질별 폴리가 순수한 촉각 만족을 만든다. | 배치 착지 스쿼시+먼지 퍼프+Web Audio 재질별 폴리(나무·도자기·천)와 **문맥 자동 소품**(책상+스탠드 인접 시 메모·머그)을 생성한다. |
| **Animal Crossing: New Horizons** (CEDEC) & **Stardew Valley** | 실시간 시계, 계절 팔레트, 섬 생태계, 월드 전시형 수집품이 매일 접속할 동기를 만든다. | **한국 24절기(입춘·장마·추석·동지)** 팔레트·축제를 구현하고, 사주·식단·날씨 성취가 섬의 랜드마크와 수집품으로 자라난다. |
| **Neko Atsume** & **Spiritfarer** | 부재 중 남긴 흔적 발견, 수치 페널티 없는 회귀, 따뜻한 교감 모션으로 안심감을 준다. | 미접속 중 펫이 마당·광장에 남긴 **비동기 흔적**(클로버·수확 바구니·깃털)을 월드에서 발견해 수거한다. |
| **Challengers!** (Krenner & Slawitscheck, 2022) | 7라운드 1v1 오토 깃발 뺏기, 기발한 카드 시너지와 짧은 관전 리듬이 핵심 재미다. | 목표 활동으로 모은 사주·식단·날씨 카드 6장으로 광장 중앙에서 **30초 픽셀 깃발 뺏기 오토 쇼**를 관전한다. |

---

## 3. 제안 (P0 / P1 / P2)

### [P0-1] 픽셀 렌더링·조명 통합 & iPhone 60fps 파이프라인 (`Effort: M`, `Priority: P0`)
- **사용자 경험**: 낮에도 어두운 우주 배경 없이 창밖 햇살과 어우러진 포근한 방이 열리고, 날씨 펫의 하늘 벽지가 정상 노출된다. iPhone Safari에서도 줌·팬·전환이 60fps로 매끄럽다.
- **재미/유용성**: 펫·건물·방의 명도·채도 톤을 통합해 "한 폭의 살아 있는 픽셀 일러스트" 완성도를 확보한다.
- **구현 스케치**:
  1. `petBillboard.ts`: `MeshStandardMaterial` 이중 조명을 폐기하고 **단일 패스 Unlit `ShaderMaterial`**(`uSunColor`, `uSunDir`, `uAmbient`, `uLights[4]`)로 교체해 `tRamp` 4단 색조를 직접 출력(밤 `uMinStep=1`).
  2. **iOS 병목 제거**: 펫 1마리당 **512×512 GPU 아틀라스 1장(`rgba`, `normal+kind`, `selout+palIdx`)**으로 패킹해 프레임 교체 시 `texSubImage2D` 0회(UV 오프셋만 변경). `petLit` EDT/노멀 생성은 Web Worker(`petLitWorker.ts`)로 이관. `_tmpV` 재사용으로 GC 제거, `ActionRing.tsx:104` `ResizeObserver` 캐싱, `VillageScene.ts:282` 섀도맵 1024px 하향.
  3. **방(Room) 통합**: `rooms.ts:75` `NATIVE_THEME.weather`에 `"theme_rooftop"` 포함(또는 전용 스타터 분리), `rooms.ts:1020` 배경색을 낮(`#d7ebf2`)·노을(`#3a2b42`)·밤(`#0b0f1e`) 연속 보간. `rooms.ts`/`furniture3d.ts`에 `worldShader` 3단 툰 밴딩 적용, `lampLight`를 배치된 조명 `lamps`(최대 4개) 실좌표로 연동. `seed.ts:122` 콩이 방 테마 `"theme_cozy_loft"` 정합화.

### [P0-2] 펫 외형 완전 동기화 & 8방향·모션 주스·충돌 수정 (`Effort: M`, `Priority: P0`)
- **사용자 경험**: 착용한 모자·안경·망토, 진화 트레잇, 희귀 팔레트가 3D 마을·방에 즉시 반영된다. 밥 먹을 때 고개를 끄덕이고, 장애물을 피해 걸으며, 방에서도 쉽게 탭된다.
- **재미/유용성**: 2D 아바타와 3D 캐릭터의 괴리를 없애 수집·착용 보상의 핵심 루프를 완성한다.
- **구현 스케치**:
  1. `contracts.ts:64` `VillagePetInput`에 `genome?: { paletteId, rarity, traits }`, `wearables?: PetWearables` 추가 → `villagePets.ts:245`, `rooms.ts:279` 하드코딩 제거.
  2. `petBillboard.ts:1162, :1207` 죽은 `scriptNod`/`sx,sy`를 `uDeform`(`squash`/`wobY`) 셰이더로 연결해 식사 끄덕임·착지 바운스 복구. `pixel-engine` 14종 3/4 대각선 + `petLit.ts:120` 대각선 노멀맵 확장 후 `facings8: true` 기본 활성화.
  3. **버그 일괄 수정**: `villagePets.ts:216` `slotOffset` `isWalkable` 검증, `petBillboard.ts:1057` 분리력에 `layout.blocked` 전달, `villagePets.ts:160` `actors`에서 `inside` 펫 제외, `activities.ts:322` `stroll` A* 경로화, `villagePets.ts:321` `zzz.visible` 조건(`sleep && !activity && !inside`) 수정. 우산 `26×20px` 확대, 방 펫 탭을 마을과 같은 `pickPet` 34px 판정으로 통일, 생각 말풍선 화면 경계 클램핑.

### [P0-3] 살아 숨 쉬는 별숲 섬 — 생태계·날씨 물리·제로에셋 오디오 (`Effort: M`, `Priority: P0`)
- **사용자 경험**: 바람이 세면 풀·나무·풍속계·연기가 함께 흔들리고, 지형 높이 위에서 물보라가 튄다. 해변 아기 게·강 물고기·참새·갈매기·낙엽과 함께, 종별 펫 음절 뾱뾱이·재질 폴리·빗소리/파도 앰비언스가 섬을 채운다.
- **재미/유용성**: 켜두고 구경만 해도 치유되는 살아 있는 생태계를 만들고, 무음의 정적감을 해소한다.
- **구현 스케치**:
  1. `VillageApi.ts:991` `uWind`에 `weather.mix.wind` 반영, `:1017` `lampLevel`을 `WorldPalette.glow`로 교정. `weatherFx.ts`에 `24×24` 지형 높이 텍스처를 바인딩해 실제 수면/지면 높이에 물보라 출력. `nature.ts:200`, `houses.ts:547`, `rooms.ts:637` `PointsMaterial`을 1~2 RT px 빌보드 쿼드로 교체. `effects.ts:23` 물방울 아이콘 분리, `houses.ts:226` 스피너 툰 셰이더 적용, `terrain.ts` `glint` 연안 한정.
  2. `src/scene/village/ambientLife.ts`: 인스턴싱 16×16 픽셀 생물군(게·물고기·새·꽃잎/낙엽) 추가.
  3. `src/scene/audio/CozyAudio.ts`: 외부 오디오 파일 없이 Web Audio API로 종별 펫 보이스 톤, 펜타토닉 UI/배치 퐁, 재질별 폴리, 핑크노이즈 빗소리/파도 앰비언스 합성(음소거 토글·최초 제스처 언락 준수).

### [P0-4] 펫 일상·관계·목표 연동 시각화 (`Effort: M`, `Priority: P0`)
- **사용자 경험**: 펫끼리 만나면 번갈아 표정과 한 줄 대사를 주고받고(`chat_friend`), 식단 기록 시 방 찻상에 **실제 먹은 음식 도트**(24종)와 물 게이지가 표시된다. 사주 기운 확인 시 천체 수정구가 오늘의 오행 빛으로 빛난다.
- **재미/유용성**: AI 에이전트와 목표 기록이 텍스트가 아닌 "눈앞의 펫 행동"으로 보답받는다.
- **구현 스케치**: `activities.ts` 핑퐁 시퀀스(`pairSeq`), `rooms.ts:999` 하드코딩 제거 후 `meal_logged.foods`·`waterTotalMl/GoalMl`을 `mealScene.ts`에 직결. 오행 팔레트 수정구 조명, 부재 중 마당 흔적 오브젝트(`Neko Atsume`식), 실내 활동 시 굴뚝 겹침을 피한 정원/창가 액자 이모트 배치.

### [P1-1] 한국 24절기·4계절 팔레트 & 마을 축제 (`Effort: M`, `Priority: P1`)
- **사용자 경험**: 봄 벚꽃·여름 수국·가을 단풍/추석 소원연등·겨울 눈사람으로 섬이 계절마다 갈아입는다. 눈이 와도 해변 모래는 설원과 구분된다.
- **재미/유용성**: 1년 내내 변하는 한국형 계절감으로 장기 리텐션을 높인다.
- **구현 스케치**: `sunModel.ts` KST 날짜→계절/절기/축제 계산, `worldShader.ts` `uSeasonTint` 및 `sand` 적설 가중치 0.35 제한(`09-village-snow.png` 해결), `pixelArt.ts` 계절 나무 아틀라스, `houses.ts` 축제 광장 프롭 토글.

### [P1-2] 촉각적 방·마당·집 외관 꾸미기 리워크 (`Effort: M`, `Priority: P1`)
- **사용자 경험**: 서랍에서 실제 3D 픽셀 가구 아이콘을 보고 고르며, 배치 시 착지 스쿼시·먼지·재질 소리가 난다. 집 지붕·문 스킨과 집 앞 마당(3×2) 야외 가구도 꾸민다.
- **재미/유용성**: `contracts.ts:125` `setHouseDecor`를 완성하고 단색 스와치(`04`) 답답함을 해소한다.
- **구현 스케치**: `itemThumbnailer.ts`(64×64 오프스크린 RT 썸네일 캐시), `houses.ts` + `VillageApi.ts` `setHouseDecor` 구현, `DecorEditor.tsx:148-159` `moving` 충돌 오류 수정, `rooms.ts` 배치 스프링·먼지 `Bursts`·문맥 소품 자동 추가(`Townscaper`식).

### [P1-3] 월드 배치 수집품 & 발견·전시 루프 (`Effort: S/M`, `Priority: P1`)
- **사용자 경험**: 매일 해변·숲에 별조개·네잎클로버·오행 조약돌 등 2~3개가 스폰되고, 산책 중인 펫이 `✦`로 알려준다. 수거 시 방 선반에 3D로 전시된다.
- **재미/유용성**: 섬을 줌인해 둘러보고 산책 펫을 따라가는 탐색 재미를 만든다.
- **구현 스케치**: `collectibles.ts` 빌보드 스폰·`pickPet` 연계 탭 판정, `rooms.ts` 알코브 선반 최근 3점 3D 전시.

### [P1-4] 「별빛 광장 기운 한판」 — *Challengers!* 1v1 오토 깃발 뺏기 무대 (`Effort: L`, `Priority: P1`)
- **사용자 경험**: 목표 활동으로 모은 사주·식단·날씨 카드 6장 덱으로 광장 중앙에서 다른 펫 팀과 30초 1v1 오토 깃발 뺏기 쇼를 관전한다. 역전 순간 45ms 히트스톱과 트라우마 쉐이크가 터진다.
- **재미/유용성**: 목표 루틴이 카드 덱 빌딩과 가벼운 미니게임 경쟁으로 이어진다.
- **구현 스케치**: BE-2의 결정론적 매치 로그를 재생하는 `clashStage.ts` 구현(`game-feel` 티어 기반 카메라 트라우마 쉐이크·히트스톱·스파크 파티클·관중 펫 응원 모션).

### [P2-1] 카메라 터치감 & 별숲 엽서 포토 모드 (`Effort: S`, `Priority: P2`)
- **사용자 경험**: 부드러운 팬 관성, 경계 탄성, 더블탭 줌, 픽셀 프레임 엽서 캡처(`capturePostcard()`).
- **구현 스케치**: `VillageApi.ts:785-830` 관성·탄성 감쇠 + `PixelPipeline` 캔버스 PNG 합성.

### [P2-2] 2D 리트 스프라이트 일원화 & 레거시 정리 (`Effort: S`, `Priority: P2`)
- **사용자 경험**: 모든 화면의 펫 렌더링 일관성 확보(`13-pets3d-voxel-vs-sprite.png` 대각선 복셀 깨짐 배제).
- **구현 스케치**: `DioramaEngine.ts`/`villageEngineStub.ts` 아카이브, `PetVoxelActor.ts`는 `/dev/pets3d` 실험실 전용 격리.

---

## 4. 다른 팀에게 (인터페이스 & 계약 제안)

### To BE-2 (백엔드·API·데이터)
- **`contracts.ts` 확장**: `VillagePetInput`에 `genome?: Pick<PetGenome, "paletteId" | "rarity" | "traits">`, `wearables?: PetWearables`, `friendshipMap?: Record<number, number>` 추가; `PetActivityDto`에 `dialogueLine?: string | null`, `pairSeq?: number` 추가.
- **신규 엔드포인트**:
  - `GET /api/village/state?nickname=` → `{ season, solarTerm, festivalId, collectibles[], traces[] }`
  - `POST /api/village/collect` `{ nickname, collectibleId }` → 포인트/도감 적립
  - `PATCH /api/pets/[id]/house-decor` `{ nickname, skinId, yard[] }` (`setHouseDecor` 영속화)
  - `GET /api/clash/deck`, `POST /api/clash/match` → *Challengers!* 오토배틀 결정론적 라운드 로그
- **기존 SSE 보강**: `meal_logged`에 `foods: string[]`, `waterTotalMl`, `waterGoalMl` 포함; `life-state`에 오늘 사주 `dominantElement` 포함.

### To BE-1 (자율 에이전트 AI)
- **관계형 핑퐁 대사**: `chat_friend` / `visit_friend` 실행 시 2~3턴 짧은 핑퐁 대사(`≤20자`, 반말, 이모지 금지) 생성 연동.
- **탐색·마당 자율성**: 월드 수집품 발견(`discover_collectible`), 비동기 흔적 남기기, 가구/날씨/절기를 언급하는 `thought` 및 마당 꾸미기 제안 연동.

### To FE-1 (UX/UI·HUD·디자인)
- **오프스크린 3D 썸네일러**: FE-2가 `VillageEngineApi.renderItemThumbnail(itemId)` 제공 시 `DecorEditor.tsx:358`·`ShopPanel`의 단색 스와치 교체.
- **HUD·꾸미기 협력**: `HomeHeader`에 반투명 필 백드롭 적용해 나무/말풍선 겹침(`01`) 해소, 모바일 초기 프레이밍 조율, `DecorEditor.tsx:148-159` `moving` 탭 버그 수정 + 마당/집 스킨 탭 + 오디오 음소거/`reduce-shake`/`reduce-flash` 토글 + 엽서·기운 한판 HUD 연결.

---

## 5. 다음 단계 구현 계획 (Phase 2 병렬 작업 분담)

| 트랙 | 담당 범위 | 소유 파일 (충돌 방지) | 선행 의존성 |
|---|---|---|---|
| **Track A** | 단일 패스 Unlit 리트 셰이더, 512 아틀라스, Web Worker 빌드, 섀도맵 1024, 방 툰 밴딩·낮 배경색 | `apps/web/src/scene/village/pixelPipeline.ts`, `worldShader.ts`, `petLitWorker.ts`(신규), `apps/web/src/scene/petLit.ts` | 없음 |
| **Track B** | 외형 동기화, 14종 3/4 대각선+노멀맵, `scriptNod`/스쿼시 복구, `Vector3` 풀링, 분리력/슬롯/`zzz` 수정 | `packages/pixel-engine/src/**`, `apps/web/src/scene/petBillboard.ts`, `petMotion.ts`, `apps/web/src/scene/village/villagePets.ts` | Track A 셰이더 스펙 |
| **Track C** | 풍속 `uWind`, 높이맵 물보라, 빌보드 파티클, `ambientLife.ts`, 24절기 팔레트·축제, `setHouseDecor` 외관/마당 | `apps/web/src/scene/village/VillageScene.ts`, `terrain.ts`, `nature.ts`, `houses.ts`, `weatherFx.ts`, `sunModel.ts`, `pixelArt.ts`, `ambientLife.ts`(신규), `layout.ts` | 없음 |
| **Track D** | 날씨 방 `NATIVE_THEME`, 4포인트라이트, `mealScene` 실데이터 연동, 오행 수정구, 착지 주스·문맥 소품, `itemThumbnailer.ts` | `apps/web/src/scene/village/rooms.ts`, `roomArt.ts`, `apps/web/src/scene/furniture3d.ts`, `apps/web/src/scene/mealScene.ts`, `apps/web/src/scene/village/itemThumbnailer.ts`(신규) | Track A (`worldShader`) |
| **Track E** | 핑퐁 관계, 마당 흔적, `collectibles.ts`, `clashStage.ts`, `CozyAudio.ts`, 트라우마 쉐이크/히트스톱 | `apps/web/src/scene/village/activities.ts`, `activityArt.ts`, `effects.ts`, `collectibles.ts`(신규), `clashStage.ts`(신규), `apps/web/src/scene/audio/CozyAudio.ts`(신규) | BE-2 계약 확정 |
| **Track F** | `VillageApi` 신규 API 연결, 팬 관성·더블탭 줌, 방 34px 히트테스트, 엽서 캡처, 레거시 격리 | `apps/web/src/scene/village/VillageApi.ts`, `apps/web/src/lib/contracts.ts`(공동), `apps/web/src/components/home/VillageCanvas.tsx` (FE-1과 `ActionRing.tsx`/`worldInsets.ts` 공조) | Track A~E 완료 |

**구현 순서 & 검증 게이트**:
1. **Wave 1**: `contracts.ts` 확장 합의 → Track A, B, C 병렬 구현.
2. **Wave 2**: Track D, E 구현 + `tests/scene` 신규 테스트 추가.
3. **Wave 3**: Track F 통합 → `vitest run tests/scene` 전수 통과 + `390×844` 모바일 낮/노을/밤/비/눈/방/꾸미기/기운 한판 스크린샷 회귀 검증 + 실기 iPhone Safari 프로파일링(목표 60fps, 프레임당 텍스처 업로드 0회).

---

### 참고 출처
- Adam Robinson-Yu, *Crafting A Tiny Open World: A Short Hike* (GDC 2020 Postmortem)
- Pixpil, *Eastward* 개발자 인터뷰 (Maoi Engine 2D/3D 하이브리드 라이팅 및 노멀맵)
- Sabotage Studio, *Sea of Stars* 커스텀 2D 동적 조명·그림자·수면 굴절 파이프라인 소개
- Square Enix & Acquire, *Octopath Traveler* 개발진 인터뷰 (HD-2D 디오라마)
- t3ssel8r, *3D Pixel Art Rendering Pipeline* (저해상도 RT, 서브픽셀 스냅, Depth/Normal 아웃라인)
- Oskar Stålberg, *Townscaper* 포스트모템 (Konsoll / Sweden Game Conference)
- Jeff van Dyck, *'Unpacking': The Fun Behind the Foley* (GDC)
- Nintendo, *Animal Crossing: New Horizons* CEDEC 기술 세션 (실루엣·주민 루틴)
- Johannes Krenner & Markus Slawitscheck, *Challengers!* (2022) 게임 디자인 및 오토배틀 구조
