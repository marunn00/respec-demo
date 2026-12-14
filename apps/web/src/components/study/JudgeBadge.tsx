/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/web/src/components/JudgeBadge.tsx).
 * 지금 판단이 어디서 처리되는지 보여 준다 (색에만 의존하지 않도록 글자로).
 * Their gpu/ollama/template labels map onto our local chain (Raon → Ollama → 규칙 템플릿).
 */
import React from "react";
import type { StudySourceDto } from "@/lib/apiClient";
import { SOURCE_DETAIL, SOURCE_LABEL } from "./studyModel";
import styles from "./studySheet.module.css";

export function JudgeBadge({ source }: { source?: StudySourceDto | null }) {
  if (!source) return null;
  const model = source === "raon" || source === "ollama" || source === "spark-qwen";
  return (
    <span className={`${styles.judge} ${model ? styles.judgeModel : ""}`} title={SOURCE_DETAIL[source]}>
      <span aria-hidden className={styles.judgeDot} />
      판단: {SOURCE_LABEL[source]}
      <span className={styles.visuallyHidden}>. {SOURCE_DETAIL[source]}</span>
    </span>
  );
}
