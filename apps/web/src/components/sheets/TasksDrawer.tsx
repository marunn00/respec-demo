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
            <img
              src="/assets/icon_tasks.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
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
            <img src="/assets/icon_close.png" alt="닫기" className="icon-pixel-sm" />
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
                  {isDone ? (
                    <img src="/assets/icon_check.png" alt="완료" className="icon-pixel-sm" />
                  ) : null}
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
                    난이도{" "}
                    <span className="pixel-difficulty-dots">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <img
                          key={i}
                          src={i < task.difficulty ? "/assets/icon_points.png" : "/assets/icon_plus.png"}
                          alt={i < task.difficulty ? "★" : "☆"}
                          style={{
                            opacity: i < task.difficulty ? 1 : 0.3,
                            filter: i < task.difficulty ? "none" : "grayscale(1)",
                          }}
                        />
                      ))}
                    </span>
                    {" · "}
                    {isDone ? "완료됨" : "오늘 마감"}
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
