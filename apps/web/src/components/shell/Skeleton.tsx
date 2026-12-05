import React from "react";

export function Skeleton({
  width,
  height = 14,
  radius = 8,
  className,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      className={`rs-skeleton ${className ?? ""}`}
      style={{ width: width ?? "100%", height, borderRadius: radius, ...style }}
      aria-hidden
    />
  );
}

export function SkeletonRow({ avatar = true, lines = 2 }: { avatar?: boolean; lines?: number }) {
  return (
    <div className="rs-skel-row" aria-hidden>
      {avatar ? <Skeleton width={48} height={48} radius={16} /> : null}
      <div className="rs-skel-row__lines">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} width={i === 0 ? "42%" : "78%"} height={i === 0 ? 14 : 12} />
        ))}
      </div>
    </div>
  );
}
