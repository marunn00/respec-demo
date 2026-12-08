import React from "react";

export function Badge({ count, dot = false, className }: { count?: number; dot?: boolean; className?: string }) {
  if (dot) return <span className={`rs-badge rs-badge--dot ${className ?? ""}`} aria-hidden />;
  if (!count || count <= 0) return null;
  return (
    <span className={`rs-badge ${className ?? ""}`} aria-label={`안 읽은 소식 ${count}개`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
