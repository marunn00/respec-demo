(function () {
  "use strict";

  var TOTAL_SLIDES = 11;
  var currentSlide = 1;
  var stage = null;

  var canvas = document.getElementById("bg3d");
  if (window.RespecDeck3D && typeof window.RespecDeck3D.createStage === "function" && canvas) {
    stage = window.RespecDeck3D.createStage(canvas, {
      onFacingSpin: function (facing) {
        updateFacingButtons(facing);
      },
    });
  }

  function getSprite(species, stageNum, facing) {
    if (window.RespecDeck3D && typeof window.RespecDeck3D.getPetSpriteUrl === "function") {
      return window.RespecDeck3D.getPetSpriteUrl(species, stageNum || 2, facing || "front");
    }
    return "";
  }

  // Hydrate pixel thumbnails on Slide 5 & Slide 9
  ["fox", "shiba", "dragon", "spirit"].forEach(function (sp) {
    var img = document.getElementById("thumb-" + sp);
    if (img) img.src = getSprite(sp, 2, "front");
  });
  var ssePetImg = document.getElementById("sse-pet-img");
  if (ssePetImg) ssePetImg.src = getSprite("fox", 2, "front");

  // ==================== SLIDE DATA ====================
  var TARGET_DATA = {
    core: {
      badge: "Core 타깃 · 만 14~25세 고등학생 · 대학생",
      title: "시험 · 자격증 · 루틴 · 용돈 관리의 실수요자",
      points: [
        "만 14세 미만 개인정보 보호 이슈가 없는 자율 가입 연령대 (현재 코드의 birthYear 14세 게이트와 100% 일치)",
        "노트북·아이패드·스마트폰을 넘나드는 학습 환경 → Electron 바탕화면 펫 효용 극대화",
        "내신·수능·전공·어학·자격증·절약 등 '스스로 계획하고 증명할 목표'가 가장 선명한 세대",
      ],
    },
    sub: {
      badge: "Sub 타깃 · 중학생 (만 14세 이상)",
      title: "수행평가 · 내신 기초 습관 형성",
      points: [
        "30초 진단 설문과 15분 단위 미니 퀘스트 덕분에 진입 장벽 없이 습관 형성 가능",
        "과도한 학습량 대신 하루 3개 이하 퀘스트 + 뽀모도로 타이머로 집중력 유지",
        "학교 시험 기간에는 캘린더(.ics) 일정과 연동해 수행평가 마감 D-Day 관리",
      ],
    },
    future: {
      badge: "Future 확장 · 초등학생 (만 14세 미만)",
      title: "향후 보호자 연동(Parent-Link) 모드로 안전 확장",
      points: [
        "개인정보보호법상 법정대리인 동의 및 보호자 대시보드 인프라 분리 필요",
        "1차 발표에서는 만 14세+ 타깃으로 뾰족하게 검증하고, 2차 로드맵에서 보호자 연동 트랙 분리 출시",
        "금전 관리 대신 칭찬 스티커·생활 습관 중심 커리큘럼 팩 적용 예정",
      ],
    },
  };

  var LOOP_DATA = [
    {
      title: "① 30초 객관식 진단 설문 → 빈 화면 공포 제거",
      desc: "첫 진입 시 '가장 챙기고 싶은 목표 · 현재 수준 · 하루 가용 시간 · 펫 성격' 4문항만 고르면 즉시 맞춤 펫이 태어나고 오늘 당장 10분 만에 끝낼 첫 퀘스트 2개가 생성됩니다.",
      tags: ["객관식 4문항", "맞춤 펫 추천", "첫 주 퀘스트 자동 생성"],
      mockTitle: "온보딩 미니 설문 예시",
      mockHtml:
        "<div style='display:flex;flex-direction:column;gap:8px;font-size:0.86rem;'>" +
        "<div><strong>Q1.</strong> 요즘 가장 챙기고 싶은 영역은? → <span style='color:#ffe299;'>📚 공부·자격증</span></div>" +
        "<div><strong>Q2.</strong> 하루 투자 가능 시간은? → <span style='color:#9accff;'>⏱ 30분 (집중 1세트)</span></div>" +
        "<div style='margin-top:6px;padding:10px;border-radius:10px;background:rgba(240,138,75,0.16);border:1px solid rgba(240,138,75,0.4);'>✨ 공부 여우 <strong>루미</strong> 탄생! 오늘 첫 퀘스트 2개 배정 완료</div>" +
        "</div>",
    },
    {
      title: "② 적응형 난이도 조절 & 바탕화면 상주 (오버플로우 차단)",
      desc: "오늘 화면에는 퀘스트 최대 3~4개만 노출해 압박감을 막고, 2일 연속 못 해도 벌금 대신 '오늘은 10분짜리 가벼운 복귀 퀘스트만 할래?'로 페이스를 맞춰줍니다. 웹을 닫아도 즐겨찾기 펫(⭐)이 바탕화면에서 함께합니다.",
      tags: ["하루 최대 3개 노출", "2일 미달성 시 난이도 하향", "즐겨찾기 펫 ⭐ 바탕화면 고정"],
      mockTitle: "적응형 페이스메이커 메시지",
      mockHtml:
        "<div style='font-size:0.87rem;line-height:1.55;'>" +
        "<span class='badge study' style='margin-bottom:8px;'>루미 · 적응형 제안</span><br />" +
        "“이틀 동안 바빴지? 무리하지 말고 <strong>오늘은 오답 3문제(10분)</strong>만 보고 끝내자. 책상 구석에서 나도 같이 타이머 재줄게!”" +
        "</div>",
    },
    {
      title: "③ 다중 현실 인증 → +50% 원장 보상 & 2.5D 진화",
      desc: "집중 타이머, 필기/오운완/영수증 사진 인증, Electron 공부 폴더 수정시각 감지로 행동을 증명하면 +50% 보너스를 지급합니다. 모든 보상은 서버 원장(PointLog) 1회만 지급되며 2.5D 방과 펫 진화로 이어집니다.",
      tags: ["사진+회고 +50%", "PointLog 멱등 가드", "Form I → II → III 진화"],
      mockTitle: "서버 검증 원장 트랜잭션",
      mockHtml:
        "<div style='font-size:0.86rem;display:flex;flex-direction:column;gap:6px;'>" +
        "<div>✅ 사진 인증 &amp; 한 줄 회고 첨부 완료</div>" +
        "<div style='color:#8be8b6;'><strong>+30P / +60XP 지급</strong> (기본 + 인증 보너스 50%)</div>" +
        "<div style='color:#7f8ca8;font-size:0.78rem;'>PointLog.taskId 유니크 제약으로 동일 태스크 중복 적립 0건</div>" +
        "</div>",
    },
    {
      title: "④ 주간 자랑하기 (Weekly Brag) & 기억 구슬 적립",
      desc: "주말에 이번 주 완료 기록·집중 시간·인증 사진 콜라주를 모아 펫에게 자랑하면, 펫이 구체적 노력을 짚어 칭찬하고 인사이드 아웃 마인드 허브에 '주간 기억 구슬'로 영구 보존됩니다.",
      tags: ["Weekly Brag 리캡 카드", "인증 사진 콜라주", "마인드 허브 기억 구슬"],
      mockTitle: "이번 주 자랑 리포트 미리보기",
      mockHtml:
        "<div style='font-size:0.86rem;display:flex;flex-direction:column;gap:6px;'>" +
        "<div>🏆 이번 주 <strong>14개 퀘스트 완료</strong> · 총 집중 <strong>5시간 40분</strong></div>" +
        "<div style='color:#ffe299;'>🔮 마인드 허브에 황금색 <strong>12월 1주차 기억 구슬</strong> 저장!</div>" +
        "<div style='color:#b9c4da;font-size:0.8rem;'>“수요일 새벽에 끝낸 모의고사 오답이 제일 멋졌어!” — 루미</div>" +
        "</div>",
    },
  ];

  var PET_SPECS = {
    fox: {
      badge: "Core 1 · 공부 · 자격증 · 루미 (Form II)",
      title: "📚 공부 · 자격증 펫 — 루미 (여우)",
      tagClass: "study",
      tagText: "Core 1",
      features: [
        "목표별 검증된 표준 목차(Curriculum JSON) 기반 일간 분배",
        "집중 타이머(뽀모도로 25/50m) 실행 시 바탕화면 펫 동반",
        "공부 종료 후 1줄 오답·요약 회고 대화 & 기억 저장",
      ],
      methods: [
        "4문항 진단 설문 + D-Day 기반 자동 진도 계산",
        "타이머 완주 자동 인증 & 필기 사진 업로드 (+50%)",
        "Electron 지정 공부폴더 PDF/노트 수정시각(mtime) 감지",
      ],
    },
    shiba: {
      badge: "Core 2 · 건강 · 루틴 · 탄이 (Form II)",
      title: "🏃 건강 · 생활루틴 펫 — 탄이 (시바견)",
      tagClass: "health",
      tagText: "Core 2",
      features: [
        "현실 시계 연동 아침 기상 / 밤 취침 선톡 코칭",
        "시간대별 완료 가중치(오전·야간 패턴 진화 희귀도 반영)",
        "극단적 다이어트·섭식장애 위험 발화 사전 차단(safety.ts)",
      ],
      methods: [
        "주간 운동 빈도 설문 기반 무리 없는 루틴 세팅",
        "오운완 · 만보기 · 식단 사진 인증 (+50% 보너스)",
        "(확장) iOS 단축어 Webhook으로 걸음수 일 1회 자동 수신",
      ],
    },
    dragon: {
      badge: "Core 3 · 경제 · 일정 · 카이 (Form II)",
      title: "💰 경제 · 일정 펫 — 카이 (드래곤)",
      tagClass: "finance",
      tagText: "Core 3",
      features: [
        "1일 1금융 개념 표준 목차 카드 가이드 (예산·금리·신용)",
        "무지출 데이 / 커피값 절약 3초 소비 체크",
        "시험 · 과제 · 팀플 마감 D-Day 일일 브리핑",
      ],
      methods: [
        "월 용돈/절약 목표 설문 기반 소비 퀘스트 배정",
        "영수증/가계부 화면 사진 인증 또는 원터치 절약 체크",
        ".ics 파일 / Google Calendar 읽기 전용 마감일 가져오기",
      ],
    },
    spirit: {
      badge: "Sub · 힐링 · 사주 · 아라 (Form II)",
      title: "🔮 힐링 · 사주(라이프) 펫 — 아라 (별정령)",
      tagClass: "saju",
      tagText: "Sub 리텐션",
      features: [
        "KASI 만세력 + 진태양시(-30m) 정밀 사주 · 오행 궁합",
        "이해하기 쉬운 일상 한국어 풀이 + 전문가 명식표 토글",
        "친구 방 방문 · 방명록 소셜 바이럴 & 정서적 쉼터",
      ],
      methods: [
        "결정론적 서버 계산 엔진(saju.ts)으로 날짜 환각 0건",
        "일일 보상 상한(dailyRewardLimit = 2)으로 주객전도 차단",
        "이미 100% 구현 완료 — 매일 재방문 훅(Hook) 담당",
      ],
    },
  };

  var LLM_MODES = {
    spark: {
      label: "Primary 활성 · DGX Spark (qwen3.8-27b)",
      badgeClass: "finance",
      latency: "응답 1.1s · 세마포어 동시성 max 2",
      sample:
        "\"오늘 토익 파트5 30문제 오답노트까지 완료했네! 어제 헷갈려하던 관계대명사 빈출 포인트, 내일 15분만 더 복습해서 완전히 굳히자.\"",
    },
    ollama: {
      label: "자동 폴백 전환 · 로컬 Ollama (gemma4:e4b)",
      badgeClass: "health",
      latency: "Spark 타임아웃/429 감지 → 로컬 무중단 전환 (1.8s)",
      sample:
        "\"공유 GPU 서버가 잠깐 바빠서 내 책상 위 로컬 엔진으로 바로 이어서 답했어! 오늘 집중 목표 25분 타이머 켜고 시작해 볼까?\"",
    },
    template: {
      label: "최종 안전망 · 결정론적 템플릿 + 원장 보호",
      badgeClass: "gold",
      latency: "0.02s · LLM 장애 상황에서도 서비스 무중단 + 안전 필터 우선",
      sample:
        "\"할 일 '미적분 예제 5문제' 인증이 서버 원장에 안전하게 기록되었어요! (+30P / +60XP 적립 완료)\"",
    },
  };

  var PRESENTER_NOTES = {
    1: "【0:00~0:20 · 약 20초】 안녕하세요, re:spec 팀입니다. 많은 학생들이 공부는 공부대로, 운동은 운동대로, 용돈 관리는 또 다른 앱에서 하다가 며칠 만에 지쳐 포기합니다. 저희는 인사이드 아웃처럼 내 삶의 목표마다 나만의 AI 펫을 두고, 웹과 맥북 바탕화면에서 함께 자라며 끝까지 완주하게 만드는 2.5D 멀티 펫 플랫폼 re:spec을 만들고 있습니다.",
    2: "【0:20~0:50 · 약 30초】 저희가 타깃으로 삼은 고등학생·대학생들은 시험, 자격증, 운동, 용돈 관리를 동시에 해내야 합니다. 하지만 기존 투두 앱은 매일 체크만 하는 건조한 리스트라 외롭고, 돈 거는 챌린지 앱은 실패하면 스트레스가 큽니다. 반대로 기존 AI 챗봇은 말만 잘할 뿐 실제 행동 인증이나 성취의 축적이 빠져 있습니다.",
    3: "【0:50~1:20 · 약 30초】 그래서 저희는 대상을 무리하게 초등학생부터 대학생까지 넓히지 않고, 만 14세 이상 고등학생·대학생으로 명확히 좁혔습니다. 법적 연령 게이트와 UX 톤을 지키면서, 인사이드 아웃의 목표별 펫, 다마고치의 정서적 애착, 챌린저스의 현실 인증을 하나로 결합했습니다.",
    4: "【1:20~2:00 · 약 40초】 성실함을 끌어내는 핵심은 UX 오버플로우를 줄이는 것입니다. 처음 30초 설문만으로 바로 오늘 할 일 3개 이하가 정해지고, 실패해도 벌금을 물리지 않고 10분짜리 쉬운 퀘스트로 페이스를 낮춰줍니다. 반대로 해내면 2.5D 방과 펫이 진화하고, 주말마다 펫에게 한 주를 자랑하며 기억 구슬을 모읍니다.",
    5: "【2:00~2:45 · 약 45초】 항목을 좁혀 핵심 3대 갓생 펫에 집중했습니다. 특히 교육과 경제 분야는 AI가 시험 문제를 직접 내면 오답 환각 위험이 큽니다. 그래서 서버가 검증된 표준 목차 트리를 갖고, 펫은 설문에 맞춰 오늘 20분 분량으로 쪼개 가이드하는 데 집중합니다. 이미 구축된 만세력 사주 펫은 일 2회 보상 상한이 걸린 서브 힐링 펫으로 두어 매일 들어올 이유를 챙겼습니다.",
    6: "【2:45~3:25 · 약 40초】 어떻게 현실 행동을 믿을 수 있게 인증할지도 현실적으로 설계했습니다. 노트북 화면 녹화는 프라이버시 거부감과 권한 장벽 때문에 과감히 버렸습니다. 대신 이미 저희에게 Electron 데스크톱 앱이 있으므로, 사용자가 지정한 공부 폴더의 PDF나 노트 수정 시간만 체크하고, 집중 타이머와 사진+회고 인증을 결합했습니다.",
    7: "【3:25~4:00 · 약 35초】 비주얼은 이미 1차 고도화를 마쳤습니다. 64×64 4방향 픽셀 엔진으로 앞뒤좌우가 입체적으로 전환되고, 실제 현실 시간에 맞춰 방의 빛줄기와 밤 무드등이 바뀝니다. 이 공간 안에서 행동 패턴에 따라 펫이 다르게 진화합니다.",
    8: "【4:00~4:30 · 약 30초】 기술 스택은 웹과 데스크톱이 하나의 픽셀 엔진 패키지와 단일 SQLite DB를 공유합니다. 특히 AI 호출은 GPU 서버가 지연되거나 키가 없어도 로컬 Ollama와 템플릿으로 자동 폴백되어 시연이나 실사용 중 절대 멈추지 않고, 모든 보상은 서버 원장 트랜잭션으로만 처리합니다.",
    9: "【4:30~6:00 · 약 15초 설명 + 75초 라이브 시연】 그럼 지금까지 구현된 프로토타입의 핵심 장면(허브 입장 → 밤 무드등 → +50% 인증 & 진화 VFX → 모바일에서 누르면 바탕화면 펫이 실시간 축하 점프하는 SSE 연동)을 바로 시연해 드리겠습니다.",
    10: "【6:00~6:25 · 약 25초】 오늘 보여드린 프로토타입을 기반으로 앞으로 4주간 온보딩 설문, 표준 목차 기반 퀘스트 엔진, 집중 타이머와 파일 수정 감지, 주간 자랑 리포트를 순차 구현해 최종 발표 전 학생 파일럿 테스트까지 마칠 계획입니다.",
    11: "【6:25~6:40 · 약 15초】 규칙은 단순하게, 경험은 살아 움직이게 만드는 AI 동반자 플랫폼 re:spec 발표를 마치겠습니다. 질문 주시면 답변드리겠습니다.",
  };

  var QA_ITEMS = [
    {
      q: "Q1. 초등학생부터 대학생까지 다 쓰면 더 크지 않나요? 왜 만 14세 이상으로 좁혔나요?",
      a: "초등학생(만 14세 미만)을 포함하면 개인정보보호법상 법정대리인 동의 인프라가 필수이고 UX 톤도 대학생의 자격증·경제 관리와 충돌합니다. 현 단계에서는 자기주도 학습·갓생 니즈가 가장 높고 이미 연령 게이트(birthYear)에 부합하는 만 14세+ 고등학생·대학생으로 뾰족하게 검증한 뒤, 향후 보호자 연동 모드로 초등 트랙을 분리 확장하는 전략을 택했습니다.",
    },
    {
      q: "Q2. 교육이나 경제 분야에서 AI가 틀린 지식이나 잘못된 시험 문제를 내면 어떻게 하나요?",
      a: "그래서 AI가 시험 문제를 출제하거나 정답을 단정하지 않도록 역할을 제한했습니다. 검증된 표준 목차(Curriculum JSON)를 서버가 보유하고 LLM은 가용 시간에 맞춰 오늘 볼 단원과 학습 가이드를 안내하며, 사주·날짜·포인트 계산도 전부 서버 결정론적 엔진(saju.ts, tasks.ts)이 처리해 환각 리스크를 차단합니다.",
    },
    {
      q: "Q3. 노트북 PDF나 메모 수정시간을 감지하면 개인 파일이 유출되지 않나요?",
      a: "Electron 데스크톱 앱이 사용자가 명시적으로 지정한 1개 공부 폴더 안에서 파일 내용이나 화면을 전혀 읽지 않고, 오직 fs.watch/fs.stat의 파일 수정 시각(mtime)과 변경 여부 메타데이터만 로컬에서 확인합니다. 화면 녹화·상시 캡처는 프라이버시 리스크 때문에 아예 배제했습니다.",
    },
    {
      q: "Q4. 사진 인증에 아무 사진이나 올려도 보상을 주나요? 어뷰징 방지는 어떻게 하나요?",
      a: "현재 백엔드에서는 PointLog.taskId 유니크 제약으로 동일 퀘스트 중복 보상을 차단하고 있으며 한 줄 회고 입력을 병행하도록 설계되어 있습니다. 향후에는 업로드 이미지 해시 중복 검사, 주간 자랑 갤러리에서 스스로 본인의 인증 사진 모아보기, 타이머/파일 감지와의 교차 인증으로 정교화할 예정입니다.",
    },
    {
      q: "Q5. 발표나 실사용 중에 GPU 서버가 느려지거나 끊기면 펫 대화가 멈추지 않나요?",
      a: "이미 3단 폴백 아키텍처를 구현했습니다. 1차로 DGX Spark(qwen3.8-27b)를 호출하되 동시 요청 제한 및 타임아웃 시 자동으로 맥북 로컬 Ollama(gemma4:e4b)로 전환하고, Ollama까지 중단되면 즉시 템플릿 안전망이 응답하므로 어떤 상황에서도 서비스가 멈추지 않습니다.",
    },
    {
      q: "Q6. 기존 투두앱·포레스트(Forest)·챌린저스와 가장 큰 차이점은 무엇인가요?",
      a: "포레스트는 타이머만 있고 목표별 맥락 대화가 없고, 챌린저스는 금전 페널티 피로감이 큽니다. re:spec은 목표별 전담 AI 펫 + 2.5D 방 성장 + 바탕화면 투명 펫 실시간 동반 + 현실 인증(사진·타이머·파일감지) + 주간 자랑 리캡을 하나로 묶어 '매일 켜고 싶은 정서적 생산성 파트너'를 만든 것이 가장 큰 차이입니다.",
    },
  ];

  // ==================== SLIDE NAVIGATION ====================
  var slides = Array.prototype.slice.call(document.querySelectorAll(".slide"));
  var counterEl = document.getElementById("hud-counter");
  var progressEl = document.getElementById("hud-progress");
  var notesTitleEl = document.getElementById("notes-title");
  var notesBodyEl = document.getElementById("notes-body");

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function goToSlide(num, skipHash) {
    var target = Math.max(1, Math.min(TOTAL_SLIDES, num));
    currentSlide = target;
    slides.forEach(function (el) {
      var n = Number(el.getAttribute("data-slide"));
      el.classList.toggle("is-active", n === currentSlide);
    });
    if (counterEl) counterEl.textContent = pad2(currentSlide) + " / " + pad2(TOTAL_SLIDES);
    if (progressEl) progressEl.style.width = ((currentSlide / TOTAL_SLIDES) * 100).toFixed(1) + "%";
    if (notesTitleEl) {
      var title = slides[currentSlide - 1].getAttribute("data-title") || "";
      notesTitleEl.textContent = "슬라이드 " + currentSlide + " 대본 — " + title;
    }
    if (notesBodyEl) notesBodyEl.textContent = PRESENTER_NOTES[currentSlide] || "";

    if (!skipHash) {
      history.replaceState(null, "", "#slide-" + currentSlide);
    }
    if (stage) {
      stage.setSlide(currentSlide);
    }
    syncOverviewHighlight();
  }

  // ==================== INTERACTIVE CONTROLLERS ====================
  // Slide 3 Target switcher
  var targetBox = document.getElementById("target-detail-box");
  function renderTarget(key) {
    var d = TARGET_DATA[key] || TARGET_DATA.core;
    if (!targetBox) return;
    targetBox.innerHTML =
      "<span class='badge gold' style='align-self:flex-start;'>" + d.badge + "</span>" +
      "<h3>" + d.title + "</h3>" +
      "<ul>" + d.points.map(function (pt) { return "<li>" + pt + "</li>"; }).join("") + "</ul>";
    document.querySelectorAll("[data-target]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-target") === key);
    });
  }
  renderTarget("core");
  document.querySelectorAll("[data-target]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderTarget(btn.getAttribute("data-target"));
    });
  });

  // Slide 4 Loop stepper
  var loopCopyEl = document.getElementById("loop-copy");
  var loopMockEl = document.getElementById("loop-mockup");
  function renderLoopStep(idx) {
    var d = LOOP_DATA[idx] || LOOP_DATA[0];
    if (loopCopyEl) {
      loopCopyEl.innerHTML =
        "<h3>" + d.title + "</h3><p>" + d.desc + "</p>" +
        "<div class='loop-preview-tags'>" +
        d.tags.map(function (t) { return "<span class='badge gold'>" + t + "</span>"; }).join("") +
        "</div>";
    }
    if (loopMockEl) {
      loopMockEl.innerHTML =
        "<div style='font-size:0.78rem;color:#7f8ca8;margin-bottom:8px;font-weight:700;'>" + d.mockTitle + "</div>" +
        d.mockHtml;
    }
    document.querySelectorAll("[data-loop]").forEach(function (b) {
      b.classList.toggle("is-active", Number(b.getAttribute("data-loop")) === idx);
    });
    if (stage) stage.setLoopStep(idx);
  }
  renderLoopStep(0);
  document.querySelectorAll("[data-loop]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderLoopStep(Number(btn.getAttribute("data-loop")));
    });
  });

  // Slide 5 Pedestal & Pet Roster
  var petSpecEl = document.getElementById("pet-spec-box");
  var petBadgeEl = document.getElementById("pedestal-pet-badge");
  function updateFacingButtons(facing) {
    document.querySelectorAll("[data-facing]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-facing") === facing);
    });
  }
  function renderPetSpec(species) {
    var d = PET_SPECS[species] || PET_SPECS.fox;
    if (petBadgeEl) petBadgeEl.textContent = d.badge;
    if (petSpecEl) {
      petSpecEl.innerHTML =
        "<div class='pet-spec-head'><h3>" + d.title + "</h3><span class='badge " + d.tagClass + "'>" + d.tagText + "</span></div>" +
        "<div class='pet-spec-cols'>" +
        "<div class='spec-block'><h4>펫 고유 기능</h4><ul>" +
        d.features.map(function (f) { return "<li>" + f + "</li>"; }).join("") +
        "</ul></div>" +
        "<div class='spec-block'><h4>퀘스트 구체화 &amp; 인증 수단</h4><ul>" +
        d.methods.map(function (m) { return "<li>" + m + "</li>"; }).join("") +
        "</ul></div></div>";
    }
    document.querySelectorAll("[data-pet]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-pet") === species);
    });
    if (stage) stage.setPedestalPet(species);
  }
  renderPetSpec("fox");
  document.querySelectorAll("[data-pet]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderPetSpec(btn.getAttribute("data-pet"));
    });
  });
  document.querySelectorAll("[data-facing]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var facing = btn.getAttribute("data-facing");
      updateFacingButtons(facing);
      if (stage) stage.setPedestalFacing(facing);
    });
  });

  // Slide 6 Mini Pomodoro timer
  var pomoSeconds = 25 * 60;
  var pomoRunning = false;
  var pomoInterval = null;
  var pomoDisplay = document.getElementById("pomo-display");
  var pomoToggle = document.getElementById("pomo-toggle");
  var pomoReset = document.getElementById("pomo-reset");
  function renderPomo() {
    if (!pomoDisplay) return;
    var m = Math.floor(pomoSeconds / 60);
    var s = pomoSeconds % 60;
    pomoDisplay.textContent = pad2(m) + ":" + pad2(s);
  }
  if (pomoToggle) {
    pomoToggle.addEventListener("click", function () {
      pomoRunning = !pomoRunning;
      pomoToggle.textContent = pomoRunning ? "일시정지" : "집중 재개";
      if (pomoRunning && !pomoInterval) {
        pomoInterval = setInterval(function () {
          if (pomoRunning && pomoSeconds > 0) {
            pomoSeconds -= 1;
            renderPomo();
          }
        }, 1000);
      }
    });
  }
  if (pomoReset) {
    pomoReset.addEventListener("click", function () {
      pomoRunning = false;
      pomoSeconds = 25 * 60;
      if (pomoToggle) pomoToggle.textContent = "집중 시작";
      renderPomo();
    });
  }

  // Slide 7 Room time & evolution triggers
  document.querySelectorAll("[data-room-time]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var t = btn.getAttribute("data-room-time");
      document.querySelectorAll("[data-room-time]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (stage) stage.setRoomTime(t);
    });
  });
  document.querySelectorAll("[data-evo]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var st = Number(btn.getAttribute("data-evo"));
      document.querySelectorAll("[data-evo]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (stage) stage.triggerEvolution(st);
    });
  });

  // Slide 8 LLM fallback simulator
  var llmOutputBox = document.getElementById("llm-output-box");
  function renderLlmMode(mode) {
    var d = LLM_MODES[mode] || LLM_MODES.spark;
    if (llmOutputBox) {
      llmOutputBox.innerHTML =
        "<div style='display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;'>" +
        "<span class='badge " + d.badgeClass + "'>" + d.label + "</span>" +
        "<span style='font-size:0.78rem;color:#7f8ca8;'>" + d.latency + "</span>" +
        "</div>" +
        "<p style='font-size:0.94rem;line-height:1.6;color:#f6f1e7;margin-top:6px;'>" + d.sample + "</p>";
    }
    document.querySelectorAll("[data-llm]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-llm") === mode);
    });
    if (stage) stage.setLlmMode(mode);
  }
  renderLlmMode("spark");
  document.querySelectorAll("[data-llm]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderLlmMode(btn.getAttribute("data-llm"));
    });
  });

  // Slide 9 SSE Desktop Celebration simulator
  var sseTrigger = document.getElementById("sse-trigger");
  var sseBox = document.getElementById("sse-box");
  var sseStatus = document.getElementById("sse-status");
  var sseBubble = document.getElementById("sse-bubble");
  var sseXpLog = document.getElementById("sse-xp-log");
  if (sseTrigger && sseBox) {
    sseTrigger.addEventListener("click", function () {
      sseBox.classList.remove("is-celebrating");
      void sseBox.offsetWidth;
      sseBox.classList.add("is-celebrating");
      if (ssePetImg) ssePetImg.src = getSprite("fox", 2, "front");
      if (sseStatus) {
        sseStatus.className = "badge gold";
        sseStatus.textContent = "SSE 수신: task_completed → CELEBRATE 점프!";
      }
      if (sseBubble) {
        sseBubble.textContent =
          "“오답노트 30문제 인증 최고야!! +30P / +60XP 적립돼서 Form II 진화 조건 달성!”";
      }
      if (sseXpLog) {
        sseXpLog.textContent = "보상 원장 업데이트: 530P · XP 255 (Lv.5 Form II 진화 가능!)";
      }
    });
  }

  // Slide 10 Roadmap week highlight
  document.querySelectorAll("[data-week]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var w = Number(btn.getAttribute("data-week"));
      document.querySelectorAll("[data-week]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (stage) stage.setRoadmapWeek(w);
    });
  });

  // Quick slide jumps (e.g. Slide 11 button)
  document.querySelectorAll("[data-jump]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      goToSlide(Number(btn.getAttribute("data-jump")));
    });
  });

  // ==================== HUD, DRAWERS & MODALS ====================
  var notesDrawer = document.getElementById("notes-drawer");
  var btnNotes = document.getElementById("btn-notes");
  var overviewModal = document.getElementById("overview-modal");
  var overviewGrid = document.getElementById("overview-grid");
  var qaModal = document.getElementById("qa-modal");
  var qaList = document.getElementById("qa-list");
  var lightboxModal = document.getElementById("lightbox-modal");
  var lightboxImg = document.getElementById("lightbox-img");
  var lightboxCaption = document.getElementById("lightbox-caption");

  function syncOverviewHighlight() {
    if (!overviewGrid) return;
    overviewGrid.querySelectorAll(".overview-tile").forEach(function (tile) {
      tile.classList.toggle("is-current", Number(tile.getAttribute("data-jump-tile")) === currentSlide);
    });
  }

  if (overviewGrid) {
    overviewGrid.innerHTML = slides
      .map(function (el) {
        var n = Number(el.getAttribute("data-slide"));
        var title = el.getAttribute("data-title") || "";
        return (
          "<button type='button' class='overview-tile' data-jump-tile='" + n + "'>" +
          "<strong>SLIDE " + pad2(n) + "</strong><span>" + title + "</span></button>"
        );
      })
      .join("");
    overviewGrid.querySelectorAll(".overview-tile").forEach(function (tile) {
      tile.addEventListener("click", function () {
        goToSlide(Number(tile.getAttribute("data-jump-tile")));
        closeModals();
      });
    });
  }

  if (qaList) {
    qaList.innerHTML = QA_ITEMS.map(function (item, i) {
      return (
        "<div class='qa-item" + (i === 0 ? " is-open" : "") + "'>" +
        "<button type='button' class='qa-q'>" + item.q + "<span>▾</span></button>" +
        "<div class='qa-a'>" + item.a + "</div></div>"
      );
    }).join("");
    qaList.querySelectorAll(".qa-q").forEach(function (qBtn) {
      qBtn.addEventListener("click", function () {
        qBtn.parentElement.classList.toggle("is-open");
      });
    });
  }

  document.querySelectorAll("[data-lightbox]").forEach(function (el) {
    el.addEventListener("click", function () {
      if (lightboxImg) lightboxImg.src = el.getAttribute("data-lightbox");
      if (lightboxCaption) lightboxCaption.textContent = el.getAttribute("data-caption") || "";
      if (lightboxModal) lightboxModal.classList.add("is-open");
    });
  });

  function closeModals() {
    [overviewModal, qaModal, lightboxModal].forEach(function (m) {
      if (m) m.classList.remove("is-open");
    });
  }

  document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
    btn.addEventListener("click", closeModals);
  });
  [overviewModal, qaModal, lightboxModal].forEach(function (backdrop) {
    if (!backdrop) return;
    backdrop.addEventListener("click", function (ev) {
      if (ev.target === backdrop) closeModals();
    });
  });

  function toggleNotes() {
    if (!notesDrawer || !btnNotes) return;
    var open = notesDrawer.classList.toggle("is-open");
    btnNotes.classList.toggle("is-active", open);
  }
  function toggleOverview() {
    if (!overviewModal) return;
    var willOpen = !overviewModal.classList.contains("is-open");
    closeModals();
    if (willOpen) overviewModal.classList.add("is-open");
  }
  function toggleQa() {
    if (!qaModal) return;
    var willOpen = !qaModal.classList.contains("is-open");
    closeModals();
    if (willOpen) qaModal.classList.add("is-open");
  }
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(function () {});
    } else {
      document.exitFullscreen?.().catch(function () {});
    }
  }

  document.getElementById("btn-prev")?.addEventListener("click", function () {
    goToSlide(currentSlide - 1);
  });
  document.getElementById("btn-next")?.addEventListener("click", function () {
    goToSlide(currentSlide + 1);
  });
  btnNotes?.addEventListener("click", toggleNotes);
  document.getElementById("btn-overview")?.addEventListener("click", toggleOverview);
  document.getElementById("btn-qa")?.addEventListener("click", toggleQa);
  document.getElementById("open-qa-cta")?.addEventListener("click", toggleQa);
  document.getElementById("btn-full")?.addEventListener("click", toggleFullscreen);

  // Elapsed timer
  var elapsedSec = 0;
  var timerEl = document.getElementById("hud-timer");
  setInterval(function () {
    elapsedSec += 1;
    if (timerEl) {
      timerEl.textContent = pad2(Math.floor(elapsedSec / 60)) + ":" + pad2(elapsedSec % 60);
    }
  }, 1000);

  // Keyboard shortcuts
  window.addEventListener("keydown", function (ev) {
    var key = ev.key;
    if (key === "Escape") {
      closeModals();
      if (notesDrawer?.classList.contains("is-open")) toggleNotes();
      return;
    }
    if (key === "ArrowRight" || key === " " || key === "PageDown") {
      ev.preventDefault();
      goToSlide(currentSlide + 1);
    } else if (key === "ArrowLeft" || key === "PageUp") {
      ev.preventDefault();
      goToSlide(currentSlide - 1);
    } else if (key >= "1" && key <= "9") {
      goToSlide(Number(key));
    } else if (key === "n" || key === "N") {
      toggleNotes();
    } else if (key === "g" || key === "G") {
      toggleOverview();
    } else if (key === "q" || key === "Q") {
      toggleQa();
    } else if (key === "f" || key === "F") {
      toggleFullscreen();
    } else if (key === "r" || key === "R") {
      elapsedSec = 0;
      if (timerEl) timerEl.textContent = "00:00";
    }
  });

  // Initialize from URL hash if provided (#slide-7)
  var hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  if (hashMatch) {
    goToSlide(Number(hashMatch[1]), true);
  } else {
    goToSlide(1, true);
  }
})();
