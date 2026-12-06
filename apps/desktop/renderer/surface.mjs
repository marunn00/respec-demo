/**
 * Plain DOM + pure model A2UI-lite renderer for the Mac desktop chat popover.
 * Supports all 13 catalog types (`Card`, `Column`, `Row`, `Text`, `Stat`, `Meter`,
 * `Timeline`, `Chips`, `Button`, `ChoicePicker`, `Stepper`, `TextField`, `Divider`).
 */

export const VALID_TYPES = new Set([
  "Card",
  "Column",
  "Row",
  "Text",
  "Stat",
  "Meter",
  "Timeline",
  "Chips",
  "Button",
  "ChoicePicker",
  "Stepper",
  "TextField",
  "Divider",
]);

const MEAL_SLOT_KO = {
  breakfast: "아침",
  lunch: "점심",
  dinner: "저녁",
  snack: "간식",
};

const SVG_NS = "http://www.w3.org/2000/svg";

const TIMELINE_PATHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  partlyCloudy: '<path d="M12 4v1.5M6.3 6.3l1.1 1.1M17.7 6.3l-1.1 1.1"/><path d="M9.5 11.5a3.2 3.2 0 1 1 5.6 1.5"/><path d="M7.5 18.5h8.8a3.2 3.2 0 0 0 .3-6.4A4.8 4.8 0 0 0 7 11.2a3.7 3.7 0 0 0 .5 7.3Z"/>',
  cloud: '<path d="M7.5 18.5h9.8a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 10a4.3 4.3 0 0 0 .6 8.5Z"/>',
  rain: '<path d="M7 14.5h9.5a3.5 3.5 0 0 0 .3-7A5.2 5.2 0 0 0 6.8 6.5a4 4 0 0 0 .2 8Z"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  drizzle: '<path d="M7 14.5h9.5a3.5 3.5 0 0 0 .3-7A5.2 5.2 0 0 0 6.8 6.5a4 4 0 0 0 .2 8Z"/><path d="M9 17.8v1.6M13 18.5v1.6M17 17.8v1.6"/>',
  snow: '<path d="M7 14.5h9.5a3.5 3.5 0 0 0 .3-7A5.2 5.2 0 0 0 6.8 6.5a4 4 0 0 0 .2 8Z"/><circle cx="9" cy="18.5" r="1"/><circle cx="13" cy="19.5" r="1"/><circle cx="17" cy="18.5" r="1"/>',
  thunder: '<path d="M7.5 14.5h1.5M15 14.5h2.3a3.7 3.7 0 0 0 .4-7.4A5.6 5.6 0 0 0 6.9 6a4.3 4.3 0 0 0 .6 8.5"/><path d="M12.5 11.5 10 16h3.5L11 21"/>',
  fog: '<path d="M4 10h16M3 14h18M5 18h14"/>',
  wind: '<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7"/>',
  umbrella: '<path d="M3.5 12a8.5 8.5 0 0 1 17 0Z"/><path d="M12 12v6.5a2 2 0 0 1-4 0"/>',
  moon: '<path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/>',
  water: '<path d="M12 3.8s6 6.4 6 10.6a6 6 0 0 1-12 0C6 10.2 12 3.8 12 3.8Z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};

const ICON_ALIASES = {
  sun: "sun",
  sunny: "sun",
  clear: "sun",
  partlycloudy: "partlyCloudy",
  partly_cloudy: "partlyCloudy",
  "partly-cloudy": "partlyCloudy",
  cloud: "cloud",
  cloudy: "cloud",
  overcast: "cloud",
  rain: "rain",
  rainy: "rain",
  drizzle: "drizzle",
  shower: "drizzle",
  snow: "snow",
  thunder: "thunder",
  storm: "thunder",
  fog: "fog",
  mist: "fog",
  wind: "wind",
  umbrella: "umbrella",
  moon: "moon",
  night: "moon",
  sparkle: "sparkle",
  water: "water",
  check: "check",
};

const MAX_TREE_DEPTH = 12;

export function normalizeAction(raw) {
  if (typeof raw === "string" && raw.trim()) {
    return { name: raw.trim() };
  }
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return null;
  const context =
    raw.context && typeof raw.context === "object" && !Array.isArray(raw.context)
      ? raw.context
      : undefined;
  return context ? { name, context } : { name };
}

