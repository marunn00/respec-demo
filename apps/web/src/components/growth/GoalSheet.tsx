"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  completeTask,
  createGoalPlan,
  createPetTask,
  deleteTask,
  formatApiError,
  getPetPlan,
} from "@/lib/apiClient";
import type { GoalPlanSummary } from "@/lib/llm/agent";
import type { TaskSummary } from "@/lib/tasks";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { useVillage } from "@/components/home/VillageProvider";
import styles from "./growthSheet.module.css";

/** Native Sea-Glass sheet for non-meal goal pets (study/cert/travel/bucket/custom). */
export function GoalSheet({
  open,
  petId,
  onClose,
}: {
  open: boolean;
  petId: number | null;
  onClose: () => void;
}) {
  const { nickname, pets, refresh } = useSession();
  const village = useVillage();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets.find((p) => p.track === "goal" && p.category !== "meal") ?? null;

  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<GoalPlanSummary | null>(null);
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [goalInput, setGoalInput] = useState("");
  const [newTask, setNewTask] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!nickname || !pet) return;
    setLoading(true);
    try {
      const res = await getPetPlan(nickname, pet.id);
      setPlan(res.plan);
      setTasks(res.tasks);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setLoading(false);
    }
  }, [nickname, pet, toast]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, pet?.id, load]);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname || !pet || !newTask.trim()) return;
    setBusy("add");
    try {
      await createPetTask(nickname, pet.id, { title: newTask.trim(), difficulty: 1 });
      setNewTask("");
      await load();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const doneCount = tasks.filter((t) => t.status === "done").length;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snaps={[0.92]}
      title={pet ? `${pet.name}의 목표` : "할 일 · 목표"}
      ariaLabel="할 일 · 목표"
    >
      {!pet ? (
        <div className={styles.card}>
          <p className={styles.mutedNote}>목표 펫을 먼저 선택해 주세요.</p>
        </div>
      ) : loading && tasks.length === 0 ? (
        <div className={styles.sheet}>
          <Skeleton height={88} radius={22} />
          <Skeleton height={160} radius={22} />
        </div>
      ) : (
        <div className={styles.sheet}>
          {plan ? (
            <div className={styles.card}>
              <div className={styles.rowBetween}>
                <span className={styles.eyebrow}>진행 중인 목표</span>
                <span className={styles.badgeBrand}>
                  {doneCount}/{tasks.length} 완료
                </span>
              </div>
              <h3 className={styles.petName}>{plan.goalTitle}</h3>
            </div>
          ) : (
            <form
              className={styles.card}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nickname || !goalInput.trim()) return;
                setBusy("plan");
                try {
                  await createGoalPlan(nickname, pet.id, { goalTitle: goalInput.trim() });
                  setGoalInput("");
                  await load();
                } catch (err) {
                  toast.show(formatApiError(err), "error");
                } finally {
                  setBusy(null);
                }
              }}
            >
              <span className={styles.eyebrow}>새 목표 정하기</span>
              <input
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                placeholder="예: 매일 영단어 20개 보기"
                style={{
                  minHeight: 46,
                  padding: "0 14px",
                  borderRadius: 14,
                  border: "1.5px solid var(--line-2)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                }}
              />
              <button type="submit" className="rs-btn rs-btn--primary rs-btn--sm" disabled={busy === "plan" || !goalInput.trim()}>
                {busy === "plan" ? "계획 세우는 중…" : "목표 만들기"}
              </button>
            </form>
          )}

          <div className={styles.card}>
            <span className={styles.eyebrow}>오늘 할 일</span>
            <form onSubmit={addTask} style={{ display: "flex", gap: 8 }}>
              <input
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                placeholder="작은 할 일 추가하기"
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 46,
                  padding: "0 14px",
                  borderRadius: 14,
                  border: "1.5px solid var(--line-2)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                }}
              />
              <button type="submit" className="rs-btn rs-btn--soft rs-btn--sm" disabled={busy === "add" || !newTask.trim()}>
                추가
              </button>
            </form>

            {tasks.length === 0 ? (
              <p className={styles.mutedNote}>아직 할 일이 없어요. 오늘 해 볼 작은 일 하나를 적어 볼까요?</p>
            ) : (
              <ul className={styles.list}>
                {tasks.map((task) => {
                  const done = task.status === "done";
                  return (
                    <li key={task.id} className={styles.listItem}>
                      <div className={styles.listText}>
                        <strong style={{ textDecoration: done ? "line-through" : "none", opacity: done ? 0.65 : 1 }}>
                          {task.title}
                        </strong>
                        <small>{done ? "완료됨" : `완료 시 +${task.points}P`}</small>
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        {!done ? (
                          <button
                            type="button"
                            className="rs-btn rs-btn--primary rs-btn--sm"
                            disabled={busy === `done-${task.id}`}
                            onClick={async () => {
                              if (!nickname) return;
                              setBusy(`done-${task.id}`);
                              try {
                                const r = await completeTask(nickname, task.id);
                                village.playReaction(pet.id, "happy");
                                toast.show(`완료했어요 · +${r.rewardPoints}P`, "success");
                                await Promise.all([load(), refresh()]);
                              } catch (err) {
                                toast.show(formatApiError(err), "error");
                              } finally {
                                setBusy(null);
                              }
                            }}
                          >
                            완료
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="rs-icon-btn"
                          style={{ minWidth: 44, minHeight: 44 }}
                          aria-label="할 일 삭제"
                          disabled={busy === `del-${task.id}`}
                          onClick={async () => {
                            if (!nickname) return;
                            setBusy(`del-${task.id}`);
                            try {
                              await deleteTask(nickname, task.id);
                              await load();
                            } catch (err) {
                              toast.show(formatApiError(err), "error");
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          <Icon name="close" size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
