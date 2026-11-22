/**
 * OpenClaw 호환 래퍼
 * 가짜 HTTP 호출은 제거되었으며, pet-chat 의 callPet 을 위임 호출합니다.
 */
import { callPet, FALLBACK_REPLY } from "./pet-chat";

export interface OpenClawResponse {
  reply: string;
}

export async function callOpenClaw(
  nickname: string,
  message: string
): Promise<OpenClawResponse> {
  const result = await callPet(nickname, message);
  return {
    reply: result.reply || FALLBACK_REPLY,
  };
}