export function normalizeResolved(raw) {
  if (!raw || typeof raw !== "object") return null;
  const label = typeof raw.label === "string" ? raw.label.trim() : "";
  if (!label) return null;
  const at = typeof raw.at === "string" && raw.at.trim() ? raw.at.trim() : new Date().toISOString();
  return { label, at };
}

/** Validates an incoming A2UI-lite surface and merges GET-history top-level `resolved`. */
export function normalizeSurface(rawSurface, rawResolved) {
  if (!rawSurface || typeof rawSurface !== "object") return null;
  if (rawSurface.version !== "a2ui-lite/1") return null;
  const surfaceId = typeof rawSurface.surfaceId === "string" ? rawSurface.surfaceId.trim() : "";
  const root = typeof rawSurface.root === "string" ? rawSurface.root.trim() : "";
  if (!surfaceId || !root || !Array.isArray(rawSurface.components)) return null;

  const components = rawSurface.components.filter(
    (c) => c && typeof c === "object" && typeof c.id === "string" && c.id.trim() && VALID_TYPES.has(c.type)
  );
  if (components.length === 0) return null;

  const data =
    rawSurface.data && typeof rawSurface.data === "object" && !Array.isArray(rawSurface.data)
      ? { ...rawSurface.data }
      : undefined;
  const resolved = normalizeResolved(rawSurface.resolved) ?? normalizeResolved(rawResolved);

  return {
    version: "a2ui-lite/1",
    surfaceId,
    root,
    components,
    ...(data ? { data } : {}),
    resolved: resolved ?? null,
  };
}

/**
 * Returns true iff the surface's root has at least one visible non-container descendant
 * so plain replies with degenerate/empty surfaces render nothing instead of empty shells.
 */
export function hasVisibleSurfaceContent(rawSurface) {
  const surface = normalizeSurface(rawSurface);
  if (!surface) return false;
  const byId = new Map();
  for (const c of surface.components) byId.set(c.id, c);

  const checkNode = (id, visited, depth) => {
    if (depth > MAX_TREE_DEPTH || visited.has(id)) return false;
    const comp = byId.get(id);
    if (!comp) return false;
    const nextVisited = new Set(visited);
    nextVisited.add(id);

    switch (comp.type) {
      case "Card":
      case "Column":
      case "Row":
        return (
          Array.isArray(comp.children) &&
          comp.children.some((cid) => checkNode(cid, nextVisited, depth + 1))
        );
      case "Text":
        return typeof comp.text === "string" && comp.text.trim().length > 0;
      case "Stat":
        return (
          (typeof comp.label === "string" && comp.label.trim().length > 0) ||
          (typeof comp.value === "string" && comp.value.trim().length > 0)
        );
      case "Meter":
        return (
          (typeof comp.label === "string" && comp.label.trim().length > 0) ||
          (typeof comp.value === "number" && Number.isFinite(comp.value))
        );
      case "Timeline":
        return Array.isArray(comp.items) && comp.items.length > 0;
      case "Chips":
      case "ChoicePicker":
        return Array.isArray(comp.options) && comp.options.length > 0;
      case "Button":
      case "Stepper":
        return typeof comp.label === "string" && comp.label.trim().length > 0;
      case "TextField":
        return typeof comp.bind === "string" && comp.bind.trim().length > 0;
      case "Divider":
      default:
        return false;
    }
  };

  return checkNode(surface.root, new Set(), 0);
}

export function normalizeSuggestions(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const label = typeof item.label === "string" ? item.label.trim() : "";
    const action = normalizeAction(item.action);
    if (label && action) out.push({ label, action });
  }
  return out;
}

function roundDecimal(v) {
  return Math.round(v * 1000) / 1000;
}

export function clampStepperValue(value, min, max, step = 1) {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : safeMin;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  const base = Number.isFinite(value) ? value : safeMin;
  const clamped = Math.min(safeMax, Math.max(safeMin, base));
  const steps = Math.round((clamped - safeMin) / safeStep);
  return roundDecimal(Math.min(safeMax, Math.max(safeMin, safeMin + steps * safeStep)));
}

export function formatStepperValue(value) {
  return String(roundDecimal(value));
}

export function clampMeterValue(value) {
  const safe = Number.isFinite(value) ? value : 0;
  const ratio = Math.min(1, Math.max(0, safe));
  return { ratio, percent: Math.round(ratio * 100) };
}

export function toggleChoiceValue(current, value, multiple) {
  if (!multiple) return value;
  const prev = Array.isArray(current) ? current.map(String) : [];
  return prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value];
}

