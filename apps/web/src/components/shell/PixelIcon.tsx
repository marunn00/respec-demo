import React from "react";
import { PIXEL_ICONS, pixelIconKey } from "./pixelIcons";

/** Crisp pixel-grid icon (24px grid, scales in whole steps). Returns null for unknown names. */
export function PixelIcon({
  name,
  size = 16,
  className,
  title,
}: {
  name: string | null | undefined;
  size?: 12 | 16 | 18 | 20 | 24 | 32;
  className?: string;
  title?: string;
}) {
  const key = pixelIconKey(name);
  if (!key) return null;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      shapeRendering="crispEdges"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      dangerouslySetInnerHTML={{ __html: PIXEL_ICONS[key] }}
    />
  );
}
