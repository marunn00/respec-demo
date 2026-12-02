import React from "react";

export type PixelIconName =
  | "hub"
  | "goal"
  | "life"
  | "chat"
  | "evolve"
  | "shop"
  | "friends"
  | "clock"
  | "morning"
  | "day"
  | "sunset"
  | "night"
  | "sparkle"
  | "desktop"
  | "plus"
  | "close"
  | "send"
  | "coin"
  | "edit"
  | "alert"
  | "arrowLeft"
  | "chevronRight"
  | "cameraReset";

interface PixelIconProps {
  name: PixelIconName;
  size?: number;
  className?: string;
  title?: string;
}

/**
 * Crisp 16x16 pixel-art SVG icon set (shape-rendering="crispEdges", zero raw emoji).
 */
export function PixelIcon({
  name,
  size = 16,
  className,
  title,
}: PixelIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {renderIconPaths(name)}
    </svg>
  );
}

function renderIconPaths(name: PixelIconName) {
  switch (name) {
    case "hub":
      return (
        <>
          <rect x="7" y="2" width="2" height="2" fill="currentColor" />
          <rect x="5" y="4" width="6" height="2" fill="currentColor" />
          <rect x="3" y="6" width="10" height="2" fill="currentColor" />
          <rect x="4" y="8" width="8" height="6" fill="currentColor" />
          <rect x="7" y="10" width="2" height="4" fill="#0d111a" />
        </>
      );
    case "goal":
      return (
        <>
          <rect x="3" y="2" width="10" height="12" fill="currentColor" />
          <rect x="4" y="3" width="8" height="10" fill="#0d111a" />
          <rect x="5" y="5" width="2" height="2" fill="#62d2c8" />
          <rect x="8" y="5" width="3" height="1" fill="currentColor" />
          <rect x="5" y="8" width="2" height="2" fill="#62d2c8" />
          <rect x="8" y="8" width="3" height="1" fill="currentColor" />
          <rect x="5" y="11" width="6" height="1" fill="currentColor" />
        </>
      );
    case "life":
      return (
        <>
          <rect x="7" y="1" width="2" height="2" fill="#f3c15a" />
          <rect x="5" y="3" width="6" height="2" fill="currentColor" />
          <rect x="3" y="5" width="10" height="5" fill="currentColor" />
          <rect x="5" y="10" width="6" height="2" fill="currentColor" />
          <rect x="6" y="6" width="4" height="3" fill="#62d2c8" />
          <rect x="4" y="13" width="8" height="2" fill="#f3c15a" />
        </>
      );
    case "chat":
      return (
        <>
          <rect x="2" y="3" width="12" height="8" fill="currentColor" />
          <rect x="3" y="4" width="10" height="6" fill="#0d111a" />
          <rect x="4" y="11" width="3" height="2" fill="currentColor" />
          <rect x="4" y="13" width="2" height="1" fill="currentColor" />
          <rect x="5" y="6" width="2" height="2" fill="#62d2c8" />
          <rect x="8" y="6" width="2" height="2" fill="#62d2c8" />
          <rect x="11" y="6" width="1" height="2" fill="#62d2c8" />
        </>
      );
    case "evolve":
      return (
        <>
          <rect x="7" y="1" width="2" height="3" fill="#f3c15a" />
          <rect x="6" y="4" width="4" height="2" fill="#f3c15a" />
          <rect x="2" y="6" width="12" height="2" fill="#f3c15a" />
          <rect x="4" y="8" width="8" height="2" fill="currentColor" />
          <rect x="5" y="10" width="2" height="4" fill="currentColor" />
          <rect x="9" y="10" width="2" height="4" fill="currentColor" />
          <rect x="7" y="7" width="2" height="2" fill="#0d111a" />
        </>
      );
    case "shop":
      return (
        <>
          <rect x="5" y="2" width="6" height="2" fill="currentColor" />
          <rect x="3" y="4" width="10" height="2" fill="#f3c15a" />
          <rect x="2" y="6" width="12" height="8" fill="currentColor" />
          <rect x="4" y="8" width="8" height="4" fill="#0d111a" />
          <rect x="6" y="9" width="4" height="2" fill="#62d2c8" />
        </>
      );
    case "friends":
      return (
        <>
          <rect x="3" y="3" width="4" height="4" fill="currentColor" />
          <rect x="9" y="3" width="4" height="4" fill="currentColor" />
          <rect x="2" y="8" width="6" height="5" fill="currentColor" />
          <rect x="8" y="8" width="6" height="5" fill="#62d2c8" />
          <rect x="4" y="4" width="1" height="1" fill="#0d111a" />
          <rect x="10" y="4" width="1" height="1" fill="#0d111a" />
        </>
      );
    case "clock":
      return (
        <>
          <rect x="5" y="2" width="6" height="1" fill="currentColor" />
          <rect x="3" y="3" width="2" height="2" fill="currentColor" />
          <rect x="11" y="3" width="2" height="2" fill="currentColor" />
          <rect x="2" y="5" width="1" height="6" fill="currentColor" />
          <rect x="13" y="5" width="1" height="6" fill="currentColor" />
          <rect x="3" y="11" width="2" height="2" fill="currentColor" />
          <rect x="11" y="11" width="2" height="2" fill="currentColor" />
          <rect x="5" y="13" width="6" height="1" fill="currentColor" />
          <rect x="7" y="5" width="2" height="4" fill="#f3c15a" />
          <rect x="8" y="8" width="3" height="2" fill="#f3c15a" />
        </>
      );
    case "morning":
      return (
        <>
          <rect x="6" y="4" width="4" height="4" fill="#f3c15a" />
          <rect x="4" y="6" width="8" height="4" fill="#f3c15a" />
          <rect x="2" y="10" width="12" height="2" fill="#62d2c8" />
          <rect x="4" y="13" width="8" height="1" fill="#62d2c8" />
        </>
      );
    case "day":
      return (
        <>
          <rect x="7" y="1" width="2" height="2" fill="#f3c15a" />
          <rect x="7" y="13" width="2" height="2" fill="#f3c15a" />
          <rect x="1" y="7" width="2" height="2" fill="#f3c15a" />
          <rect x="13" y="7" width="2" height="2" fill="#f3c15a" />
          <rect x="5" y="5" width="6" height="6" fill="#f3c15a" />
        </>
      );
    case "sunset":
      return (
        <>
          <rect x="5" y="5" width="6" height="5" fill="#eb8a5b" />
          <rect x="2" y="10" width="12" height="2" fill="#f3c15a" />
          <rect x="3" y="13" width="10" height="1" fill="#eb8a5b" />
        </>
      );
    case "night":
      return (
        <>
          <rect x="6" y="2" width="5" height="2" fill="#f3c15a" />
          <rect x="4" y="4" width="4" height="8" fill="#f3c15a" />
          <rect x="6" y="12" width="5" height="2" fill="#f3c15a" />
          <rect x="11" y="4" width="2" height="2" fill="#62d2c8" />
          <rect x="12" y="9" width="1" height="1" fill="#eef3fb" />
        </>
      );
    case "sparkle":
      return (
        <>
          <rect x="7" y="1" width="2" height="14" fill="currentColor" />
          <rect x="1" y="7" width="14" height="2" fill="currentColor" />
          <rect x="5" y="5" width="6" height="6" fill="#f3c15a" />
          <rect x="7" y="7" width="2" height="2" fill="#eef3fb" />
        </>
      );
    case "desktop":
      return (
        <>
          <rect x="2" y="2" width="12" height="9" fill="currentColor" />
          <rect x="3" y="3" width="10" height="7" fill="#0d111a" />
          <rect x="6" y="5" width="4" height="3" fill="#62d2c8" />
          <rect x="6" y="11" width="4" height="2" fill="currentColor" />
          <rect x="4" y="13" width="8" height="2" fill="currentColor" />
        </>
      );
    case "plus":
      return (
        <>
          <rect x="7" y="3" width="2" height="10" fill="currentColor" />
          <rect x="3" y="7" width="10" height="2" fill="currentColor" />
        </>
      );
    case "close":
      return (
        <>
          <rect x="3" y="3" width="2" height="2" fill="currentColor" />
          <rect x="5" y="5" width="2" height="2" fill="currentColor" />
          <rect x="7" y="7" width="2" height="2" fill="currentColor" />
          <rect x="9" y="9" width="2" height="2" fill="currentColor" />
          <rect x="11" y="11" width="2" height="2" fill="currentColor" />
          <rect x="11" y="3" width="2" height="2" fill="currentColor" />
          <rect x="9" y="5" width="2" height="2" fill="currentColor" />
          <rect x="5" y="9" width="2" height="2" fill="currentColor" />
          <rect x="3" y="11" width="2" height="2" fill="currentColor" />
        </>
      );
    case "send":
      return (
        <>
          <rect x="2" y="7" width="9" height="2" fill="currentColor" />
          <rect x="7" y="3" width="2" height="2" fill="currentColor" />
          <rect x="9" y="5" width="2" height="2" fill="currentColor" />
          <rect x="11" y="7" width="2" height="2" fill="currentColor" />
          <rect x="9" y="9" width="2" height="2" fill="currentColor" />
          <rect x="7" y="11" width="2" height="2" fill="currentColor" />
        </>
      );
    case "coin":
      return (
        <>
          <rect x="5" y="2" width="6" height="12" fill="#f3c15a" />
          <rect x="3" y="4" width="10" height="8" fill="#f3c15a" />
          <rect x="7" y="5" width="2" height="6" fill="#0d111a" />
        </>
      );
    case "edit":
      return (
        <>
          <rect x="10" y="2" width="4" height="4" fill="#f3c15a" />
          <rect x="8" y="4" width="4" height="4" fill="currentColor" />
          <rect x="6" y="6" width="4" height="4" fill="currentColor" />
          <rect x="4" y="8" width="4" height="4" fill="currentColor" />
          <rect x="2" y="12" width="4" height="2" fill="#62d2c8" />
        </>
      );
    case "alert":
      return (
        <>
          <rect x="7" y="2" width="2" height="2" fill="#e57373" />
          <rect x="5" y="4" width="6" height="2" fill="#e57373" />
          <rect x="3" y="6" width="10" height="6" fill="#e57373" />
          <rect x="2" y="12" width="12" height="2" fill="#e57373" />
          <rect x="7" y="6" width="2" height="4" fill="#0d111a" />
          <rect x="7" y="11" width="2" height="1" fill="#0d111a" />
        </>
      );
    case "arrowLeft":
      return (
        <>
          <rect x="5" y="7" width="9" height="2" fill="currentColor" />
          <rect x="7" y="3" width="2" height="2" fill="currentColor" />
          <rect x="5" y="5" width="2" height="2" fill="currentColor" />
          <rect x="3" y="7" width="2" height="2" fill="currentColor" />
          <rect x="5" y="9" width="2" height="2" fill="currentColor" />
          <rect x="7" y="11" width="2" height="2" fill="currentColor" />
        </>
      );
    case "chevronRight":
      return (
        <>
          <rect x="5" y="3" width="2" height="2" fill="currentColor" />
          <rect x="7" y="5" width="2" height="2" fill="currentColor" />
          <rect x="9" y="7" width="2" height="2" fill="currentColor" />
          <rect x="7" y="9" width="2" height="2" fill="currentColor" />
          <rect x="5" y="11" width="2" height="2" fill="currentColor" />
        </>
      );
    case "cameraReset":
      return (
        <>
          <rect x="4" y="3" width="8" height="2" fill="currentColor" />
          <rect x="3" y="5" width="2" height="6" fill="currentColor" />
          <rect x="11" y="5" width="2" height="6" fill="currentColor" />
          <rect x="4" y="11" width="8" height="2" fill="currentColor" />
          <rect x="6" y="6" width="4" height="4" fill="#62d2c8" />
        </>
      );
  }
}