export function initSurfaceData(surface) {
  const next = { ...(surface.data || {}) };
  for (const c of surface.components || []) {
    if (c.type === "Stepper" && c.bind) {
      const n = typeof next[c.bind] === "number" ? next[c.bind] : Number(next[c.bind]);
      next[c.bind] = clampStepperValue(Number.isFinite(n) ? n : c.min, c.min, c.max, c.step);
    } else if (c.type === "ChoicePicker" && c.bind) {
      if (c.multiple) {
        next[c.bind] = Array.isArray(next[c.bind]) ? next[c.bind].map(String) : [];
      } else if (typeof next[c.bind] !== "string") {
        next[c.bind] = c.options?.[0]?.value ?? "";
      }
    } else if (c.type === "TextField" && c.bind) {
      if (typeof next[c.bind] !== "string") next[c.bind] = "";
    }
  }
  return next;
}

export function deriveActionUserEcho(action, buttonLabel, data) {
  if (!action || !action.name) return null;
  const ctx = action.context || {};
  switch (action.name) {
    case "open_sheet":
      return null;
    case "send_message": {
      const t = typeof ctx.text === "string" ? ctx.text.trim() : "";
      return t || (buttonLabel || "").trim() || null;
    }
    case "set_outing_time": {
      const time = String(ctx.time ?? data?.outing_time ?? "").trim();
      return time ? `우산 알림 ${time}` : (buttonLabel || "").trim() || "외출 알림 저장";
    }
    case "log_water":
      return "물 한 잔 마셨어";
    case "submit": {
      const slot = typeof data?.slot === "string" ? data.slot : "";
      const slotKo = MEAL_SLOT_KO[slot];
      return slotKo ? `${slotKo} 기록 저장` : (buttonLabel || "").trim() || "저장";
    }
    default:
      return (buttonLabel || "").trim() || null;
  }
}

export function isResolvingAction(action) {
  return Boolean(
    action &&
      (action.name === "submit" ||
        action.name === "commitment" ||
        action.name === "set_outing_time" ||
        action.name === "log_water")
  );
}

export function defaultResolvedLabel(action, buttonLabel) {
  if (!action) return "처리했어요";
  if (action.name === "commitment") {
    const sub = String(action.context?.action || "");
    if (sub === "accept") return "수락했어요";
    if (sub === "snooze") return "조금 미뤘어요";
    if (sub === "cancel") return "취소했어요";
  }
  if (action.name === "set_outing_time") return "알림을 맞췄어요";
  if (action.name === "log_water") return "물 한 잔 기록했어요";
  if (action.name === "submit") return "저장했어요";
  return buttonLabel ? `${buttonLabel} 완료` : "처리했어요";
}

export function findLastPetSuggestions(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return [];
  const last = messages[messages.length - 1];
  if (!last || last.role === "user" || last.resolved || last.surface?.resolved) return [];
  return normalizeSuggestions(last.suggestions);
}

function createIconSvg(doc, name) {
  const key = ICON_ALIASES[String(name || "").toLowerCase()] || name;
  const pathMarkup = TIMELINE_PATHS[key];
  if (!pathMarkup || typeof doc.createElementNS !== "function") return null;
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = pathMarkup;
  return svg;
}

/**
 * Renders one A2UI-lite `ChatSurfaceDto` tree into native DOM elements styled by `chat.css`.
 */
