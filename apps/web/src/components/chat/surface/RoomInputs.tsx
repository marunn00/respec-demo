"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChatActionDto, ChatComponentDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { haptic } from "@/components/shell/haptics";
import { searchFoodsApi, type FoodSearchItem } from "./roomHomeApi";
import { WIRE_FOODS } from "./surfaceFixtures";
import {
  TIME_QUICK_PICKS,
  buildCalendarMonthGrid,
  clampIsoDate,
  parseIsoDate,
  parseTimeHm,
  stepTimeHm,
} from "./roomTheme";
import type { SurfaceDataValue } from "./surfaceModel";
import styles from "./surface.module.css";

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];

export function DateFieldControl({
  comp,
  value,
  locked,
  onChange,
}: {
  comp: Extract<ChatComponentDto, { type: "DateField" }>;
  value: string;
  locked: boolean;
  onChange: (nextValue: string) => void;
}) {
  const uid = useId();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const initialDate = useMemo(
    () => parseIsoDate(value) ?? parseIsoDate("2026-12-06")!,
    [value]
  );
  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.monthIndex);

  useEffect(() => {
    const parsed = parseIsoDate(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.monthIndex);
    }
  }, [value]);

  const grid = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  };

  return (
    <div className={styles.dateField}>
      {comp.label ? (
        <label className={styles.fieldLabel} htmlFor={uid}>
          {comp.label}
        </label>
      ) : null}
      <div className={styles.dateRow}>
        <input
          id={uid}
          type="date"
          className={styles.dateNative}
          value={value}
          min={comp.min}
          max={comp.max}
          disabled={locked}
          aria-label={comp.label || comp.bind}
          onChange={(e) => onChange(clampIsoDate(e.target.value, comp.min, comp.max))}
        />
        <button
          type="button"
          className={styles.calendarToggle}
          disabled={locked}
          aria-expanded={calendarOpen}
          aria-label="달력 열기"
          onClick={() => setCalendarOpen((v) => !v)}
        >
          <Icon name="records" size={18} />
        </button>
      </div>
      {calendarOpen && !locked ? (
        <div
          className={styles.pixelCal}
          role="dialog"
          aria-label="날짜 고르기"
          onKeyDown={(e) => {
            if (e.key === "Escape") setCalendarOpen(false);
          }}
        >
          <div className={styles.pixelCalHead}>
            <button
              type="button"
              className={styles.pixelCalNav}
              aria-label="이전 달"
              onClick={() => shiftMonth(-1)}
            >
              ‹
            </button>
            <strong className={styles.pixelCalTitle}>
              {viewYear}.{String(viewMonth + 1).padStart(2, "0")}
            </strong>
            <button
              type="button"
              className={styles.pixelCalNav}
              aria-label="다음 달"
              onClick={() => shiftMonth(1)}
            >
              ›
            </button>
          </div>
          <div className={styles.pixelCalWeek}>
            {WEEKDAYS_KO.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className={styles.pixelCalGrid}>
            {grid.map((cell) => {
              const outOfRange =
                Boolean(comp.min && cell.iso < comp.min) ||
                Boolean(comp.max && cell.iso > comp.max);
              const selected = cell.iso === value;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={outOfRange}
                  aria-pressed={selected}
                  className={`${styles.pixelCalCell} ${!cell.inMonth ? styles.pixelCalMuted : ""} ${selected ? styles.pixelCalSelected : ""}`}
                  onClick={() => {
                    haptic("tap");
                    onChange(cell.iso);
                    setCalendarOpen(false);
                  }}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function TimeFieldControl({
  comp,
  value,
  locked,
  onChange,
}: {
  comp: Extract<ChatComponentDto, { type: "TimeField" }>;
  value: string;
  locked: boolean;
  onChange: (nextValue: string) => void;
}) {
  const stepMinutes = comp.stepMinutes ?? 10;
  const parsed = parseTimeHm(value);
  const currentHm = `${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`;

  const bump = (unit: "hour" | "minute", delta: number) => {
    if (locked) return;
    haptic("tap");
    onChange(stepTimeHm(currentHm, unit, delta, stepMinutes));
  };

  return (
    <div className={styles.timeField}>
      {comp.label ? <span className={styles.fieldLabel}>{comp.label}</span> : null}
      <div className={styles.timeSteppers}>
        <div className={styles.timeUnit}>
          <button
            type="button"
            className={styles.stepBtn}
            aria-label="시간 줄이기"
            disabled={locked}
            onClick={() => bump("hour", -1)}
          >
            −
          </button>
          <span
            className={styles.timeVal}
            role="spinbutton"
            tabIndex={locked ? -1 : 0}
            aria-label="시"
            aria-valuemin={0}
            aria-valuemax={23}
            aria-valuenow={parsed.hour}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                e.preventDefault();
                bump("hour", 1);
              } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                e.preventDefault();
                bump("hour", -1);
              }
            }}
          >
            {String(parsed.hour).padStart(2, "0")}시
          </span>
          <button
            type="button"
            className={styles.stepBtn}
            aria-label="시간 늘리기"
            disabled={locked}
            onClick={() => bump("hour", 1)}
          >
            +
          </button>
        </div>
        <span className={styles.timeColon} aria-hidden>
          :
        </span>
        <div className={styles.timeUnit}>
          <button
            type="button"
            className={styles.stepBtn}
            aria-label="분 줄이기"
            disabled={locked}
            onClick={() => bump("minute", -1)}
          >
            −
          </button>
          <span
            className={styles.timeVal}
            role="spinbutton"
            tabIndex={locked ? -1 : 0}
            aria-label="분"
            aria-valuemin={0}
            aria-valuemax={59}
            aria-valuenow={parsed.minute}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowRight") {
                e.preventDefault();
                bump("minute", 1);
              } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
                e.preventDefault();
                bump("minute", -1);
              }
            }}
          >
            {String(parsed.minute).padStart(2, "0")}분
          </span>
          <button
            type="button"
            className={styles.stepBtn}
            aria-label="분 늘리기"
            disabled={locked}
            onClick={() => bump("minute", 1)}
          >
            +
          </button>
        </div>
      </div>
      <div className={styles.timePicks} role="group" aria-label="빠른 시각 선택">
        {TIME_QUICK_PICKS.map((t) => {
          const active = currentHm === t;
          return (
            <button
              key={t}
              type="button"
              disabled={locked}
              aria-pressed={active}
              className={`${styles.choiceBtn} ${styles.timePickBtn} ${active ? styles.choiceBtnSelected : ""}`}
              onClick={() => {
                haptic("tap");
                onChange(t);
              }}
            >
              {t}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const KNOWN_FOOD_LABELS = new Map<string, string>(WIRE_FOODS.map((f) => [f.code, f.name]));

export function SearchSelectControl({
  comp,
  currentValue,
  locked,
  nickname,
  petId,
  previewMode,
  onChange,
  onOpenCustomFood,
}: {
  comp: Extract<ChatComponentDto, { type: "SearchSelect" }>;
  currentValue: SurfaceDataValue | undefined;
  locked: boolean;
  nickname?: string | null;
  petId?: number;
  previewMode?: boolean;
  onChange: (nextValue: string | string[]) => void;
  onOpenCustomFood?: (query: string) => void;
}) {
  const uid = useId();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<FoodSearchItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [labelMap, setLabelMap] = useState<Record<string, string>>({});
  const reqSeq = useRef(0);

  const selectedCodes = useMemo(() => {
    if (comp.multiple) {
      return Array.isArray(currentValue) ? currentValue.map(String).filter(Boolean) : [];
    }
    return typeof currentValue === "string" && currentValue ? [currentValue] : [];
  }, [comp.multiple, currentValue]);

  const runSearch = (q: string) => {
    const seq = ++reqSeq.current;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    searchFoodsApi(nickname || "preview", petId, q, {
      previewMode: Boolean(previewMode || !nickname),
      signal: ctrl.signal,
    })
      .then((found) => {
        if (seq !== reqSeq.current) return;
        setItems(found);
        setLabelMap((prev) => {
          const next = { ...prev };
          for (const f of found) next[f.code] = f.name;
          return next;
        });
        setActiveIdx(found.length > 0 ? 0 : -1);
      })
      .catch(() => {
        if (seq !== reqSeq.current) return;
        setError("음식 목록을 불러오지 못했어요");
      })
      .finally(() => {
        if (seq === reqSeq.current) setLoading(false);
      });
    return () => ctrl.abort();
  };

  useEffect(() => {
    if (!open) return;
    let abortFn: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      abortFn = runSearch(query);
    }, 200);
    return () => {
      window.clearTimeout(timer);
      abortFn?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open]);

  const pickItem = (item: FoodSearchItem) => {
    if (locked) return;
    haptic("tap");
    setLabelMap((prev) => ({ ...prev, [item.code]: item.name }));
    if (comp.multiple) {
      if (!selectedCodes.includes(item.code)) {
        onChange([...selectedCodes, item.code]);
      }
      setQuery("");
    } else {
      onChange(item.code);
      setQuery(item.name);
      setOpen(false);
    }
  };

  const removeCode = (code: string) => {
    if (locked) return;
    if (comp.multiple) {
      onChange(selectedCodes.filter((c) => c !== code));
    } else {
      onChange("");
      setQuery("");
    }
  };

  const displayName = (code: string) => labelMap[code] ?? KNOWN_FOOD_LABELS.get(code) ?? code;

  return (
    <div className={styles.searchSelect}>
      {comp.label ? (
        <label className={styles.fieldLabel} htmlFor={uid}>
          {comp.label}
        </label>
      ) : null}
      {selectedCodes.length > 0 ? (
        <div className={styles.chosenChips} aria-label="고른 음식">
          {selectedCodes.map((code) => (
            <span key={code} className={styles.chosenChip}>
              <span>{displayName(code)}</span>
              <button
                type="button"
                className={styles.chosenRemove}
                aria-label={`${displayName(code)} 빼기`}
                disabled={locked}
                onClick={() => removeCode(code)}
              >
                <Icon name="close" size={14} stroke={2.4} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <input
        id={uid}
        type="text"
        className={styles.textInput}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && activeIdx >= 0 ? `${listId}-opt-${activeIdx}` : undefined}
        value={query}
        placeholder={comp.placeholder || "음식 이름 검색…"}
        disabled={locked}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActiveIdx((i) => (items.length === 0 ? -1 : (i + 1) % items.length));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIdx((i) => (items.length === 0 ? -1 : (i - 1 + items.length) % items.length));
          } else if (e.key === "Enter" && open && activeIdx >= 0 && items[activeIdx]) {
            e.preventDefault();
            pickItem(items[activeIdx]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && !locked ? (
        <div id={listId} className={styles.searchResults} role="listbox" aria-label="검색 결과">
          {loading ? (
            <div className={styles.searchState}>찾는 중…</div>
          ) : error ? (
            <div className={styles.searchState}>
              <span>{error}</span>
              <button type="button" className={styles.searchRetry} onClick={() => runSearch(query)}>
                다시 찾기
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className={styles.searchEmpty}>
              <span>찾는 음식이 없어요</span>
              {onOpenCustomFood ? (
                <button
                  type="button"
                  className={styles.customFoodBtn}
                  onClick={() => {
                    setOpen(false);
                    onOpenCustomFood(query.trim());
                  }}
                >
                  직접 등록
                </button>
              ) : null}
            </div>
          ) : (
            items.map((item, idx) => {
              const isChosen = selectedCodes.includes(item.code);
              return (
                <button
                  key={item.code}
                  id={`${listId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isChosen}
                  className={`${styles.searchOpt} ${idx === activeIdx ? styles.searchOptActive : ""}`}
                  onClick={() => pickItem(item)}
                >
                  <span className={styles.searchOptName}>{item.name}</span>
                  <span className={styles.searchOptServing}>{item.servingLabel}</span>
                </button>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}

export function CupsControl({
  comp,
  locked,
  onAction,
}: {
  comp: Extract<ChatComponentDto, { type: "Cups" }>;
  locked: boolean;
  onAction?: (action: ChatActionDto, label?: string) => void;
}) {
  const total = Math.max(1, Math.min(12, Math.round(comp.total || 8)));
  const serverFilled = Math.max(0, Math.min(total, Math.round(comp.filled || 0)));
  const [optimisticBump, setOptimisticBump] = useState(0);

  useEffect(() => {
    setOptimisticBump(0);
  }, [serverFilled]);

  const filled = Math.min(total, serverFilled + optimisticBump);
  const canTap = Boolean(comp.action && onAction && !locked);

  const handleCupTap = () => {
    if (!canTap || !comp.action || !onAction) return;
    haptic("success");
    if (filled < total) setOptimisticBump((b) => b + 1);
    onAction(comp.action, "물 한 잔 마셨어");
  };

  return (
    <div className={styles.cups}>
      <div className={styles.cupsHead}>
        <span className={styles.cupsLabel}>{comp.label}</span>
        <strong className={styles.cupsCount}>
          {filled}/{total}잔
        </strong>
      </div>
      <div className={styles.cupsRow} role="group" aria-label={`${comp.label} ${filled}/${total}잔`}>
        {Array.from({ length: total }, (_, idx) => {
          const isFilled = idx < filled;
          return (
            <button
              key={idx}
              type="button"
              className={`${styles.cupBtn} ${isFilled ? styles.cupFilled : ""}`}
              disabled={!canTap}
              aria-label={`${idx + 1}번째 물컵${isFilled ? " (마심)" : " (눌러서 기록)"}`}
              aria-pressed={isFilled}
              onClick={handleCupTap}
            >
              <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden>
                <defs>
                  <clipPath id={`cup-clip-${idx}`}>
                    <path d="M4 3h14l-1.6 19a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 3Z" />
                  </clipPath>
                </defs>
                <g clipPath={`url(#cup-clip-${idx})`}>
                  <rect
                    x="3"
                    y="7"
                    width="16"
                    height="18"
                    className={styles.cupWater}
                    style={{ transform: `scaleY(${isFilled ? 1 : 0})` }}
                  />
                </g>
                <path
                  d="M4 3h14l-1.6 19a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 3Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SlotsControl({
  comp,
  locked,
  onAction,
}: {
  comp: Extract<ChatComponentDto, { type: "Slots" }>;
  locked: boolean;
  onAction?: (action: ChatActionDto, label?: string) => void;
}) {
  // Strip = a 7-day row: equal columns, one weekday character over a number, never wraps.
  if (comp.layout === "strip") {
    return (
      <div className={styles.strip} role="list" aria-label="날짜">
        {comp.items.map((item, idx) => {
          const cls = `${styles.stripDay} ${item.state === "now" ? styles.stripNow : ""} ${item.state === "done" ? styles.stripDone : ""}`;
          const body = (
            <>
              <span className={styles.stripWd}>{item.label}</span>
              <span className={styles.stripNum}>{item.caption ?? ""}</span>
              {item.icon ? <PixelIcon name={item.icon} size={16} className={styles.stripIcon} /> : null}
            </>
          );
          return (
            <div key={`${item.label}-${idx}`} role="listitem" className={styles.stripCell}>
              {item.action && onAction ? (
                <button
                  type="button"
                  className={cls}
                  disabled={locked}
                  aria-current={item.state === "now" ? "date" : undefined}
                  aria-label={`${item.label}요일 ${item.caption ?? ""}일`}
                  onClick={() => onAction(item.action!, `${item.caption ?? ""}일`)}
                >
                  {body}
                </button>
              ) : (
                <span className={cls}>{body}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className={styles.slots} role="list" aria-label="상태 띠">
      {comp.items.map((item, idx) => {
        const stateCls =
          item.state === "done"
            ? styles.slotDone
            : item.state === "now"
              ? styles.slotNow
              : styles.slotEmpty;
        const inner = (
          <>
            <span className={styles.slotTop}>
              <span className={styles.slotLabel}>{item.label}</span>
              {item.state === "done" ? (
                <PixelIcon name="check" size={12} className={styles.slotCheck} />
              ) : item.state === "now" ? (
                <span className={styles.slotNowTag}>지금</span>
              ) : null}
            </span>
            {item.caption ? <span className={styles.slotCaption}>{item.caption}</span> : null}
          </>
        );

        if (item.action && onAction) {
          return (
            <div key={`${item.label}-${idx}`} role="listitem" className={styles.slotCell}>
              <button
                type="button"
                disabled={locked}
                aria-current={item.state === "now" ? "true" : undefined}
                className={`${styles.slotItem} ${styles.slotBtn} ${stateCls}`}
                onClick={() => onAction(item.action!, item.label)}
              >
                {inner}
              </button>
            </div>
          );
        }

        return (
          <div
            key={`${item.label}-${idx}`}
            role="listitem"
            aria-current={item.state === "now" ? "true" : undefined}
            className={`${styles.slotItem} ${stateCls}`}
          >
            {inner}
          </div>
        );
      })}
    </div>
  );
}
