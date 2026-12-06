"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { PetMemoryDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";
import { formatApiError } from "@/lib/apiClient";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { josa } from "@/components/shell/josa";
import { MEMORY_KIND_LABEL } from "@/components/chat/commitmentModel";
import {
  createPetMemory,
  deletePetMemory,
  fetchPetMemories,
  updatePetMemory,
} from "@/components/chat/v4AgentApi";
import styles from "./meAgent.module.css";

const ADD_KINDS: { kind: PetMemoryDto["kind"]; label: string }[] = [
  { kind: "preference", label: "취향" },
  { kind: "fact", label: "사실" },
];

export function PetMemorySheet({
  open,
  pet,
  onClose,
  onChanged,
}: {
  open: boolean;
  pet: PetSummary | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { nickname } = useSession();
  const toast = useToast();
  const [memories, setMemories] = useState<PetMemoryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [newContent, setNewContent] = useState("");
  const [newKind, setNewKind] = useState<PetMemoryDto["kind"]>("preference");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const resolvedPetId = pet?.id ?? null;
  const loadedPetIdRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!nickname || !resolvedPetId) return;
    if (loadedPetIdRef.current !== resolvedPetId) {
      setLoading(true);
    }
    try {
      setMemories(await fetchPetMemories(nickname, resolvedPetId));
      loadedPetIdRef.current = resolvedPetId;
    } finally {
      setLoading(false);
    }
  }, [nickname, resolvedPetId]);

  useEffect(() => {
    if (!open) return;
    setEditingId(null);
    setNewContent("");
    void load();
  }, [open, load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname || !pet || !newContent.trim() || busy) return;
    setBusy(true);
    try {
      const next = await createPetMemory(nickname, pet.id, { content: newContent.trim(), kind: newKind });
      setNewContent("");
      setMemories(next);
      onChanged?.();
      toast.show("기억 노트에 적어 뒀어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (memoryId: number) => {
    if (!nickname || !pet || !editDraft.trim() || busy) return;
    setBusy(true);
    try {
      const next = await updatePetMemory(nickname, pet.id, memoryId, { content: editDraft.trim() });
      setEditingId(null);
      setMemories(next);
      onChanged?.();
      toast.show("기억을 고쳤어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (memoryId: number) => {
    if (!nickname || !pet || busy) return;
    setBusy(true);
    try {
      const next = await deletePetMemory(nickname, pet.id, memoryId);
      setMemories(next);
      onChanged?.();
      toast.show("기억을 지웠어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open && Boolean(pet)}
      onClose={onClose}
      snaps={[0.72, 0.92]}
      title={pet ? `${pet.name}의 기억 노트` : "기억 노트"}
      ariaLabel="기억 노트"
    >
      {pet ? (
        <div className={styles.memSheet}>
          <form className={styles.memAddForm} onSubmit={handleAdd}>
            <span className="rs-field__label">
              {josa(pet.name, "이/가")} 기억했으면 하는 것
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {ADD_KINDS.map((k) => (
                <button
                  key={k.kind}
                  type="button"
                  className={`rs-chip ${newKind === k.kind ? "is-on" : ""}`}
                  style={{ minHeight: 44 }}
                  onClick={() => setNewKind(k.kind)}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <input
              className={styles.memInput}
              placeholder="예: 점심은 사진으로 남기는 게 편해"
              maxLength={120}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
            />
            <button
              type="submit"
              className="rs-btn rs-btn--primary rs-btn--sm"
              disabled={busy || !newContent.trim()}
            >
              새 기억 남기기
            </button>
          </form>

          {loading ? (
            <Skeleton height={88} radius={18} />
          ) : memories.length === 0 ? (
            <p className="rs-help" style={{ padding: "8px 4px" }}>
              아직 기록된 기억이 없어요. 위에서 직접 알려 줄 수 있어요.
            </p>
          ) : (
            memories.map((m) => (
              <article key={m.id} className={styles.memCard}>
                <div className={styles.memHead}>
                  <span className={styles.memBadge}>{MEMORY_KIND_LABEL[m.kind]}</span>
                  <span className={styles.memSource}>
                    {m.source === "owner" ? "내가 알려 준 기억" : `${pet.name}의 기억`}
                  </span>
                </div>
                {editingId === m.id ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <input
                      className={styles.memInput}
                      value={editDraft}
                      maxLength={120}
                      onChange={(e) => setEditDraft(e.target.value)}
                      aria-label="기억 수정"
                    />
                    <div className={styles.memActions}>
                      <button
                        type="button"
                        className={styles.memMiniBtn}
                        onClick={() => setEditingId(null)}
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        className="rs-btn rs-btn--primary rs-btn--sm"
                        disabled={busy || !editDraft.trim()}
                        onClick={() => void handleSaveEdit(m.id)}
                      >
                        저장
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className={styles.memText}>{m.content}</p>
                    {m.editable ? (
                      <div className={styles.memActions}>
                        <button
                          type="button"
                          className={styles.memMiniBtn}
                          onClick={() => {
                            setEditingId(m.id);
                            setEditDraft(m.content);
                          }}
                        >
                          고치기
                        </button>
                        <button
                          type="button"
                          className={`${styles.memMiniBtn} ${styles.memDangerBtn}`}
                          disabled={busy}
                          onClick={() => void handleDelete(m.id)}
                        >
                          지우기
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </article>
            ))
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
}
