import { describe, expect, it } from "vitest";
import { shortcutFor } from "@/components/shell/shortcuts";
import { isPlainClick } from "@/components/shell/viewTransition";

const body = { tagName: "BODY" };

describe("keyboard shortcuts (web/PC)", () => {
  it("1–4 switch tabs in rail order", () => {
    expect(shortcutFor({ key: "1", target: body })).toEqual({ kind: "tab", href: "/home" });
    expect(shortcutFor({ key: "2", target: body })).toEqual({ kind: "tab", href: "/inbox" });
    expect(shortcutFor({ key: "3", target: body })).toEqual({ kind: "tab", href: "/records" });
    expect(shortcutFor({ key: "4", target: body })).toEqual({ kind: "tab", href: "/me" });
  });
  it("/ focuses chat", () => {
    expect(shortcutFor({ key: "/", target: body })).toEqual({ kind: "focusChat" });
  });
  it("ignored while typing or with modifiers", () => {
    expect(shortcutFor({ key: "1", target: { tagName: "INPUT" } })).toBeNull();
    expect(shortcutFor({ key: "/", target: { tagName: "TEXTAREA" } })).toBeNull();
    expect(shortcutFor({ key: "2", target: { tagName: "DIV", isContentEditable: true } })).toBeNull();
    expect(shortcutFor({ key: "1", metaKey: true, target: body })).toBeNull();
    expect(shortcutFor({ key: "x", target: body })).toBeNull();
  });
  it("view transitions only intercept plain left clicks", () => {
    const base = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    expect(isPlainClick(base)).toBe(true);
    expect(isPlainClick({ ...base, metaKey: true })).toBe(false);
    expect(isPlainClick({ ...base, button: 1 })).toBe(false);
  });
});
