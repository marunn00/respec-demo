# re:spec v4 시연 실행 순서 (맥북)

> 2026-12-06: 시연 서버를 v4로 교체함. v3 DB 백업은 세션 스크래치에만 있음(필요하면 git의 v3 커밋 34923bb로 되돌림).

## 0. 한 번에 켜기 (권장)

```bash
cd ~/dev/SNUdev/damagochi && scripts/demo-up.sh --rebuild   # Raon :8000 + 웹 :3000(.next-demo) + tailscale serve
```

주의: `DEV_CLOCK=1`이면 서버를 켠 뒤 **나 탭에서 시간을 한 번 골라야** 펫 생활 엔진이 움직이기 시작합니다. 시연 중에는 apps/web에서 다른 `next dev`/`next build`를 돌리지 마세요(시연은 `.next-demo` 폴더를 씀).

## 1. 켜기 (수동, 터미널 3개)

```bash
# ① Raon 로컬 AI (KRAFTON llama.cpp, 127.0.0.1:8000)
cd ~/dev/SNUdev/damagochi
RAON_LLAMA_DIR=~/dev/SNUdev/raon/llama.cpp \
RAON_GGUF=~/dev/SNUdev/raon/raon-1-nano-Q8_0_MTP.gguf scripts/raon-server.sh

# ② 웹 서버 (펫 생활 엔진 포함). Ollama(gemma4:e4b, 사진 인식)는 앱으로 켜져 있어야 함
cd ~/dev/SNUdev/damagochi/apps/web
npm run build && npx next start -H 127.0.0.1 -p 3000

# ③ 아이폰 연결 (tailnet 전용 HTTPS, 공개 아님)
/Applications/Tailscale.app/Contents/MacOS/Tailscale serve --bg 3000
```

확인: `curl -s 127.0.0.1:8000/health` → ok, `https://macbookair-1.tail0934b6.ts.net/home` → 200.

## 2. 아이폰 준비 (한 번)

1. 아이폰 Tailscale 켜기 → Safari로 `https://macbookair-1.tail0934b6.ts.net` 열기.
2. 공유 → 홈 화면에 추가 → 홈 화면 아이콘으로 실행 → 닉네임 `demo`로 이어하기.
3. 나 탭 → 알림 켜기 → 허용.

## 3. 시연 전 초기화

```bash
cd ~/dev/SNUdev/damagochi/apps/web && npx tsx prisma/seed.ts   # demo: 별이(사주) + 콩이(식단) + 구름이(날씨), 도감·선물·지난주 등불 기록 포함
# 그다음 앱 나 탭 → 시간 앞당기기 → 아침 8시 (펫들이 이 시각부터 움직임)
```

## 4. 시연 동선 v4 (나 탭 → 시간 앞당기기, 약 4분)

1. **마을 (겨울·소설)**: 눈 덮인 섬, 게·새, 집 앞 선물 상자. 아래 '별숲 일과' 3등불(기운·끼니·한마디)이 아직 꺼져 있음.
2. **아침 8시** → 별이가 먼저 연락(푸시) → 탭 → 오늘의 기운 카드 → 메시지의 '왜?' → 근거 칩·정책 배지(자율 에이전트의 이유). 기운 등불이 켜짐.
3. **구름이 날씨 체크인** → 성장(유대감) + 등불 반영. 날씨 칩 옆 '겨울 · 소설' 배지.
4. **점심 13:30** → 콩이가 먼저 "점심 뭐 먹었어?" → 사진/글로 기록 → 끼니 등불 켜짐. 콩이에게 "이번 주 점심 사진 세 번 남겨볼래" → 약속 카드 → 수락 (다음 날 이어짐, 실제 기록으로만 완료).
5. **집 앞 선물** 탭 → 받기 → 별숲 도감에 기념품. 섬의 반짝이 수집품 탭.
6. **광장 게시판** 탭 → 별숲 한판: 오늘 사주·식단·날씨 카드 + 도감 동료 → 드래프트 1장 → 4라운드 별 모으기 관전 → 결과 → 펫들이 광장에 모여 축하.
7. **펫 길게 누르기** → 오늘 계획(정직한 상태) · 마당 꾸미기(한옥 기와 스킨) · 방 가기(꾸미기: 놓을 때 쿵·먼지).
8. **기록 탭** → 이번 주 펫들과의 기록(주간 리캡 엽서).
9. (여유 있으면) 시간을 **12/7 11:53 이후**로 → 별이가 '오늘부터 대설이래' 절기 인사. 저녁 21:00 → 아무 등불도 안 켰을 때만 부드러운 한마디.
10. PC로 꺼내기 → 맥 바탕화면 펫(`npm --prefix apps/desktop run dev`), 빠른 칩(물 한 잔·오늘 기운).
11. 끝나면 나 탭 → 실제 시간.

## 5. 끄기

`tailscale serve --https=443 off`, 웹 서버·Raon 터미널 Ctrl+C.