export function renderSurfaceElement(
  rawSurface,
  { pending = false, disabled = false, onAction, doc = document } = {}
) {
  const surface = normalizeSurface(rawSurface);
  if (!surface || !doc || !hasVisibleSurfaceContent(surface)) return null;

  const byId = new Map();
  for (const c of surface.components) {
    byId.set(c.id, c);
  }

  const data = initSurfaceData(surface);
  const isResolved = Boolean(surface.resolved);
  const locked = Boolean(pending || disabled || isResolved);

  const fireAction = (action, label) => {
    if (locked || typeof onAction !== "function") return;
    onAction(action, {
      surfaceId: surface.surfaceId,
      label,
      data: { ...data },
    });
  };

  let textIdSeq = 0;

  const buildNode = (id, visited, depth) => {
    if (depth > MAX_TREE_DEPTH || visited.has(id)) return null;
    const comp = byId.get(id);
    if (!comp) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(id);

    switch (comp.type) {
      case "Card": {
        const renderedChildren = [];
        for (const cid of comp.children || []) {
          const child = buildNode(cid, nextVisited, depth + 1);
          if (child) renderedChildren.push(child);
        }
        if (renderedChildren.length === 0) return null;
        const el = doc.createElement("section");
        el.className = "a2ui-card";
        el.setAttribute("role", "region");
        el.setAttribute("aria-label", "대화 카드");
        el.setAttribute("data-surface-id", surface.surfaceId);
        el.setAttribute("data-tone", comp.tone || "neutral");
        if (pending) el.setAttribute("aria-busy", "true");
        if (isResolved) {
          el.setAttribute("data-resolved", "true");
          el.setAttribute("aria-disabled", "true");
        }
        if (pending) {
          const bar = doc.createElement("div");
          bar.className = "a2ui-pending";
          bar.setAttribute("aria-hidden", "true");
          el.appendChild(bar);
        }
        for (const child of renderedChildren) el.appendChild(child);
        if (surface.resolved) {
          const footer = doc.createElement("div");
          footer.className = "a2ui-resolved";
          footer.setAttribute("role", "status");
          const check = createIconSvg(doc, "check");
          if (check) footer.appendChild(check);
          const span = doc.createElement("span");
          span.textContent = surface.resolved.label;
          footer.appendChild(span);
          el.appendChild(footer);
        }
        return el;
      }

      case "Column": {
        const renderedChildren = [];
        for (const cid of comp.children || []) {
          const child = buildNode(cid, nextVisited, depth + 1);
          if (child) renderedChildren.push(child);
        }
        if (renderedChildren.length === 0) return null;
        const el = doc.createElement("div");
        el.className = `a2ui-col${comp.gap === "m" ? " gap-m" : ""}`;
        for (const child of renderedChildren) el.appendChild(child);
        return el;
      }

      case "Row": {
        const renderedChildren = [];
        for (const cid of comp.children || []) {
          const child = buildNode(cid, nextVisited, depth + 1);
          if (child) renderedChildren.push(child);
        }
        if (renderedChildren.length === 0) return null;
        const el = doc.createElement("div");
        el.className = `a2ui-row${comp.gap === "m" ? " gap-m" : ""}`;
        for (const child of renderedChildren) el.appendChild(child);
        return el;
      }

      case "Text": {
        const variant = comp.style || "body";
        const el = doc.createElement(variant === "title" ? "h4" : "p");
        el.className = `a2ui-text style-${variant}`;
        el.textContent = comp.text || "";
        return el;
      }

      case "Stat": {
        const el = doc.createElement("div");
        el.className = "a2ui-stat";
        const lbl = doc.createElement("span");
        lbl.className = "a2ui-stat-label";
        lbl.textContent = comp.label || "";
        const val = doc.createElement("strong");
        val.className = "a2ui-stat-value";
        val.textContent = comp.value || "";
        el.append(lbl, val);
        if (comp.hint) {
          const hint = doc.createElement("span");
          hint.className = "a2ui-stat-hint";
          hint.textContent = comp.hint;
          el.appendChild(hint);
        }
        return el;
      }

      case "Meter": {
        const { percent } = clampMeterValue(comp.value);
        const el = doc.createElement("div");
        el.className = `a2ui-meter tone-${comp.tone || "good"}`;
        const head = doc.createElement("div");
        head.className = "a2ui-meter-head";
        const lbl = doc.createElement("span");
        lbl.textContent = comp.label || "";
        const pct = doc.createElement("span");
        pct.className = "a2ui-meter-pct";
        pct.textContent = `${percent}%`;
        head.append(lbl, pct);
        const track = doc.createElement("div");
        track.className = "a2ui-meter-track";
        track.setAttribute("role", "progressbar");
        track.setAttribute("aria-label", comp.label || "진행률");
        track.setAttribute("aria-valuemin", "0");
        track.setAttribute("aria-valuemax", "100");
        track.setAttribute("aria-valuenow", String(percent));
        const fill = doc.createElement("div");
        fill.className = "a2ui-meter-fill";
        fill.style.width = `${percent}%`;
        track.appendChild(fill);
        el.append(head, track);
        return el;
      }

      case "Timeline": {
        const list = doc.createElement("div");
        list.className = "a2ui-timeline";
        list.setAttribute("role", "list");
        list.setAttribute("tabindex", "0");
        list.setAttribute("aria-label", "시간별 흐름");
        for (const item of comp.items || []) {
          const cell = doc.createElement("div");
          cell.className = `a2ui-tl-item${item.emphasis ? " is-emphasis" : ""}`;
          cell.setAttribute("role", "listitem");
          const t = doc.createElement("span");
          t.className = "a2ui-tl-time";
          t.textContent = item.time || "";
          cell.appendChild(t);
          if (item.icon) {
            const iconWrap = doc.createElement("span");
            iconWrap.className = "a2ui-tl-icon";
            iconWrap.setAttribute("aria-hidden", "true");
            const svg = createIconSvg(doc, item.icon);
            if (svg) iconWrap.appendChild(svg);
            else iconWrap.textContent = item.icon;
            cell.appendChild(iconWrap);
          }
          const lbl = doc.createElement("span");
          lbl.className = "a2ui-tl-label";
          lbl.textContent = item.label || "";
          cell.appendChild(lbl);
          list.appendChild(cell);
        }
        return list;
      }

      case "Chips": {
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-chips";
        wrap.setAttribute("role", "group");
        wrap.setAttribute("aria-label", "선택지");
        for (const opt of comp.options || []) {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "a2ui-chip";
          btn.textContent = opt.label;
          btn.disabled = locked;
          btn.addEventListener("click", () => fireAction(opt.action, opt.label));
          wrap.appendChild(btn);
        }
        return wrap;
      }

      case "Button": {
        const btn = doc.createElement("button");
        btn.type = "button";
        const primary = comp.variant !== "secondary";
        btn.className = `a2ui-btn ${primary ? "primary" : "secondary"}`;
        btn.textContent = comp.label;
        btn.disabled = locked;
        btn.addEventListener("click", () => fireAction(comp.action, comp.label));
        return btn;
      }

      case "ChoicePicker": {
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-picker";
        if (comp.label) {
          const lbl = doc.createElement("span");
          lbl.className = "a2ui-field-label";
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const list = doc.createElement("div");
        list.className = "a2ui-picker-list";
        list.setAttribute("role", comp.multiple ? "group" : "radiogroup");
        list.setAttribute("aria-label", comp.label || comp.bind);
        const btnRefs = [];

        const syncButtons = () => {
          const cur = data[comp.bind];
          for (const { opt, btn } of btnRefs) {
            const selected = comp.multiple
              ? Array.isArray(cur) && cur.map(String).includes(opt.value)
              : String(cur ?? "") === opt.value;
            btn.className = `a2ui-choice${selected ? " is-selected" : ""}`;
            if (comp.multiple) btn.setAttribute("aria-pressed", String(selected));
            else btn.setAttribute("aria-checked", String(selected));
          }
        };

        (comp.options || []).forEach((opt, idx) => {
          const btn = doc.createElement("button");
          btn.type = "button";
          btn.className = "a2ui-choice";
          btn.textContent = opt.label;
          btn.disabled = locked;
          if (!comp.multiple) btn.setAttribute("role", "radio");
          btn.addEventListener("click", () => {
            if (locked) return;
            data[comp.bind] = toggleChoiceValue(data[comp.bind], opt.value, comp.multiple);
            syncButtons();
          });
          btn.addEventListener("keydown", (e) => {
            if (locked || comp.multiple || btnRefs.length === 0) return;
            let nextIdx = -1;
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
              nextIdx = (idx + 1) % btnRefs.length;
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
              nextIdx = (idx - 1 + btnRefs.length) % btnRefs.length;
            }
            if (nextIdx >= 0) {
              e.preventDefault();
              data[comp.bind] = toggleChoiceValue(
                data[comp.bind],
                btnRefs[nextIdx].opt.value,
                false
              );
              syncButtons();
              btnRefs[nextIdx].btn.focus();
            }
          });
          btnRefs.push({ opt, btn });
          list.appendChild(btn);
        });
        syncButtons();
        wrap.appendChild(list);
        return wrap;
      }

      case "Stepper": {
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-stepper";
        const lbl = doc.createElement("span");
        lbl.className = "a2ui-stepper-label";
        lbl.textContent = comp.label;
        const ctrl = doc.createElement("div");
        ctrl.className = "a2ui-stepper-ctrl";

        const minusBtn = doc.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "a2ui-step-btn";
        minusBtn.setAttribute("aria-label", `${comp.label} 줄이기`);
        minusBtn.textContent = "−";

        const valEl = doc.createElement("span");
        valEl.className = "a2ui-stepper-val";
        valEl.setAttribute("role", "spinbutton");
        valEl.setAttribute("tabindex", locked ? "-1" : "0");
        valEl.setAttribute("aria-label", comp.label);
        valEl.setAttribute("aria-valuemin", String(comp.min));
        valEl.setAttribute("aria-valuemax", String(comp.max));
        if (locked) valEl.setAttribute("aria-disabled", "true");

        const plusBtn = doc.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "a2ui-step-btn";
        plusBtn.setAttribute("aria-label", `${comp.label} 늘리기`);
        plusBtn.textContent = "+";

        const renderVal = () => {
          const cur = clampStepperValue(Number(data[comp.bind]), comp.min, comp.max, comp.step);
          data[comp.bind] = cur;
          valEl.textContent = `${formatStepperValue(cur)}${comp.unit || ""}`;
          valEl.setAttribute("aria-valuenow", String(cur));
          valEl.setAttribute(
            "aria-valuetext",
            `${formatStepperValue(cur)}${comp.unit ? ` ${comp.unit}` : ""}`
          );
          minusBtn.disabled = locked || cur <= comp.min;
          plusBtn.disabled = locked || cur >= comp.max;
        };

        const applyDelta = (deltaSteps) => {
          if (locked) return;
          const next = clampStepperValue(
            Number(data[comp.bind]) + deltaSteps * comp.step,
            comp.min,
            comp.max,
            comp.step
          );
          if (next !== data[comp.bind]) {
            data[comp.bind] = next;
            renderVal();
          }
        };

        const bindHold = (btn, deltaSteps) => {
          let holdTimer = null;
          let repeatTimer = null;
          let pointerHandled = false;
          const stop = () => {
            if (holdTimer !== null) {
              clearTimeout(holdTimer);
              holdTimer = null;
            }
            if (repeatTimer !== null) {
              clearInterval(repeatTimer);
              repeatTimer = null;
            }
          };
          btn.addEventListener("pointerdown", (e) => {
            if (locked || (e.button !== 0 && e.pointerType === "mouse")) return;
            pointerHandled = true;
            stop();
            applyDelta(deltaSteps);
            holdTimer = setTimeout(() => {
              repeatTimer = setInterval(() => applyDelta(deltaSteps), 110);
            }, 360);
          });
          for (const ev of ["pointerup", "pointerleave", "pointercancel", "blur"]) {
            btn.addEventListener(ev, stop);
          }
          btn.addEventListener("click", () => {
            if (pointerHandled) {
              pointerHandled = false;
              return;
            }
            applyDelta(deltaSteps);
          });
        };

        bindHold(minusBtn, -1);
        bindHold(plusBtn, 1);

        valEl.addEventListener("keydown", (e) => {
          if (locked) return;
          if (e.key === "ArrowUp" || e.key === "ArrowRight") {
            e.preventDefault();
            applyDelta(1);
          } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
            e.preventDefault();
            applyDelta(-1);
          } else if (e.key === "Home") {
            e.preventDefault();
            data[comp.bind] = comp.min;
            renderVal();
          } else if (e.key === "End") {
            e.preventDefault();
            data[comp.bind] = comp.max;
            renderVal();
          }
        });

        renderVal();
        ctrl.append(minusBtn, valEl, plusBtn);
        wrap.append(lbl, ctrl);
        return wrap;
      }

      case "TextField": {
        textIdSeq += 1;
        const uid = `a2ui-tf-${surface.surfaceId}-${textIdSeq}`;
        const wrap = doc.createElement("div");
        wrap.className = "a2ui-field";
        if (comp.label) {
          const lbl = doc.createElement("label");
          lbl.className = "a2ui-field-label";
          lbl.setAttribute("for", uid);
          lbl.textContent = comp.label;
          wrap.appendChild(lbl);
        }
        const input = doc.createElement("input");
        input.id = uid;
        input.type = "text";
        input.className = "a2ui-input";
        input.value = typeof data[comp.bind] === "string" ? data[comp.bind] : "";
        if (comp.placeholder) input.placeholder = comp.placeholder;
        input.setAttribute("aria-label", comp.label || comp.placeholder || comp.bind);
        input.maxLength = 200;
        input.disabled = locked;
        input.addEventListener("input", () => {
          data[comp.bind] = input.value;
        });
        wrap.appendChild(input);
        return wrap;
      }

      case "Divider": {
        const hr = doc.createElement("hr");
        hr.className = "a2ui-divider";
        return hr;
      }

      default:
        return null;
    }
  };

  const rootComp = byId.get(surface.root);
  const el = buildNode(surface.root, new Set(), 0);
  if (!el) return null;
  if (surface.resolved && rootComp && rootComp.type !== "Card") {
    const card = doc.createElement("section");
    card.className = "a2ui-card";
    card.setAttribute("data-resolved", "true");
    card.setAttribute("data-surface-id", surface.surfaceId);
    const footer = doc.createElement("div");
    footer.className = "a2ui-resolved";
    footer.setAttribute("role", "status");
    const span = doc.createElement("span");
    span.textContent = surface.resolved.label;
    footer.appendChild(span);
    card.append(el, footer);
    return card;
  }
  return el;
}

