"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChatActionDto, ChatComponentDto, ChatSurfaceDto } from "@/lib/contracts";
import { Icon } from "@/components/shell/Icon";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { pixelIconKey } from "@/components/shell/pixelIcons";
import { haptic } from "@/components/shell/haptics";
import {
  buildComponentIndex,
  clampMeterValue,
  clampStepperValue,
  formatStepperValue,
  hasVisibleSurfaceContent,
  initSurfaceData,
  isChoiceSelected,
  normalizeTimelineIcon,
  stepValue,
  toggleChoiceValue,
  type SurfaceDataMap,
} from "./surfaceModel";
import {
  CupsControl,
  DateFieldControl,
  SearchSelectControl,
  SlotsControl,
  TimeFieldControl,
} from "./RoomInputs";
import styles from "./surface.module.css";

export interface SurfaceActionPayload {
  surfaceId: string;
  label?: string;
  data: SurfaceDataMap;
}

export interface SurfaceRendererProps {
  surface: ChatSurfaceDto;
  pending?: boolean;
  disabled?: boolean;
  nickname?: string | null;
  petId?: number;
  previewMode?: boolean;
  variant?: "message" | "board" | "tool";
  onOpenCustomFood?: (query: string) => void;
  onAction: (action: ChatActionDto, payload: SurfaceActionPayload) => void;
}

const MAX_TREE_DEPTH = 12;

