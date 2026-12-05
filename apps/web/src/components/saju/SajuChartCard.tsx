"use client";

import { ELEMENT_COLORS, ELEMENT_SHORT_KO, FIVE_ELEMENTS, type FiveElement } from "@/lib/sajuMeta";
import type { SajuChartV2 } from "@/lib/saju/chart";
import s from "./saju.module.css";

const EL_NAME: Record<FiveElement, string> = {
  wood: "나무",
  fire: "불",
  earth: "흙",
  metal: "쇠",
  water: "물",
};

function El({ el, ch }: { el: string; ch: string }) {
  const e = el as FiveElement;
  return (
    <small>
      <span className={s.dot} style={{ background: ELEMENT_COLORS[e] }} aria-hidden />
      {ch} · {ELEMENT_SHORT_KO[e]}
    </small>
  );
}

export function FiveElementBars({ elements }: { elements: Record<FiveElement, number> }) {
  const max = Math.max(1, ...FIVE_ELEMENTS.map((e) => elements[e]));
  return (
    <ul className={s.bars} aria-label="오행 분포">
      {FIVE_ELEMENTS.map((e) => (
        <li key={e} className={s.barRow}>
          <span>
            {EL_NAME[e]}({ELEMENT_SHORT_KO[e]})
          </span>
          <span
            className={s.barTrack}
            role="meter"
            aria-valuemin={0}
            aria-valuemax={8}
            aria-valuenow={elements[e]}
            aria-label={`${EL_NAME[e]} ${elements[e]}개`}
          >
            <span
              className={s.barFill}
              style={{ width: `${(elements[e] / max) * 100}%`, background: ELEMENT_COLORS[e], display: "block" }}
            />
          </span>
          <span className={s.barValue}>{elements[e]}개</span>
        </li>
      ))}
    </ul>
  );
}

export function StrengthGauge({ score, band }: { score: number; band: string }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div className={s.cardHead}>
        <span className={s.eyebrow}>신강 · 신약</span>
        <strong style={{ fontSize: 14 }}>
          {band} · {score}
        </strong>
      </div>
      <div
        className={s.gauge}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        aria-label={`일간 세력 ${score}점, ${band}`}
      >
        <span className={s.gaugeMark} style={{ left: `${score}%` }} />
      </div>
      <div className={s.gaugeScale} aria-hidden>
        <span>신약</span>
        <span>중화</span>
        <span>신강</span>
      </div>
    </div>
  );
}

export function SajuChartCard({ chart }: { chart: SajuChartV2 }) {
  const y = chart.yongsin;
  return (
    <section className={s.card} aria-labelledby="saju-chart-title">
      <div className={s.cardHead}>
        <div>
          <p className={s.eyebrow}>
            양력 {chart.solarDate} · 음력 {chart.lunarDate.date}
            {chart.lunarDate.isLeapMonth ? "(윤)" : ""} · {chart.zodiacAnimal}
          </p>
          <h3 id="saju-chart-title" className={s.title}>
            {chart.dayMaster.stem}({chart.dayMaster.hanja}) 일간 · {chart.dayMaster.title}
          </h3>
        </div>
      </div>

      <table className={s.pillarTable}>
        <caption className={s.muted} style={{ captionSide: "bottom", textAlign: "left", paddingTop: 6 }}>
          오른쪽이 년주, 왼쪽이 시주예요. 굵은 테두리가 나(일간)예요.
        </caption>
        <thead>
          <tr>
            <th scope="col" aria-label="구분" />
            {chart.columns.map((c) => (
              <th key={c.key} scope="col">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">십성</th>
            {chart.columns.map((c) => (
              <td key={c.key} className={s.cell}>
                {c.stem?.tenGod ?? "-"}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">천간</th>
            {chart.columns.map((c) => (
              <td key={c.key}>
                {c.stem ? (
                  <div className={`${s.glyph} ${c.key === "day" ? s.glyphDay : ""}`}>
                    <b lang="zh-Hant">{c.stem.hanja}</b>
                    <El el={c.stem.element} ch={c.stem.char} />
                  </div>
                ) : (
                  <div className={`${s.glyph} ${s.unknown}`}>
                    <b>?</b>
                    <small>모름</small>
                  </div>
                )}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">지지</th>
            {chart.columns.map((c) => (
              <td key={c.key}>
                {c.branch ? (
                  <div className={s.glyph}>
                    <b lang="zh-Hant">{c.branch.hanja}</b>
                    <El el={c.branch.element} ch={c.branch.char} />
                  </div>
                ) : (
                  <div className={`${s.glyph} ${s.unknown}`}>
                    <b>?</b>
                    <small>모름</small>
                  </div>
                )}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">십성</th>
            {chart.columns.map((c) => (
              <td key={c.key} className={s.cell}>
                {c.branch?.tenGod ?? "-"}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">지장간</th>
            {chart.columns.map((c) => (
              <td key={c.key} className={s.cell}>
                {c.branch?.hiddenStems.join(" ") ?? "-"}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">12운성</th>
            {chart.columns.map((c) => (
              <td key={c.key} className={s.cell}>
                {c.branch?.twelveStage ?? "-"}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">신살</th>
            {chart.columns.map((c) => (
              <td key={c.key} className={s.cell}>
                {[...c.stars, ...(c.gongmang ? ["공망"] : [])].join(" ") || "-"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <FiveElementBars elements={chart.elements} />
      <StrengthGauge score={chart.strength.score} band={chart.strength.band} />

      <div className={s.chips} aria-label="용신">
        <span className={`${s.chip} ${s.chipAccent}`}>
          용신 {EL_NAME[y.yongsin]}({ELEMENT_SHORT_KO[y.yongsin]})
        </span>
        <span className={s.chip}>희신 {EL_NAME[y.heesin]}</span>
        <span className={s.chip}>기신 {EL_NAME[y.gisin]}</span>
        <span className={s.chip}>
          {y.method} · 신뢰도 {y.confidenceLabel}
        </span>
      </div>
      <details>
        <summary className={s.muted}>용신을 이렇게 봤어요</summary>
        <ul className={s.factors}>
          {y.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li>간단한 억부·조후 모델이라 전문가 감명과 다를 수 있어요.</li>
        </ul>
      </details>

      {chart.shinsal.length > 0 || chart.relations.length > 0 ? (
        <div style={{ display: "grid", gap: 8 }}>
          <p className={s.eyebrow}>신살 · 합충</p>
          <div className={s.chips}>
            {chart.shinsal.map((h) => (
              <span
                key={`${h.name}-${h.char}`}
                className={`${s.chip} ${h.tone === "care" ? s.chipCare : s.chipGood}`}
                title={h.easy}
              >
                {h.name} · {h.positions.join("·")}
              </span>
            ))}
            {chart.relations.map((r, i) => (
              <span
                key={`${r.kind}-${r.chars}-${i}`}
                className={`${s.chip} ${r.tone === "good" ? s.chipGood : r.tone === "caution" ? s.chipCare : ""}`}
                title={r.easy}
              >
                {r.chars} {r.kind}
              </span>
            ))}
          </div>
          <p className={s.muted}>
            공망 {chart.gongmang.branches.join("·")} ({chart.gongmang.sun})
            {chart.gongmang.positions.length > 0 ? ` · ${chart.gongmang.positions.join("·")}` : ""}
          </p>
        </div>
      ) : null}

      {chart.notes.length > 0 ? (
        <ul className={s.factors}>
          {chart.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
