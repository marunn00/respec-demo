(function () {
  "use strict";

  var TOTAL_CHAPTERS = 11;
  var currentProgress = 0;
  var targetProgress = 0;
  var currentSlide = 1;
  var snapTimer = null;
  var stage = null;

  var canvas = document.getElementById("bg3d");
  if (window.RespecDeck3D && typeof window.RespecDeck3D.createStage === "function" && canvas) {
    stage = window.RespecDeck3D.createStage(canvas, {
      onFacingSpin: function (facing) {
        updateFacingButtons(facing);
      },
    });
  }

  function getSprite(species, stageNum, facing, state, frame) {
    if (window.RespecDeck3D && typeof window.RespecDeck3D.getPetSpriteUrl === "function") {
      return window.RespecDeck3D.getPetSpriteUrl(
        species,
        stageNum || 2,
        facing || "front",
        undefined,
        state || "idle",
        frame || 0
      );
    }
    return "";
  }

  ["fox", "shiba", "dragon", "spirit"].forEach(function (sp) {
    var img = document.getElementById("thumb-" + sp);
    if (img) img.src = getSprite(sp, 2, "front");
  });
  var ssePetImg = document.getElementById("sse-pet-img");
  if (ssePetImg) ssePetImg.src = getSprite("fox", 2, "front");

  // Preload walking/idle fox frames for the bottom horizon companion
  var companionFrames = {
    front: getSprite("fox", 2, "front", "idle", 0),
    right0: getSprite("fox", 2, "right", "walk", 0),
    right1: getSprite("fox", 2, "right", "walk", 1),
    left0: getSprite("fox", 2, "left", "walk", 0),
    left1: getSprite("fox", 2, "left", "walk", 1),
  };
  var horizonPetEl = document.getElementById("horizon-pet");
  if (horizonPetEl) horizonPetEl.src = companionFrames.front;

  var TARGET_DATA = {
    core: {
      title: "고등학생 · 대학생 (만 14~25세)",
      points: [
        "시험·자격증·운동·용돈 관리를 스스로 해내야 하는 핵심 사용자층입니다.",
        "노트북으로 공부하거나 과제를 할 때 바탕화면 펫의 동반 효과가 가장 큽니다.",
        "만 14세 이상 자율 가입 기준을 적용해 개인정보보호법 이슈 없이 바로 검증합니다.",
      ],
    },
    sub: {
      title: "중학생 (만 14세 이상)",
      points: [
        "30초 진단 설문과 15분 단위 작은 과제로 부담 없이 공부 습관을 잡을 수 있습니다.",
        "하루 3개 이하의 퀘스트만 보여주어 과한 목록에 압도되지 않도록 설계했습니다.",
        "학교 시험 기간에는 캘린더 일정과 연결해 수행평가 마감을 함께 챙깁니다.",
      ],
    },
    future: {
      title: "초등학생 (보호자 연동 모드로 분리 확장)",
      points: [
        "만 14세 미만은 법정대리인 동의 절차와 별도 보호자 화면이 필요합니다.",
        "1차 발표에서는 만 14세 이상으로 뾰족하게 검증한 뒤, 다음 단계에서 분리 출시합니다.",
        "금전 절약 대신 칭찬 스티커와 생활 습관 중심으로 구성을 따로 설계합니다.",
      ],
    },
  };

  var LOOP_DATA = [
    {
      num: "01",
      title: "30초 설문만으로 바로 시작합니다",
      desc: "관심 분야와 하루 투자 가능 시간, 네 가지 질문에만 답하면 첫 펫이 태어나고 오늘 끝낼 20분 분량의 첫 할 일이 바로 정해집니다.",
      mockTitle: "온보딩 설문 결과",
      mockText: "공부·자격증 분야 + 하루 30분 선택 → 여우 '루미'가 태어나고 오늘 첫 할 일 2개가 자동 배정되었습니다.",
      sprite: getSprite("fox", 1, "front"),
    },
    {
      num: "02",
      title: "바탕화면에서 지치지 않게 맞춰줍니다",
      desc: "할 일이 쌓여 포기하지 않도록 하루 3개만 보여줍니다. 이틀 쉬어도 벌금 대신 '오늘은 10분만 볼래?'라며 페이스를 낮춰줍니다.",
      mockTitle: "바탕화면 펫의 한마디",
      mockText: "“이틀 동안 바빴지? 무리하지 말고 오늘은 오답 3문제만 보고 끝내자. 책상 옆에서 타이머 같이 켜둘게.”",
      sprite: getSprite("fox", 2, "right"),
    },
    {
      num: "03",
      title: "타이머와 사진 인증으로 확실히 보상합니다",
      desc: "집중 타이머를 끝내거나 필기·운동 사진을 올리면 50% 보너스를 받습니다. 모든 보상은 서버 거래 내역에서 중복 없이 한 번만 처리됩니다.",
      mockTitle: "인증 완료 기록",
      mockText: "사진 + 한 줄 회고 인증 완료! 기본 보상에 50% 보너스가 더해져 경험치가 크게 올랐습니다.",
      sprite: getSprite("fox", 2, "front"),
    },
    {
      num: "04",
      title: "일주일의 노력을 펫에게 자랑합니다",
      desc: "주말에 한 주간의 인증 사진과 집중 시간을 모은 요약 카드를 펫에게 보여주면, 맞춤형 칭찬과 함께 마인드 허브의 기억 구슬로 남습니다.",
      mockTitle: "주간 리캡 요약",
      mockText: "이번 주 14개 목표 완료, 총 집중 5시간 40분! 마인드 허브에 이번 주 황금 기억 구슬이 저장되었습니다.",
      sprite: getSprite("fox", 3, "front"),
    },
  ];

  var PET_SPECS = {
    fox: {
      title: "공부 · 자격증 펫 — 루미 (여우)",
      features: [
        "검증된 분야별 표준 목차를 기준으로 오늘 진도 안내",
        "공부 집중 타이머 실행 중 바탕화면에서 함께 대기",
        "학습 후 한 줄 오답·요약 기록을 장기 기억으로 보관",
      ],
      methods: [
        "목표일(D-Day)과 가용 시간 설문으로 분량 자동 분배",
        "타이머 완주 자동 확인 및 필기 사진 인증(50% 보너스)",
        "데스크톱 지정 폴더의 PDF·노트 수정 시각만 감지",
      ],
    },
    shiba: {
      title: "건강 · 루틴 펫 — 탄이 (시바견)",
      features: [
        "현실 시계에 맞춘 아침 기상·밤 취침 다정한 선톡",
        "완료 시간대 패턴이 진화 단계와 외형 희귀도에 반영",
        "무리한 단식이나 섭식장애 위험 발화는 사전에 안전 차단",
      ],
      methods: [
        "주간 운동 횟수 설문 기반의 현실적인 루틴 제안",
        "오운완·만보기·식단 사진 업로드로 50% 보너스 지급",
        "iOS 단축어로 하루 걸음 수를 자동 수신하도록 확장",
      ],
    },
    dragon: {
      title: "경제 · 일정 펫 — 카이 (드래곤)",
      features: [
        "금리·신용·예산 등 하루 한 가지 기초 금융 목차 안내",
        "무지출·커피값 절약을 세 번의 터치 없이 빠르게 체크",
        "시험·과제·팀플 마감 일정을 놓치지 않게 미리 알림",
      ],
      methods: [
        "한 달 용돈과 절약 목표액 설문으로 소비 과제 생성",
        "영수증·가계부 화면 캡처 인증 또는 원터치 절약 기록",
        "구글·학교 캘린더 일정(.ics) 가져오기 지원",
      ],
    },
    spirit: {
      title: "힐링 · 사주 펫 — 아라 (별정령)",
      features: [
        "한국천문연구원(KASI) 만세력과 진태양시 보정 기반 운세",
        "어려운 한자 대신 쉬운 일상 풀이와 전문가 명식표 선택 제공",
        "친구 방 방문과 방명록 기능으로 지칠 때 쉬는 공간",
      ],
      methods: [
        "서버 정밀 계산 엔진으로 날짜·간지 계산 오류 제로",
        "하루 보상 상한을 2회로 묶어 본 목표와의 균형 유지",
        "현재 100% 구현 완료 — 매일 앱을 켜는 즐거움 담당",
      ],
    },
  };

  var LLM_MODES = {
    spark: {
      title: "1차 연결 활성 · 학교 GPU 서버 (qwen3.8-27b)",
      meta: "응답 1.1초 · 동시 요청 제어로 안정 응답",
      msg: "“오늘 토익 파트5 30문제 오답 정리까지 끝냈구나! 어제 헷갈렸던 관계대명사만 내일 15분 더 보고 넘어가자.”",
    },
    ollama: {
      title: "자동 전환 · 맥북 로컬 Ollama (gemma4:e4b)",
      meta: "외부 GPU 지연 감지 즉시 로컬 엔진으로 전환 (1.8초)",
      msg: "“외부 서버가 잠시 바빠서 내 책상 위 로컬 엔진으로 바로 이어서 답했어. 이제 25분 타이머 켜고 시작해 볼까?”",
    },
    template: {
      title: "최종 안전망 · 기본 정해진 응답",
      meta: "0.02초 · AI 서버가 꺼져 있어도 서비스와 보상은 정상 유지",
      msg: "“‘미적분 예제 5문제’ 인증이 서버 원장에 안전하게 기록되었어요! 기본 보상에 인증 보너스 50%가 적립되었습니다.”",
    },
  };

  var PRESENTER_NOTES = {
    1: "【0:00~0:20】 안녕하세요, re:spec 팀입니다. 많은 학생들이 공부는 공부대로, 운동은 운동대로 따로 관리하다가 며칠 만에 지쳐 포기합니다. 저희는 목표마다 나만의 AI 펫을 두고, 웹의 2.5D 방과 맥북 바탕화면을 오가며 끝까지 함께 가는 동반자 플랫폼 re:spec을 만들고 있습니다.",
    2: "【0:20~0:50】 학생들이 포기하는 건 의지가 약해서가 아닙니다. 거창한 목표를 오늘 20분 할 일로 쪼개기 막막하고, 앱을 닫으면 시야에서 사라지며, 열심히 버텨도 남는 게 없기 때문입니다.",
    3: "【0:50~1:20】 그래서 목표별 펫, 성장하는 2.5D 방, 현실 인증을 하나로 모았습니다. 특히 만 14세 미만 법적 이슈와 UX 톤 차이를 고려해, 실제 니즈가 가장 큰 만 14세 이상 고·대학생에 집중하고 초등 모드는 추후 분리 확장하기로 정리했습니다.",
    4: "【1:20~2:00】 성실하게 만드는 UX는 네 단계입니다. 30초 설문으로 첫 퀘스트가 정해지고, 못 한 날엔 벌금 대신 난이도를 낮춰줍니다. 바탕화면 펫과 함께 인증을 쌓고, 주말엔 펫에게 한 주를 자랑하며 기억 구슬을 모읍니다.",
    5: "【2:00~2:45】 기능을 좁혀 핵심 3대 펫에 집중했습니다. 공부 펫은 목차 가이드와 타이머·폴더 감지를, 건강 펫은 사진과 걸음 수를, 경제·일정 펫은 절약과 캘린더 마감을 챙깁니다. 사주 펫은 하루 보상 상한을 둔 힐링 쉼터로 유지합니다.",
    6: "【2:45~3:25】 교육과 경제에서 AI가 문제를 잘못 내면 신뢰가 깨지므로, 서버가 검증된 표준 목차를 갖고 진도만 함께 봅니다. 화면 녹화나 상시 캡처는 프라이버시 반감 때문에 제외하고, 대신 데스크톱 앱이 지정된 공부 폴더의 수정 시각만 확인합니다.",
    7: "【3:25~4:00】 2.5D 공간과 64×64 4방향 픽셀 엔진은 이미 구현되어 있습니다. 현실 시간에 맞춰 밤이 되면 무드등이 켜지고, 행동 패턴에 따라 펫이 다르게 진화합니다.",
    8: "【4:00~4:30】 웹과 바탕화면 펫이 같은 픽셀 엔진과 단일 DB를 공유합니다. 학교 GPU 서버가 느려져도 로컬 Ollama와 기본 응답으로 자동 전환되어 발표나 실사용 중 대화가 끊기지 않습니다.",
    9: "【4:30~6:00】 지금까지 구현된 핵심 화면(2.5D 마인드 허브 → 밤 무드등과 50% 인증 → 라이브 진화 → 모바일 완료 시 바탕화면 펫 실시간 점프)을 바로 시연해 드리겠습니다.",
    10: "【6:00~6:25】 앞으로 4주간 온보딩 설문, 표준 목차, 집중 타이머와 폴더 감지, 주간 자랑 리포트를 순차 완성해 학생 파일럿 검증까지 마칠 계획입니다.",
    11: "【6:25~6:40】 혼자 버티던 목표를 같이 키우는 일상으로 바꾸는 re:spec 발표를 마치겠습니다. 감사합니다.",
  };

  var QA_ITEMS = [
    {
      q: "Q1. 초등학생까지 포함하지 않고 만 14세 이상 고·대학생으로 좁힌 이유는 무엇인가요?",
      a: "만 14세 미만은 개인정보보호법상 법정대리인 동의 절차와 보호자용 화면이 따로 필요하며, 대학생의 자격증·용돈 관리와 화면 구성도 맞지 않습니다. 먼저 니즈가 뚜렷한 만 14세 이상 학생층에서 완성도를 검증한 뒤, 보호자 연동 모드로 초등 트랙을 분리 확장할 계획입니다.",
    },
    {
      q: "Q2. 공부나 경제 분야에서 AI가 틀린 지식을 알려주면 어떻게 하나요?",
      a: "AI가 시험 문제를 직접 출제하거나 정답을 단정하지 않도록 역할을 제한했습니다. 서버가 검증된 표준 목차를 보유하고 AI는 오늘 볼 분량만 안내하며, 날짜와 포인트 계산도 전부 서버의 고정 로직이 담당합니다.",
    },
    {
      q: "Q3. 공부 폴더 파일 수정 시각을 감지하면 개인 자료가 유출되지 않나요?",
      a: "사용자가 직접 고른 1개 폴더 안에서 데스크톱 앱이 로컬로 파일 수정 시각만 확인하며, 문서나 PDF의 실제 내용은 서버로 전혀 전송하지 않습니다. 상시 화면 녹화 역시 같은 이유로 제외했습니다.",
    },
    {
      q: "Q4. 아무 사진이나 올려서 보상만 타가는 어뷰징은 어떻게 막나요?",
      a: "동일 할 일에 대해서는 서버 거래 원장에서 중복 보상을 원천 차단하며, 한 줄 회고 작성을 병행합니다. 향후에는 같은 이미지 중복 검사, 주간 자랑 갤러리 모아보기, 타이머·폴더 감지 교차 확인으로 정교화합니다.",
    },
    {
      q: "Q5. 시연이나 실사용 중 AI 서버가 느려지거나 꺼지면 어떻게 되나요?",
      a: "1차 학교 GPU 서버가 지연되면 즉시 맥북 로컬 Ollama로 자동 전환되고, 로컬 모델까지 중단될 때는 미리 준비된 안전 템플릿이 응답해 대화가 멈추지 않습니다.",
    },
    {
      q: "Q6. 포레스트(Forest)나 챌린저스 같은 기존 앱과 가장 큰 차이는 무엇인가요?",
      a: "타이머나 벌금 하나에만 의존하지 않고, 목표별 전담 AI 펫·2.5D 공간 성장·바탕화면 실시간 동반·주간 자랑 리캡을 하나로 묶어 지치지 않고 오래 가게 만든 점이 다릅니다.",
    },
  ];

  // ==================== CONTINUOUS HORIZONTAL SCROLL ENGINE ====================
  var trackEl = document.getElementById("h-track");
  var chapters = Array.prototype.slice.call(document.querySelectorAll(".chapter"));
  var parallaxNodes = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]")).map(
    function (node) {
      var section = node.closest(".chapter");
      var idx = section ? Number(section.getAttribute("data-slide")) - 1 : 0;
      var strength = Number(node.getAttribute("data-parallax")) || 0;
      return { node: node, chapterIdx: idx, strength: strength };
    }
  );

  var counterEl = document.getElementById("hud-counter");
  var progressEl = document.getElementById("hud-progress");
  var notesTitleEl = document.getElementById("notes-title");
  var notesBodyEl = document.getElementById("notes-body");
  var timelineTrack = document.getElementById("timeline-track");
  var timelineDotsEl = document.getElementById("timeline-dots");
  var dotButtons = [];

  if (timelineDotsEl) {
    for (var d = 0; d < TOTAL_CHAPTERS; d++) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "t-dot" + (d === 0 ? " is-current" : "");
      btn.setAttribute("aria-label", "챕터 " + (d + 1));
      (function (idx) {
        btn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          goToSlide(idx + 1);
        });
      })(d);
      timelineDotsEl.appendChild(btn);
      dotButtons.push(btn);
    }
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function syncChapterUi(chapterNum) {
    currentSlide = chapterNum;
    if (counterEl) counterEl.textContent = pad2(currentSlide) + " / " + pad2(TOTAL_CHAPTERS);
    dotButtons.forEach(function (b, idx) {
      b.classList.toggle("is-current", idx === currentSlide - 1);
    });
    if (notesTitleEl) {
      var title = chapters[currentSlide - 1]?.getAttribute("data-title") || "";
      notesTitleEl.textContent = "챕터 " + currentSlide + " 대본 — " + title;
    }
    if (notesBodyEl) notesBodyEl.textContent = PRESENTER_NOTES[currentSlide] || "";
    syncOverviewHighlight();
  }

  function goToSlide(num, immediate) {
    var clamped = Math.max(1, Math.min(TOTAL_CHAPTERS, Math.round(num)));
    targetProgress = clamped - 1;
    if (immediate) {
      currentProgress = targetProgress;
    }
    syncChapterUi(clamped);
    history.replaceState(null, "", "#slide-" + clamped);
  }

  function scheduleSnapAfterWheel() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(function () {
      var nearest = Math.max(1, Math.min(TOTAL_CHAPTERS, Math.round(targetProgress) + 1));
      goToSlide(nearest);
    }, 360);
  }

  // Smooth wheel / trackpad horizontal & vertical scrolling
  window.addEventListener(
    "wheel",
    function (ev) {
      if (
        document.getElementById("overview-modal")?.classList.contains("is-open") ||
        document.getElementById("qa-modal")?.classList.contains("is-open") ||
        document.getElementById("lightbox-modal")?.classList.contains("is-open")
      ) {
        return;
      }
      var delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (Math.abs(delta) < 0.5) return;
      ev.preventDefault();
      targetProgress = Math.max(0, Math.min(TOTAL_CHAPTERS - 1, targetProgress + delta * 0.0022));
      var nearest = Math.max(1, Math.min(TOTAL_CHAPTERS, Math.round(targetProgress) + 1));
      if (nearest !== currentSlide) {
        syncChapterUi(nearest);
      }
      scheduleSnapAfterWheel();
    },
    { passive: false }
  );

  // Scrubber click on bottom timeline rail
  if (timelineTrack) {
    timelineTrack.addEventListener("click", function (ev) {
      var rect = timelineTrack.getBoundingClientRect();
      var ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      goToSlide(Math.round(ratio * (TOTAL_CHAPTERS - 1)) + 1);
    });
  }

  var reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var walkTick = 0;

  function renderFrame() {
    requestAnimationFrame(renderFrame);
    var ease = reducedMotion ? 1 : 0.11;
    var diff = targetProgress - currentProgress;
    if (Math.abs(diff) < 0.0005) {
      currentProgress = targetProgress;
    } else {
      currentProgress += diff * ease;
    }

    if (trackEl) {
      trackEl.style.transform = "translate3d(" + (-currentProgress * 100).toFixed(4) + "vw, 0, 0)";
    }

    if (stage && typeof stage.setProgress === "function") {
      stage.setProgress(currentProgress);
    }

    // Subtle parallax offsets on inner elements as chapter passes center
    var vw = window.innerWidth || 1440;
    for (var i = 0; i < parallaxNodes.length; i++) {
      var p = parallaxNodes[i];
      var rel = p.chapterIdx - currentProgress;
      if (Math.abs(rel) < 1.5 && !reducedMotion) {
        var shiftPx = rel * p.strength * vw * 0.35;
        p.node.style.transform = "translate3d(" + shiftPx.toFixed(1) + "px, 0, 0)";
      } else if (reducedMotion) {
        p.node.style.transform = "";
      }
    }

    // Bottom timeline progress & walking fox sprite
    var pct = (currentProgress / (TOTAL_CHAPTERS - 1)) * 100;
    if (progressEl) progressEl.style.width = pct.toFixed(2) + "%";
    if (horizonPetEl) {
      horizonPetEl.style.left = pct.toFixed(2) + "%";
      if (Math.abs(diff) > 0.02) {
        walkTick += 1;
        var frameIdx = Math.floor(walkTick / 8) % 2;
        horizonPetEl.src =
          diff > 0
            ? frameIdx === 0
              ? companionFrames.right0
              : companionFrames.right1
            : frameIdx === 0
              ? companionFrames.left0
              : companionFrames.left1;
      } else {
        horizonPetEl.src = companionFrames.front;
      }
    }
  }
  renderFrame();

  // ==================== INTERACTIVE CONTROLLERS ====================
  var targetBox = document.getElementById("target-detail-box");
  function renderTarget(key) {
    var d = TARGET_DATA[key] || TARGET_DATA.core;
    if (!targetBox) return;
    targetBox.innerHTML =
      "<h3>" + d.title + "</h3>" +
      "<ul class='target-bullets'>" + d.points.map(function (pt) { return "<li>" + pt + "</li>"; }).join("") + "</ul>";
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

  var loopCopyEl = document.getElementById("loop-copy");
  var loopMockEl = document.getElementById("loop-mockup");
  function renderLoopStep(idx) {
    var d = LOOP_DATA[idx] || LOOP_DATA[0];
    if (loopCopyEl) {
      loopCopyEl.innerHTML =
        "<div class='loop-ghost-num'>" + d.num + "</div>" +
        "<h3>" + d.title + "</h3><p>" + d.desc + "</p>";
    }
    if (loopMockEl) {
      loopMockEl.innerHTML =
        "<img class='pixel' src='" + d.sprite + "' alt='루미' />" +
        "<div><div style='font-size:0.86rem;font-weight:700;color:#f5b841;margin-bottom:6px;'>" + d.mockTitle + "</div>" +
        "<p style='font-size:1rem;line-height:1.58;color:#f7f3ea;'>" + d.mockText + "</p></div>";
    }
    document.querySelectorAll("[data-loop]").forEach(function (b) {
      b.classList.toggle("is-active", Number(b.getAttribute("data-loop")) === idx);
    });
  }
  renderLoopStep(0);
  document.querySelectorAll("[data-loop]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderLoopStep(Number(btn.getAttribute("data-loop")));
    });
  });

  var petSpecEl = document.getElementById("pet-spec-box");
  function updateFacingButtons(facing) {
    document.querySelectorAll("[data-facing]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-facing") === facing);
    });
  }
  function renderPetSpec(species) {
    var d = PET_SPECS[species] || PET_SPECS.fox;
    if (petSpecEl) {
      petSpecEl.innerHTML =
        "<h3>" + d.title + "</h3>" +
        "<div class='pet-open-rows'>" +
        "<div class='pet-open-col'><h4>하는 일</h4><ul>" +
        d.features.map(function (f) { return "<li>" + f + "</li>"; }).join("") +
        "</ul></div>" +
        "<div class='pet-open-col'><h4>확인 방법</h4><ul>" +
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

  // Pomodoro timer
  var pomoSeconds = 25 * 60;
  var pomoRunning = false;
  var pomoInterval = null;
  var pomoDisplay = document.getElementById("pomo-display");
  var pomoToggle = document.getElementById("pomo-toggle");
  var pomoReset = document.getElementById("pomo-reset");
  function renderPomo() {
    if (!pomoDisplay) return;
    pomoDisplay.textContent = pad2(Math.floor(pomoSeconds / 60)) + ":" + pad2(pomoSeconds % 60);
  }
  if (pomoToggle) {
    pomoToggle.addEventListener("click", function () {
      pomoRunning = !pomoRunning;
      pomoToggle.textContent = pomoRunning ? "잠시 멈춤" : "집중 이어가기";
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

  // Room time & evolution
  document.querySelectorAll("[data-room-time]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-room-time]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (stage) stage.setRoomTime(btn.getAttribute("data-room-time"));
    });
  });
  document.querySelectorAll("[data-evo]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-evo]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
      if (stage) stage.triggerEvolution(Number(btn.getAttribute("data-evo")));
    });
  });

  // LLM fallback console
  var llmOutputBox = document.getElementById("llm-output-box");
  function renderLlmMode(mode) {
    var d = LLM_MODES[mode] || LLM_MODES.spark;
    if (llmOutputBox) {
      llmOutputBox.innerHTML =
        "<div style='font-size:0.92rem;font-weight:700;color:#ffe39c;'>" + d.title + "</div>" +
        "<div style='font-size:0.82rem;color:#a6b4cc;margin-top:4px;'>" + d.meta + "</div>" +
        "<p style='margin-top:16px;font-size:1.05rem;line-height:1.65;color:#f7f3ea;'>" + d.msg + "</p>";
    }
    document.querySelectorAll("[data-llm]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-llm") === mode);
    });
  }
  renderLlmMode("spark");
  document.querySelectorAll("[data-llm]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      renderLlmMode(btn.getAttribute("data-llm"));
    });
  });

  // SSE celebration trigger
  var sseTrigger = document.getElementById("sse-trigger");
  var sseBox = document.getElementById("sse-box");
  var sseStatus = document.getElementById("sse-status");
  var sseBubble = document.getElementById("sse-bubble");
  if (sseTrigger && sseBox) {
    sseTrigger.addEventListener("click", function () {
      sseBox.classList.remove("is-celebrating");
      void sseBox.offsetWidth;
      sseBox.classList.add("is-celebrating");
      if (ssePetImg) ssePetImg.src = getSprite("fox", 3, "front");
      if (sseStatus) sseStatus.textContent = "실시간 이벤트 수신 완료 — 바탕화면 펫 점프";
      if (sseBubble) {
        sseBubble.textContent = "“오답노트 인증 최고야! 50% 보너스가 더해져서 바로 다음 단계로 진화할 수 있어!”";
      }
    });
  }

  // Roadmap week highlight
  document.querySelectorAll("[data-week]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      document.querySelectorAll("[data-week]").forEach(function (b) {
        b.classList.toggle("is-active", b === btn);
      });
    });
  });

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
    overviewGrid.innerHTML = chapters
      .map(function (el) {
        var n = Number(el.getAttribute("data-slide"));
        var title = el.getAttribute("data-title") || "";
        return (
          "<button type='button' class='overview-tile' data-jump-tile='" + n + "'>" +
          "<strong>CH " + pad2(n) + "</strong><span>" + title + "</span></button>"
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

  var elapsedSec = 0;
  var timerEl = document.getElementById("hud-timer");
  setInterval(function () {
    elapsedSec += 1;
    if (timerEl) {
      timerEl.textContent = pad2(Math.floor(elapsedSec / 60)) + ":" + pad2(elapsedSec % 60);
    }
  }, 1000);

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

  window.__deckState = function () {
    return {
      currentSlide: currentSlide,
      currentProgress: currentProgress,
      targetProgress: targetProgress,
    };
  };

  var hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  if (hashMatch) {
    goToSlide(Number(hashMatch[1]), true);
  } else {
    goToSlide(1, true);
  }
})();