function StepperControl({
  comp,
  value,
  locked,
  onChange,
}: {
  comp: Extract<ChatComponentDto, { type: "Stepper" }>;
  value: number;
  locked: boolean;
  onChange: (nextValue: number) => void;
}) {
  const valueRef = useRef(value);
  valueRef.current = value;

  const holdTimerRef = useRef<number | null>(null);
  const repeatTimerRef = useRef<number | null>(null);
  const pointerHandledRef = useRef(false);

  const stopRepeat = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (repeatTimerRef.current !== null) {
      window.clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
  };

  useEffect(() => stopRepeat, []);

  const applyDelta = (deltaSteps: number) => {
    const next = stepValue(valueRef.current, deltaSteps, comp.min, comp.max, comp.step);
    if (next !== valueRef.current) {
      valueRef.current = next;
      haptic("tap");
      onChange(next);
    }
  };

  const startHold = (deltaSteps: number, e: React.PointerEvent<HTMLButtonElement>) => {
    if (locked) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointerHandledRef.current = true;
    stopRepeat();
    applyDelta(deltaSteps);
    holdTimerRef.current = window.setTimeout(() => {
      repeatTimerRef.current = window.setInterval(() => applyDelta(deltaSteps), 110);
    }, 360);
  };

  const handleClick = (deltaSteps: number) => {
    if (pointerHandledRef.current) {
      pointerHandledRef.current = false;
      return;
    }
    if (!locked) applyDelta(deltaSteps);
  };

  const unitSuffix = comp.unit ? ` ${comp.unit}` : "";
  const formatted = `${formatStepperValue(value)}${comp.unit ? comp.unit : ""}`;
  const atMin = value <= comp.min;
  const atMax = value >= comp.max;

  const onSpinKeyDown = (e: React.KeyboardEvent<HTMLSpanElement>) => {
    if (locked) return;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") {
      e.preventDefault();
      applyDelta(1);
    } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
      e.preventDefault();
      applyDelta(-1);
    } else if (e.key === "Home") {
      e.preventDefault();
      const m = clampStepperValue(comp.min, comp.min, comp.max, comp.step);
      if (m !== valueRef.current) onChange(m);
    } else if (e.key === "End") {
      e.preventDefault();
      const m = clampStepperValue(comp.max, comp.min, comp.max, comp.step);
      if (m !== valueRef.current) onChange(m);
    }
  };

  return (
    <div className={styles.stepper}>
      <span className={styles.stepperLabel}>{comp.label}</span>
      <div className={styles.stepperCtrl}>
        <button
          type="button"
          className={styles.stepBtn}
          aria-label={`${comp.label} 줄이기`}
          disabled={locked || atMin}
          onPointerDown={(e) => startHold(-1, e)}
          onPointerUp={stopRepeat}
          onPointerLeave={stopRepeat}
          onPointerCancel={stopRepeat}
          onBlur={stopRepeat}
          onClick={() => handleClick(-1)}
        >
          −
        </button>
        <span
          className={styles.stepperValue}
          role="spinbutton"
          tabIndex={locked ? -1 : 0}
          aria-label={comp.label}
          aria-valuemin={comp.min}
          aria-valuemax={comp.max}
          aria-valuenow={value}
          aria-valuetext={`${formatStepperValue(value)}${unitSuffix}`}
          aria-disabled={locked || undefined}
          onKeyDown={onSpinKeyDown}
        >
          {formatted}
        </span>
        <button
          type="button"
          className={styles.stepBtn}
          aria-label={`${comp.label} 늘리기`}
          disabled={locked || atMax}
          onPointerDown={(e) => startHold(1, e)}
          onPointerUp={stopRepeat}
          onPointerLeave={stopRepeat}
          onPointerCancel={stopRepeat}
          onBlur={stopRepeat}
          onClick={() => handleClick(1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

function TextFieldControl({
  comp,
  value,
  locked,
  onChange,
}: {
  comp: Extract<ChatComponentDto, { type: "TextField" }>;
  value: string;
  locked: boolean;
  onChange: (nextValue: string) => void;
}) {
  const uid = useId();
  return (
    <div className={styles.textField}>
      {comp.label ? (
        <label className={styles.fieldLabel} htmlFor={uid}>
          {comp.label}
        </label>
      ) : null}
      <input
        id={uid}
        type="text"
        className={styles.textInput}
        value={value}
        placeholder={comp.placeholder}
        aria-label={comp.label || comp.placeholder || comp.bind}
        disabled={locked}
        maxLength={200}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function ChoicePickerControl({
  comp,
  currentValue,
  locked,
  onToggle,
}: {
  comp: Extract<ChatComponentDto, { type: "ChoicePicker" }>;
  currentValue: SurfaceDataMap[string] | undefined;
  locked: boolean;
  onToggle: (value: string) => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const labelId = useId();

  const onRadioKeyDown = (idx: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (locked || comp.multiple || comp.options.length === 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % comp.options.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + comp.options.length) % comp.options.length;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      onToggle(comp.options[nextIdx].value);
      const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>("button");
      buttons?.[nextIdx]?.focus();
    }
  };

  return (
    <div className={styles.picker}>
      {comp.label ? (
        <span id={labelId} className={styles.fieldLabel}>
          {comp.label}
        </span>
      ) : null}
      <div
        ref={listRef}
        className={styles.pickerList}
        role={comp.multiple ? "group" : "radiogroup"}
        aria-labelledby={comp.label ? labelId : undefined}
        aria-label={comp.label ? undefined : comp.bind}
      >
        {comp.options.map((opt, idx) => {
          const selected = isChoiceSelected(currentValue, opt.value, comp.multiple);
          return (
            <button
              key={opt.value}
              type="button"
              role={comp.multiple ? undefined : "radio"}
              aria-checked={comp.multiple ? undefined : selected}
              aria-pressed={comp.multiple ? selected : undefined}
              disabled={locked}
              className={`${styles.choiceBtn} ${selected ? styles.choiceBtnSelected : ""}`}
              onKeyDown={(e) => onRadioKeyDown(idx, e)}
              onClick={() => onToggle(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Native React renderer for an A2UI-lite `ChatSurfaceDto` tree attached to a pet bubble. */
export function SurfaceRenderer({
  surface,
  pending = false,
  disabled = false,
  nickname,
  petId,
  previewMode = false,
  variant = "message",
  onOpenCustomFood,
  onAction,
}: SurfaceRendererProps) {
  const [data, setData] = useState<SurfaceDataMap>(() => initSurfaceData(surface));
  const surfaceVersionKey = `${surface.surfaceId}:${surface.resolved?.at ?? ""}`;

  useEffect(() => {
    setData(initSurfaceData(surface));
    // Re-sync local form state only when surface identity or resolution changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceVersionKey]);

  const byId = useMemo(() => buildComponentIndex(surface.components), [surface.components]);
  if (!hasVisibleSurfaceContent(surface)) return null;
  const isResolved = Boolean(surface.resolved);
  const isLocked = Boolean(pending || disabled || isResolved);

  const fireAction = (action: ChatActionDto, label?: string) => {
    if (isLocked) return;
    onAction(action, {
      surfaceId: surface.surfaceId,
      label,
      data: { ...data },
    });
  };

  const renderNode = (
    id: string,
    visited: Set<string>,
    depth: number
  ): React.ReactNode => {
    if (depth > MAX_TREE_DEPTH || visited.has(id)) return null;
    const comp = byId.get(id);
    if (!comp) return null;

    const nextVisited = new Set(visited);
    nextVisited.add(id);

    const renderChildren = (childIds: string[], opts: { groupFacts?: boolean } = {}) => {
      const out: React.ReactElement[] = [];
      let facts: Extract<ChatComponentDto, { type: "Stat" }>[] = [];
      const flushFacts = () => {
        if (facts.length === 0) return;
        const group = facts;
        facts = [];
        out.push(
          <dl key={`facts-${group[0].id}`} className={styles.facts} data-count={group.length}>
            {group.map((f, i) => (
              <div key={f.id} className={`${styles.fact} ${i === 0 && group.length > 1 ? styles.factLead : ""}`}>
                <dt className={styles.factLabel}>{f.label}</dt>
                <dd className={styles.factValue}>
                  {f.value}
                  {f.hint ? <span className={styles.factHint}>{f.hint}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        );
      };
      for (const cid of childIds) {
        const c = byId.get(cid);
        if (opts.groupFacts && c && c.type === "Stat" && !visited.has(cid)) {
          facts.push(c);
          continue;
        }
        flushFacts();
        const rendered = renderNode(cid, nextVisited, depth + 1);
        if (!rendered) continue;
        // Consecutive steppers (년·월·일) sit side by side in one row.
        if (c && c.type === "Stepper") {
          const prev = out[out.length - 1];
          if (prev && prev.key?.toString().startsWith("steps-")) {
            const kids = React.Children.toArray((prev.props as { children: React.ReactNode }).children);
            out[out.length - 1] = (
              <div key={prev.key as string} className={styles.stepperRow}>
                {kids}
                <React.Fragment key={cid}>{rendered}</React.Fragment>
              </div>
            );
          } else {
            out.push(
              <div key={`steps-${cid}`} className={styles.stepperRow}>
                <React.Fragment key={cid}>{rendered}</React.Fragment>
              </div>
            );
          }
          continue;
        }
        out.push(<React.Fragment key={cid}>{rendered}</React.Fragment>);
      }
      flushFacts();
      return out;
    };

    switch (comp.type) {
      case "Card": {
        const children = renderChildren(comp.children, { groupFacts: true });
        if (children.length === 0) return null;
        return (
          <section
            className={`${styles.card} ${variant === "board" ? styles.cardBoard : variant === "tool" ? styles.cardTool : ""}`}
            role="region"
            aria-label={variant === "board" ? "오늘 판" : variant === "tool" ? "도구 카드" : "대화 카드"}
            aria-busy={pending || undefined}
            aria-disabled={isResolved || undefined}
            data-surface-id={surface.surfaceId}
            data-tone={comp.tone ?? "neutral"}
            data-variant={variant}
            data-resolved={isResolved ? "true" : undefined}
          >
            {pending ? <div className={styles.pendingBar} aria-hidden /> : null}
            {children}
            {surface.resolved ? (
              <div className={styles.resolvedFooter} role="status">
                <PixelIcon name="check" size={12} />
                <span>{surface.resolved.label}</span>
              </div>
            ) : null}
          </section>
        );
      }

      case "Column": {
        const children = renderChildren(comp.children, { groupFacts: true });
        if (children.length === 0) return null;
        return (
          <div className={`${styles.column} ${comp.gap === "m" ? styles.columnGapM : ""}`}>
            {children}
          </div>
        );
      }

      case "Row": {
        // In a message card, a row of facts reads better as one list than as tiles; boards keep tiles.
        const allStats = comp.children.length > 1 && comp.children.every((cid) => byId.get(cid)?.type === "Stat");
        if (allStats && variant === "message") {
          const facts = renderChildren(comp.children, { groupFacts: true });
          return facts.length > 0 ? <>{facts}</> : null;
        }
        const children = renderChildren(comp.children);
        if (children.length === 0) return null;
        return (
          <div className={`${styles.row} ${comp.gap === "m" ? styles.rowGapM : ""}`}>
            {children}
          </div>
        );
      }

      case "Text": {
        const variant = comp.style ?? "body";
        const cls = `${styles.text} ${styles[`text_${variant}`] ?? styles.text_body}`;
        if (variant === "title") return <h4 className={cls}>{comp.text}</h4>;
        return <p className={cls}>{comp.text}</p>;
      }

      case "Stat":
        return (
          <div className={styles.stat}>
            <span className={styles.statLabel}>{comp.label}</span>
            <strong className={styles.statValue}>{comp.value}</strong>
            {comp.hint ? <span className={styles.statHint}>{comp.hint}</span> : null}
          </div>
        );

      case "Meter": {
        const { percent } = clampMeterValue(comp.value);
        const toneCls = styles[`meter_${comp.tone ?? "good"}`] ?? "";
        return (
          <div className={`${styles.meter} ${toneCls}`}>
            <div className={styles.meterHead}>
              <span>{comp.label}</span>
              <span className={styles.meterPercent}>{percent}%</span>
            </div>
            <div
              className={styles.meterTrack}
              role="progressbar"
              aria-label={comp.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <div className={styles.meterFill} style={{ transform: `scaleX(${percent / 100})` }} />
            </div>
          </div>
        );
      }

      case "Timeline":
        return (
          <div
            className={styles.timeline}
            role="list"
            tabIndex={0}
            aria-label="시간별 흐름"
          >
            {comp.items.map((item, idx) => {
              const { iconName, fallbackText } = normalizeTimelineIcon(item.icon);
              return (
                <div
                  key={`${item.time}-${idx}`}
                  role="listitem"
                  className={`${styles.timelineItem} ${item.emphasis ? styles.timelineItemEmphasis : ""}`}
                >
                  <span className={styles.timelineTime}>{item.time}</span>
                  {iconName || fallbackText ? (
                    <span className={styles.timelineIcon} aria-hidden>
                      {iconName && pixelIconKey(iconName) ? (
                        <PixelIcon name={iconName} size={18} />
                      ) : iconName ? (
                        <Icon name={iconName as never} size={18} stroke={1.9} />
                      ) : (
                        fallbackText
                      )}
                    </span>
                  ) : null}
                  <span className={styles.timelineLabel}>{item.label}</span>
                </div>
              );
            })}
          </div>
        );

      case "Chips":
        // Tiles: 2×2 big picks that act at once (no confirm button).
        if (comp.layout === "tiles") {
          return (
            <div className={styles.tiles} role="group" aria-label="고르기">
              {comp.options.map((opt, idx) => (
                <button
                  key={`${opt.label}-${idx}`}
                  type="button"
                  className={styles.tile}
                  disabled={isLocked}
                  onClick={() => fireAction(opt.action, opt.label)}
                >
                  {opt.icon ? <PixelIcon name={opt.icon} size={32} className={styles.tileIcon} /> : null}
                  <span className={styles.tileLabel}>{opt.label}</span>
                </button>
              ))}
            </div>
          );
        }
        // Inside a reply card the chips repeat the suggestions shown under the message: drop them.
        if (variant === "message" && depth > 0) return null;
        return (
          <div className={`${styles.chips} ${depth > 0 ? styles.chipsInCard : ""}`} role="group" aria-label="이어서 보기">
            {comp.options.map((opt, idx) => (
              <button
                key={`${opt.label}-${opt.action.name}-${idx}`}
                type="button"
                className={styles.chip}
                disabled={isLocked}
                onClick={() => fireAction(opt.action, opt.label)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        );

      case "Button": {
        const primary = comp.variant !== "secondary";
        return (
          <button
            type="button"
            className={`${styles.btn} ${primary ? styles.btnPrimary : styles.btnSecondary}`}
            disabled={isLocked}
            onClick={() => fireAction(comp.action, comp.label)}
          >
            {comp.label}
          </button>
        );
      }

      case "ChoicePicker":
        return (
          <ChoicePickerControl
            comp={comp}
            currentValue={data[comp.bind]}
            locked={isLocked}
            onToggle={(val) =>
              setData((prev) => ({
                ...prev,
                [comp.bind]: toggleChoiceValue(prev[comp.bind], val, comp.multiple),
              }))
            }
          />
        );

      case "Stepper": {
        const currentRaw = data[comp.bind];
        const currentNum = clampStepperValue(
          typeof currentRaw === "number" ? currentRaw : Number(currentRaw ?? comp.min),
          comp.min,
          comp.max,
          comp.step
        );
        return (
          <StepperControl
            comp={comp}
            value={currentNum}
            locked={isLocked}
            onChange={(nextVal) =>
              setData((prev) => ({
                ...prev,
                [comp.bind]: nextVal,
              }))
            }
          />
        );
      }

      case "TextField":
        return (
          <TextFieldControl
            comp={comp}
            value={typeof data[comp.bind] === "string" ? String(data[comp.bind]) : ""}
            locked={isLocked}
            onChange={(nextVal) =>
              setData((prev) => ({
                ...prev,
                [comp.bind]: nextVal,
              }))
            }
          />
        );

      case "DateField":
        return (
          <DateFieldControl
            comp={comp}
            value={typeof data[comp.bind] === "string" ? String(data[comp.bind]) : ""}
            locked={isLocked}
            onChange={(nextVal) =>
              setData((prev) => ({
                ...prev,
                [comp.bind]: nextVal,
              }))
            }
          />
        );

      case "TimeField":
        return (
          <TimeFieldControl
            comp={comp}
            value={typeof data[comp.bind] === "string" ? String(data[comp.bind]) : "08:30"}
            locked={isLocked}
            onChange={(nextVal) =>
              setData((prev) => ({
                ...prev,
                [comp.bind]: nextVal,
              }))
            }
          />
        );

      case "SearchSelect":
        return (
          <SearchSelectControl
            comp={comp}
            currentValue={data[comp.bind]}
            locked={isLocked}
            nickname={nickname}
            petId={petId}
            previewMode={previewMode}
            onOpenCustomFood={onOpenCustomFood}
            onChange={(nextVal) =>
              setData((prev) => ({
                ...prev,
                [comp.bind]: nextVal,
              }))
            }
          />
        );

      case "Cups":
        return (
          <CupsControl
            comp={comp}
            locked={isLocked}
            onAction={fireAction}
          />
        );

      case "Slots":
        return (
          <SlotsControl
            comp={comp}
            locked={isLocked}
            onAction={fireAction}
          />
        );

      case "Divider":
        return <hr className={styles.divider} />;

      default:
        return null;
    }
  };

  const rootComp = byId.get(surface.root);
  const tree = renderNode(surface.root, new Set<string>(), 0);
  if (!tree) return null;
  if (surface.resolved && rootComp && rootComp.type !== "Card") {
    return (
      <div className={styles.card} data-resolved="true" data-surface-id={surface.surfaceId}>
        {tree}
        <div className={styles.resolvedFooter} role="status">
          <PixelIcon name="check" size={12} />
          <span>{surface.resolved.label}</span>
        </div>
      </div>
    );
  }
  return <>{tree}</>;
}