/** Rich ?preview=1 fixture data covering all 13 catalog types, resolved state & suggestions. */
export function createDesktopPreviewState() {
  const pet = {
    id: 1,
    name: "별이",
    category: "weather",
    level: 4,
    genome: { species: "spirit", formStage: 1, paletteId: "default", rarity: "common" },
    wearables: { head: null, face: null, back: null },
  };

  const messages = [
    {
      id: 901,
      role: "assistant",
      isProactive: true,
      content: "오후 6시쯤 비 소식 있어. 우산 알림 시간 맞출래?",
      agentReason: "오후 강수 확률 70% 예보가 떠서 미리 챙겨 봤어요",
      surface: {
        version: "a2ui-lite/1",
        surfaceId: "mac-prev-weather",
        root: "card",
        data: { outing_time: "08:30" },
        components: [
          { id: "card", type: "Card", tone: "weather", children: ["col"] },
          {
            id: "col",
            type: "Column",
            gap: "s",
            children: ["cap", "tl", "row_stats", "div", "pick", "btn"],
          },
          { id: "cap", type: "Text", style: "caption", text: "성수동 · 지금 11° 흐림" },
          {
            id: "tl",
            type: "Timeline",
            items: [
              { time: "12시", label: "13° 10%", icon: "partlyCloudy" },
              { time: "15시", label: "14° 20%", icon: "cloud" },
              { time: "18시", label: "11° 70%", icon: "rain", emphasis: true },
              { time: "21시", label: "8° 60%", icon: "drizzle" },
            ],
          },
          { id: "row_stats", type: "Row", gap: "s", children: ["st1", "st2"] },
          { id: "st1", type: "Stat", label: "기온", value: "5° / 14°", hint: "일교차 9°" },
          { id: "st2", type: "Stat", label: "옷차림", value: "가벼운 코트" },
          { id: "div", type: "Divider" },
          {
            id: "pick",
            type: "ChoicePicker",
            bind: "outing_time",
            label: "우산 알림 시각",
            options: [
              { value: "08:00", label: "08:00" },
              { value: "08:30", label: "08:30" },
              { value: "18:00", label: "18:00" },
            ],
          },
          {
            id: "btn",
            type: "Button",
            label: "우산 알림 맞추기",
            variant: "primary",
            action: { name: "set_outing_time", context: {} },
          },
        ],
        resolved: null,
      },
    },
    {
      id: 902,
      role: "assistant",
      isProactive: false,
      content: "아침 먹은 것도 한 번에 정리해 둘게.",
      surface: {
        version: "a2ui-lite/1",
        surfaceId: "mac-prev-meal",
        root: "card",
        data: { slot: "lunch", portion_0: 1, memo: "" },
        components: [
          { id: "card", type: "Card", tone: "meal", children: ["col"] },
          {
            id: "col",
            type: "Column",
            gap: "s",
            children: ["t", "body", "slot_pick", "step", "memo", "meter", "chips", "act_row"],
          },
          { id: "t", type: "Text", style: "title", text: "김치볶음밥 식단 초안" },
          { id: "body", type: "Text", style: "body", text: "인분 수 고르면 바로 기록돼." },
          {
            id: "slot_pick",
            type: "ChoicePicker",
            bind: "slot",
            options: [
              { value: "breakfast", label: "아침" },
              { value: "lunch", label: "점심" },
              { value: "dinner", label: "저녁" },
            ],
          },
          {
            id: "step",
            type: "Stepper",
            bind: "portion_0",
            label: "김치볶음밥",
            min: 0.5,
            max: 2,
            step: 0.5,
            unit: "인분",
          },
          {
            id: "memo",
            type: "TextField",
            bind: "memo",
            label: "메모",
            placeholder: "예: 반만 먹었어",
          },
          {
            id: "meter",
            type: "Meter",
            label: "오늘 물 목표 6잔 중 4잔",
            value: 0.67,
            tone: "calm",
          },
          {
            id: "chips",
            type: "Chips",
            options: [
              { label: "날씨 시트", action: { name: "open_sheet", context: { sheet: "weather" } } },
              { label: "물 +1잔", action: { name: "log_water", context: {} } },
            ],
          },
          { id: "act_row", type: "Row", gap: "s", children: ["save_b", "edit_b"] },
          {
            id: "save_b",
            type: "Button",
            label: "저장",
            variant: "primary",
            action: { name: "submit", context: { formId: "meal_draft" } },
          },
          {
            id: "edit_b",
            type: "Button",
            label: "고치기",
            variant: "secondary",
            action: { name: "open_sheet", context: { sheet: "meal" } },
          },
        ],
        resolved: null,
      },
      suggestions: [
        { label: "오늘 우산 챙길까", action: { name: "send_message", context: { text: "오늘 우산 챙길까?" } } },
        { label: "물 한 잔 마셨어", action: { name: "log_water", context: {} } },
        { label: "날씨 자세히", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    },
    {
      id: 903,
      role: "assistant",
      isProactive: false,
      content: "아침 약 약속은 이미 지켰지!",
      surface: {
        version: "a2ui-lite/1",
        surfaceId: "mac-prev-done",
        root: "card",
        components: [
          { id: "card", type: "Card", tone: "saju", children: ["col"] },
          { id: "col", type: "Column", gap: "s", children: ["e", "b"] },
          { id: "e", type: "Text", style: "emphasis", text: "오늘 기운 · 차분한 정리" },
          { id: "b", type: "Text", style: "body", text: "오전에 손 댄 일을 가볍게 끝내기 좋아." },
        ],
        resolved: { label: "확인했어요", at: "2026-12-06T00:15:00.000Z" },
      },
      suggestions: [
        { label: "오늘 우산 챙길까", action: { name: "send_message", context: { text: "오늘 우산 챙길까?" } } },
        { label: "물 한 잔 마셨어", action: { name: "log_water", context: {} } },
        { label: "날씨 자세히", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    },
  ];

  return { pet, messages, suggestions: messages[2].suggestions };
}

export function simulateDesktopPreviewAction(
  { action, data, surface },
  buttonLabel
) {
  const at = new Date().toISOString();
  const label = defaultResolvedLabel(action, buttonLabel);
  const resolvedMeta = { label, at };
  const sourceSurface = surface
    ? {
        ...surface,
        data: { ...(surface.data || {}), ...(data || {}) },
        resolved: resolvedMeta,
      }
    : null;
  const sourceFields = sourceSurface
    ? { sourceSurface }
    : { sourceSurface: null, sourceResolved: resolvedMeta };

  if (action?.name === "set_outing_time") {
    const t = String(data?.outing_time || action.context?.time || "08:30");
    return {
      ok: true,
      messageId: Date.now(),
      reply: `알겠어! ${t} 전에 비 소식 있으면 바로 알려 줄게.`,
      replyParts: [`알겠어! ${t} 전에 비 소식 있으면 바로 알려 줄게.`],
      ...sourceFields,
      suggestions: [
        { label: "내일 날씨는?", action: { name: "send_message", context: { text: "내일 날씨 어때?" } } },
        { label: "날씨 시트", action: { name: "open_sheet", context: { sheet: "weather" } } },
      ],
    };
  }
  if (action?.name === "submit") {
    const p0 = data?.portion_0 ?? 1;
    return {
      ok: true,
      messageId: Date.now(),
      reply: `잘 먹었네! 김치볶음밥 ${p0}인분 저장했어.`,
      replyParts: [`잘 먹었네! 김치볶음밥 ${p0}인분 저장했어.`],
      ...sourceFields,
      suggestions: [
        { label: "물 한 잔", action: { name: "log_water", context: {} } },
      ],
    };
  }
  if (action?.name === "log_water") {
    return {
      ok: true,
      messageId: Date.now(),
      reply: "물 한 잔 기록했어. 꿀꺽!",
      replyParts: ["물 한 잔 기록했어. 꿀꺽!"],
      ...sourceFields,
    };
  }
  return {
    ok: true,
    messageId: Date.now(),
    reply: "응, 바로 챙겨 뒀어.",
    replyParts: ["응, 바로 챙겨 뒀어."],
    ...sourceFields,
  };
}
