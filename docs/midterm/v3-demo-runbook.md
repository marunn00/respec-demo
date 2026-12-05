# re:spec v3 시연 실행 순서 (맥북)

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
cd ~/dev/SNUdev/damagochi/apps/web && npx tsx prisma/seed.ts   # demo: 별이(사주) + 콩이(식단), 대화 비움
# 그다음 앱 나 탭 → 시간 앞당기기 → 아침 8시 (펫들이 이 시각부터 움직임)
```

## 4. 시연 동선 (나 탭 → 시간 앞당기기)

1. 새 닉네임으로 시작 → 사주 펫 입양 → 마을에 관측 오두막이 지어짐.
2. `demo` 계정: 아침 8시 → 별이가 먼저 연락(푸시) → 탭 → 오늘의 기운 카드.
3. 콩이 탭 → 행동 링 → 사진/글로 점심 기록 → 초안 → 저장 → 펫 반응.
4. 점심 13:30 → 콩이가 먼저 "점심 뭐 먹었어?" + "왜? · 이유".
5. 콩이 길게 누르기 → 오늘의 계획 → PC로 꺼내기 → 맥 바탕화면에 펫 등장(`npm --prefix apps/desktop run dev`).
6. 끝나면 나 탭 → 실제 시간.

## 5. 끄기

`tailscale serve --https=443 off`, 웹 서버·Raon 터미널 Ctrl+C.
