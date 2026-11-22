"use client";

import React from "react";
import type { Task } from "@/lib/contractTypes";

export interface TasksDrawerProps {
  visible?: boolean;
  petName: string;
  tasks: Task[];
  onClose: () => void;
  onToggleTask?: (taskId: number) => void;
}

export function TasksDrawer({
  visible = true,
  petName,
  tasks,
  onClose,
  onToggleTask,
}: TasksDrawerProps) {
  if (!visible) return null;

  const doneCount = tasks.filter((t) => t.status === "done").length;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        {/* Header */}
        <div className="sheet-header">
          <div className="sheet-title">
            <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges">
              <rect x="2" y="2" width="12" height="12" fill="var(--px-ink)" />
              <rect x="4" y="4" width="8" height="8" fill="var(--px-white)" />
              <rect x="6" y="6" width="4" height="4" fill="var(--px-oak)" />
            </svg>
            <span>
              오늘의 실천 과제 ({petName}: {doneCount}/{tasks.length} 완료)
            </span>
          </div>
          <button
            type="button"
            className="btn-sheet-close"
            onClick={onClose}
            title="닫기"
          >
            ✕
          </button>
        </div>

        {/* Scroll Body */}
        <div className="sheet-scroll-body">
          {tasks.map((task) => {
            const isDone = task.status === "done";
            return (
              <div
                key={task.id}
                className={`task-item-card ${isDone ? "done" : ""}`}
                onClick={() => onToggleTask?.(task.id)}
                role="button"
                tabIndex={0}
              >
                <div className={`task-checkbox-box ${isDone ? "checked" : ""}`}>
                  {isDone ? "✓" : ""}
                </div>

                <div className="task-content-col">
                  <div
                    className="task-title-text"
                    style={{
                      textDecoration: isDone ? "line-through" : "none",
                      color: isDone ? "var(--px-dark-grey)" : "var(--px-oak)",
                    }}
                  >
                    {task.title}
                  </div>
                  <div className="task-meta-text">
                    난이도 {"★".repeat(task.difficulty)}
                    {"☆".repeat(3 - task.difficulty)} · {isDone ? "완료됨" : "오늘 마감"}
                  </div>
                </div>

                <span className={`task-reward-pill ${isDone ? "" : "pill-active"}`}>
                  {isDone ? `+${task.points}P 완료` : `실천 완료 +${task.points}P`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
