/**
 * First value moment (UX spec §3, 45s): right after adoption the new pet greets first (`!`), and the
 * first chat it opens leads straight to its value — today's fortune for a saju pet (when the birthday is
 * known; otherwise the chat asks for it), the photo-record chip for a meal pet.
 */
import type { ChatAutoAction } from "@/components/shell/sheetsContext";
import { isSajuCategory } from "./homeModel";

const KEY = "respec.firstValuePet";

export function markFirstValue(petId: number) {
  try {
    window.sessionStorage.setItem(KEY, String(petId));
  } catch {
    // ignore
  }
}

/** The auto action for opening this pet's chat, consumed once. */
export function consumeFirstValue(petId: number, category: string): ChatAutoAction {
  try {
    if (window.sessionStorage.getItem(KEY) !== String(petId)) return null;
    window.sessionStorage.removeItem(KEY);
  } catch {
    return null;
  }
  return isSajuCategory(category) ? "saju" : null;
}
