/**
 * OpenClaw 연동 인터페이스
 * 환경변수 OPENCLAW_URL로 호출, 8초 타임아웃, 실패 시 폴백 메시지 반환
 */

const FALLBACK_MESSAGES = [
  "오늘도 열심히 하고 있구나! 화이팅 🎯",
  "목표를 향해 한 걸음씩 나아가고 있어 💪",
  "꾸준히 하는 네 모습이 멋져 ✨",
];

export interface OpenClawResponse {
  reply: string;
  shouldCreateQuest?: boolean;
  questTitle?: string;
  shouldCompleteQuest?: boolean;
}

/**
 * OpenClaw에 메시지를 전송하고 응답 받기
 * @param nickname 사용자 닉네임
 * @param message 사용자 메시지
 * @returns 펫 응답 텍스트
 */
export async function callOpenClaw(
  nickname: string,
  message: string
): Promise<OpenClawResponse> {
  const openclawUrl = process.env.OPENCLAW_URL;

  // OpenClaw URL이 없거나 연결 전이면 폴백 메시지 반환
  if (!openclawUrl || openclawUrl === "http://localhost:3002") {
    const fallbackReply =
      FALLBACK_MESSAGES[Math.floor(Math.random() * FALLBACK_MESSAGES.length)];
    return { reply: fallbackReply };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(openclawUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        nickname,
        message,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`OpenClaw responded with status ${response.status}`);
    }

    const data = await response.json();
    return {
      reply: data.reply || FALLBACK_MESSAGES[0],
      shouldCreateQuest: data.shouldCreateQuest,
      questTitle: data.questTitle,
      shouldCompleteQuest: data.shouldCompleteQuest,
    };
  } catch (error) {
    // 타임아웃이나 연결 실패 시 폴백 메시지
    console.warn("OpenClaw call failed:", error);
    const fallbackReply =
      FALLBACK_MESSAGES[Math.floor(Math.random() * FALLBACK_MESSAGES.length)];
    return { reply: fallbackReply };
  }
}
